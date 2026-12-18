package com.booknookapp

import java.io.*
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.charset.CodingErrorAction
import java.security.MessageDigest
import java.util.UUID
import java.util.zip.CRC32
import java.util.zip.ZipFile

/** Bounded streaming inspection, no Android/database/provider mutation dependencies. ZipFile, never ZipInputStream for the backup. */
internal object BackupRestoreInspection {
    const val MAX_ZIP = 104L * 1024 * 1024
    const val MAX_ENTRY = 104858276L
    const val MAX_TOTAL = 101L * 1024 * 1024
    const val MAX_JSON = 1024 * 1024
    const val MAX_ENTRIES = 4096
    const val CACHE_BUDGET = 256L * 1024 * 1024
    enum class CacheCondition { ROOT_IDENTITY, DIRECTORY_UNREADABLE, OPERATION_IDENTITY, OWNER_IDENTITY, OWNER_MISSING, OWNER_NOT_FILE, OWNER_CONTENT, FILE_IDENTITY }
    class Failure(val code: String, val cacheCondition: CacheCondition? = null) : IOException(code) {
        // A rejected cache is not evidence of an unfinished restore or its journal.
        val inspectionCode get() = if(cacheCondition!=null) "INSPECTION_CACHE_UNTRUSTED" else code
    }
    data class Central(val path: String, val size: Long, val compressed: Long, val method: Int, val crc: Long,
        val flags: Int, val offset: Long, val directory: Boolean, val zip64: Boolean)
    data class Observation(val path: String, val size: Long, val sha256: String)
    data class Inspection(val zipBytes: Long, val zipSha256: String, val zip64: Boolean, val central: List<Central>,
        val entries: List<Observation>, val json: Map<String, String>, val complete: Boolean)
    data class Cached(val file: File, val size: Long, val sha256: String, val hybrid:HybridRestoreSource?=null)
    private fun ensure(ok: Boolean, code: String = "ARCHIVE_INVALID") { if (!ok) throw Failure(code) }
    private fun check(stop: () -> Boolean, start: Long) {
        if (stop()) throw Failure("CANCELLED")
        ensure((System.nanoTime() - start) / 1000000 <= 120000, "LIMIT_EXCEEDED")
    }
    private fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }
    private fun u16(b: ByteArray, p: Int) = ByteBuffer.wrap(b, p, 2).order(ByteOrder.LITTLE_ENDIAN).short.toInt() and 65535
    private fun u32(b: ByteArray, p: Int) = ByteBuffer.wrap(b, p, 4).order(ByteOrder.LITTLE_ENDIAN).int.toLong() and 0xffffffffL
    private fun u64(b: ByteArray, p: Int): Long = ByteBuffer.wrap(b, p, 8).order(ByteOrder.LITTLE_ENDIAN).long.also { ensure(it >= 0) }
    private fun read(file: RandomAccessFile, offset: Long, size: Int): ByteArray {
        ensure(offset >= 0 && size >= 0 && offset <= file.length() - size)
        return ByteArray(size).also { file.seek(offset); file.readFully(it) }
    }
    private fun safe(path: String, directory: Boolean) {
        val p = if (directory) path.dropLast(1) else path
        ensure(p.length in 1..256 && p.matches(Regex("[a-zA-Z0-9_./-]+")) && !p.contains("..")
            && p.split('/').size <= 3 && p.split('/').none { it.isEmpty() || it == "." }, "INVALID_PATH")
        if (directory) ensure(path in setOf("covers/", "media/", "media/ebooks/", "media/audiobooks/"), "UNEXPECTED_ENTRY")
    }
    /** The full archive is verified at authorization/revalidation. Each staging stream
     * verifies its own size/CRC/SHA, avoiding a full ZIP scan for every attachment. */
    fun member(cache: Cached, path: String, size: Long, sha256: String, stop: () -> Boolean) {
        safe(path, false)
        assertOwned(cache)
        ensure(cache.file.length()==cache.size && cache.size<=MAX_ZIP,"INTEGRITY_MISMATCH")
        ZipFile(cache.file).use { zip ->
            val entry=zip.getEntry(path) ?: throw Failure("MISSING_ENTRY")
            ensure(!entry.isDirectory && entry.size==size && size in 1..MAX_ENTRY,"INTEGRITY_MISMATCH")
            val crc=CRC32();val sha=MessageDigest.getInstance("SHA-256");var count=0L
            val buffer=ByteArray(65536)
            zip.getInputStream(entry).use { input -> while(true) {
                if(stop())throw Failure("CANCELLED")
                val n=input.read(buffer);if(n<0)break;if(n==0)continue
                count+=n;ensure(count<=size,"INTEGRITY_MISMATCH");crc.update(buffer,0,n);sha.update(buffer,0,n)
            } }
            ensure(count==size && crc.value==entry.crc && hex(sha.digest())==sha256,"INTEGRITY_MISMATCH")
        }
    }
    fun assertOwned(cache:Cached) {
        val parent=cache.file.parentFile ?: throw Failure("RECOVERY_REQUIRED")
        ensure(parent.name.matches(Regex("inspection-[a-f0-9-]{36}"))
            && cache.file.canonicalFile==File(parent.canonicalFile,"source.zip")
            && File(parent,"owner.txt").canonicalFile==File(parent.canonicalFile,"owner.txt")
            && File(parent,"owner.txt").isFile && File(parent,"owner.txt").length()<128
            && File(parent,"owner.txt").readText()==parent.name,"RECOVERY_REQUIRED")
    }
    /** Retirement records attest preserved bytes, never ownership or permission to stage them. */
    data class RetiredCache(val directory:String,val zipPresent:Boolean,val bytes:Long,val sha256:String)
    private fun requireCache(ok:Boolean,condition:CacheCondition) { if(!ok)throw Failure("RECOVERY_REQUIRED",condition) }
    private fun retiredEvidence(operation:File):RetiredCache {
        val marker=File(operation,"owner.txt")
        requireCache(marker.canonicalFile==File(operation.canonicalFile,"owner.txt"),CacheCondition.OWNER_IDENTITY)
        requireCache(!marker.exists(),CacheCondition.OWNER_CONTENT)
        val children=operation.listFiles() ?: throw Failure("RECOVERY_REQUIRED",CacheCondition.DIRECTORY_UNREADABLE)
        requireCache(children.all{it.name=="source.zip" && it.isFile && it.canonicalFile==File(operation.canonicalFile,it.name)},CacheCondition.FILE_IDENTITY)
        val zip=File(operation,"source.zip");val sha=MessageDigest.getInstance("SHA-256");val buffer=ByteArray(65536);var bytes=0L
        if(zip.exists())zip.inputStream().use { input->while(true){val n=input.read(buffer);if(n<0)break
            bytes+=n;ensure(bytes<=MAX_ZIP,"LIMIT_EXCEEDED");sha.update(buffer,0,n)} }
        return RetiredCache(operation.name,zip.exists(),bytes,hex(sha.digest()))
    }
    /** Inventory is still validated in full; a retired entry remains budgeted and immutable. */
    private fun cacheFiles(root: File, retired:Map<String,RetiredCache> = emptyMap(), collect:MutableList<RetiredCache>?=null): List<File> {
        fun requireCache(ok: Boolean, condition: CacheCondition) { if(!ok)throw Failure("RECOVERY_REQUIRED",condition) }
        // Android may alias /data/user/0 to /data/data. Trust the Context parent, reject links INSIDE our root.
        requireCache(!root.exists() || root.isDirectory && root.canonicalFile == File(root.parentFile!!.canonicalFile,root.name), CacheCondition.ROOT_IDENTITY)
        val files=mutableListOf<File>()
        if (root.exists()) for (operation in root.listFiles() ?: throw Failure("RECOVERY_REQUIRED",CacheCondition.DIRECTORY_UNREADABLE)) {
            requireCache(operation.isDirectory && operation.name.matches(Regex("inspection-[a-f0-9-]{36}"))
                && operation.canonicalFile == File(root.canonicalFile,operation.name), CacheCondition.OPERATION_IDENTITY)
            val marker = File(operation, "owner.txt")
            requireCache(marker.canonicalFile == File(operation.canonicalFile,marker.name),CacheCondition.OWNER_IDENTITY)
            if(operation.name in retired || !marker.exists() && collect!=null) {
                val observed=retiredEvidence(operation)
                requireCache(operation.name !in retired || retired[operation.name]==observed,CacheCondition.FILE_IDENTITY)
                collect?.add(observed)
                files.addAll(operation.listFiles()!!.toList())
                continue
            }
            requireCache(marker.exists(),CacheCondition.OWNER_MISSING)
            requireCache(marker.isFile,CacheCondition.OWNER_NOT_FILE)
            requireCache(marker.length() < 128 && marker.readText() == operation.name,CacheCondition.OWNER_CONTENT)
            for (file in operation.listFiles() ?: throw Failure("RECOVERY_REQUIRED",CacheCondition.DIRECTORY_UNREADABLE)) {
                requireCache(file.name in setOf("owner.txt", "source.zip") && file.isFile && file.canonicalFile == File(operation.canonicalFile,file.name), CacheCondition.FILE_IDENTITY)
                files.add(file)
            }
        }
        requireCache(retired.keys.all{File(root,it).exists()},CacheCondition.OPERATION_IDENTITY)
        return files
    }
    @Synchronized fun retirementCandidates(root:File,retired:Map<String,RetiredCache>):List<RetiredCache> {
        val candidates=mutableListOf<RetiredCache>()
        val files=cacheFiles(root,retired,candidates)
        ensure(files.fold(0L){n,f->Math.addExact(n,f.length())}<=CACHE_BUDGET,"INSUFFICIENT_SPACE")
        return candidates.filter{it.directory !in retired}
    }
    /** Fingerprint the CURRENT SAF source on every prepare, even when its private snapshot is reused. */
    fun fingerprint(input: InputStream, knownBytes: Long?, stop: () -> Boolean = {false}): Pair<Long,String> {
        if(knownBytes!=null)ensure(knownBytes in 1..MAX_ZIP,"LIMIT_EXCEEDED")
        val start=System.nanoTime();val sha=MessageDigest.getInstance("SHA-256");val buffer=ByteArray(65536);var size=0L
        while(true) {
            check(stop,start);val n=input.read(buffer);if(n<0)break;if(n==0)continue
            size=Math.addExact(size,n.toLong());ensure(size<=(knownBytes ?: MAX_ZIP),"LIMIT_EXCEEDED");sha.update(buffer,0,n)
        }
        check(stop,start);ensure(size>0 && (knownBytes==null || knownBytes==size),"INVALID_SIZE")
        return Pair(size,hex(sha.digest()))
    }
    /** Content equality grants reuse only inside the validated, app-owned inspection cache.
     * No writes/deletion, no JS path/URI, and no trust in a stale source token or filename. */
    @Synchronized fun findCached(root: File, current: Pair<Long,String>, stop: () -> Boolean = {false}, retired:Map<String,RetiredCache> = emptyMap()): Cached? {
        ensure(current.first in 1..MAX_ZIP && current.second.matches(Regex("[a-f0-9]{64}")),"INVALID_REFERENCE")
        val files=cacheFiles(root,retired)
        ensure(files.fold(0L){total,file->Math.addExact(total,file.length())}<=CACHE_BUDGET,"INSUFFICIENT_SPACE")
        for(file in files)if(file.parentFile!!.name !in retired && file.name=="source.zip" && file.length()==current.first) {
            val observed=file.inputStream().use{fingerprint(it,current.first,stop)}
            if(observed==current)return Cached(file,current.first,current.second)
        }
        return null
    }
    /** One exclusive operation directory, owned marker, hard cumulative budget, no cleanup of any library files. */
    @Synchronized fun cache(source: () -> InputStream, root: File, knownBytes: Long?, availableBytes: Long,
        stop: () -> Boolean = { false }, currentAvailableBytes: (() -> Long)? = null, retired:Map<String,RetiredCache> = emptyMap(),created:(File)->Unit={}): Cached {
        val start = System.nanoTime(); check(stop, start)
        if (knownBytes != null) ensure(knownBytes in 1..MAX_ZIP, "LIMIT_EXCEEDED")
        val budget = knownBytes ?: MAX_ZIP
        ensure(availableBytes >= budget + MAX_JSON, "INSUFFICIENT_SPACE")
        val used=cacheFiles(root,retired).fold(0L){total,file->Math.addExact(total,file.length())}
        ensure(used + budget + 128 <= CACHE_BUDGET, "INSUFFICIENT_SPACE")
        if (!root.exists()) ensure(root.mkdirs(), "IO_FAILED")
        val operation = File(root, "inspection-${UUID.randomUUID()}"); ensure(operation.mkdir(), "IO_FAILED")
        File(operation, "owner.txt").writeText(operation.name)
        val target = File(operation, "source.zip"); ensure(target.createNewFile(), "IO_FAILED")
        created(target) // native caller can durably bind exclusive cache ownership before any bytes are copied
        val sha = MessageDigest.getInstance("SHA-256"); var size = 0L; val buffer = ByteArray(64 * 1024)
        source().use { input -> target.outputStream().use { output ->
            while (true) {
                check(stop, start); val n = input.read(buffer); if (n < 0) break; if (n == 0) continue
                size = Math.addExact(size, n.toLong())
                ensure(size <= budget && used + size + 128 <= CACHE_BUDGET, "LIMIT_EXCEEDED")
                ensure(currentAvailableBytes == null || currentAvailableBytes() >= 16L*MAX_JSON+n, "INSUFFICIENT_SPACE")
                output.write(buffer, 0, n); sha.update(buffer, 0, n)
            }
        } }
        check(stop, start); ensure(size > 0 && (knownBytes == null || knownBytes == size), "INVALID_SIZE")
        return Cached(target, size, hex(sha.digest()))
    }
    private fun central(file: File, stop: () -> Boolean, start: Long): Pair<List<Central>, Boolean> = RandomAccessFile(file, "r").use { raf ->
        ensure(raf.length() in 22..MAX_ZIP, "LIMIT_EXCEEDED")
        val tailSize = minOf(65557L, raf.length()).toInt(); val tail = read(raf, raf.length() - tailSize, tailSize)
        val end = (tailSize - 22 downTo 0).firstOrNull { u32(tail,it) == 0x06054b50L && it + 22 + u16(tail,it+20) == tailSize }
            ?: throw Failure("ARCHIVE_INVALID")
        var boundary = raf.length() - tailSize + end
        val hasLocator = end >= 20 && u32(tail,end-20) == 0x07064b50L
        ensure((u16(tail,end+4) == 0 || hasLocator && u16(tail,end+4) == 65535)
            && (u16(tail,end+6) == 0 || hasLocator && u16(tail,end+6) == 65535)
            && u16(tail,end+8) == u16(tail,end+10))
        var count = u16(tail,end+10).toLong(); var bytes = u32(tail,end+12); var offset = u32(tail,end+16)
        val locator = hasLocator
        val zip64 = locator || count == 65535L || bytes == 0xffffffffL || offset == 0xffffffffL
        if (zip64) {
            ensure(locator && u32(tail,end-16) == 0L && u32(tail,end-4) == 1L)
            val pointer = u64(tail,end-12); val z = read(raf,pointer,56)
            ensure(u32(z,0) == 0x06064b50L && u64(z,4) >= 44L && pointer + 12 + u64(z,4) == boundary - 20
                && u32(z,16) == 0L && u32(z,20) == 0L && u64(z,24) == u64(z,32))
            count = u64(z,32); bytes = u64(z,40); offset = u64(z,48); boundary = pointer
        }
        ensure(count <= MAX_ENTRIES && bytes <= 2 * MAX_JSON, "LIMIT_EXCEEDED")
        ensure(offset >= 0 && bytes >= 0 && offset <= boundary && bytes == boundary - offset)
        val entries = mutableListOf<Central>(); val names = mutableSetOf<String>(); var cursor = offset; var total = 0L
        repeat(count.toInt()) {
            check(stop,start); val c = read(raf,cursor,46); ensure(u32(c,0) == 0x02014b50L)
            val flags = u16(c,8); val method = u16(c,10); val nameSize = u16(c,28); val extraSize = u16(c,30); val commentSize = u16(c,32)
            ensure(flags and (1 or 64 or 8192) == 0 && method in setOf(0,8), "UNSUPPORTED_ENTRY")
            ensure(u16(c,34) == 0, "UNSUPPORTED_ENTRY")
            val raw = read(raf,cursor+46,nameSize); ensure(raw.all { it.toInt() in 0..127 }, "INVALID_PATH")
            val name = raw.toString(Charsets.US_ASCII); val dir = name.endsWith('/'); safe(name,dir)
            ensure(names.add(name.removeSuffix("/").lowercase(java.util.Locale.ROOT)), "DUPLICATE_ENTRY")
            val attr = u32(c,38); val mode = (attr ushr 16).toInt(); val kind = mode and 0xf000
            ensure(kind == 0 || kind == (if (dir) 0x4000 else 0x8000), "UNSUPPORTED_ENTRY")
            ensure(attr and 0x440L == 0L && (attr and 0x10L == 0L || dir), "UNSUPPORTED_ENTRY")
            var size = u32(c,24); var compressed = u32(c,20); var local = u32(c,42)
            val entryZip64 = size == 0xffffffffL || compressed == 0xffffffffL || local == 0xffffffffL
            val extra = read(raf,cursor+46+nameSize,extraSize); var x = 0; var found64 = false
            while (x < extra.size) {
                ensure(x+4 <= extra.size); val tag = u16(extra,x); val n = u16(extra,x+2); ensure(x+4+n <= extra.size)
                if (tag == 1) {
                    ensure(!found64); found64 = true; var p = x+4
                    fun next(): Long { ensure(p+8 <= x+4+n); return u64(extra,p).also { p += 8 } }
                    if (size == 0xffffffffL) size = next()
                    if (compressed == 0xffffffffL) compressed = next()
                    if (local == 0xffffffffL) local = next()
                } else if(tag == 0x7075) {
                    // A second path spelling must never override the central raw ASCII identity.
                    val crc=CRC32().also{it.update(raw)}.value
                    ensure(n>=5 && extra[x+4].toInt()==1 && u32(extra,x+5)==crc
                        && extra.copyOfRange(x+9,x+4+n).contentEquals(raw),"INVALID_PATH")
                }
                x += 4+n
            }
            ensure(!entryZip64 || found64)
            ensure(size <= MAX_ENTRY && size.toDouble() / maxOf(1L,compressed) <= 1000, "LIMIT_EXCEEDED")
            if (dir) ensure(size == 0L && compressed == 0L, "UNSUPPORTED_ENTRY")
            total = Math.addExact(total,size); ensure(total <= MAX_TOTAL, "LIMIT_EXCEEDED")
            entries.add(Central(name,size,compressed,method,u32(c,16),flags,local,dir,entryZip64))
            cursor += 46+nameSize+extraSize+commentSize; ensure(cursor <= boundary)
        }
        ensure(cursor == boundary)
        val ordered = entries.sortedBy { it.offset }; var previousEnd = 0L
        for (e in ordered) {
            check(stop,start); ensure(e.offset == previousEnd)
            val local = read(raf,e.offset,30); ensure(u32(local,0) == 0x04034b50L && u16(local,6) == e.flags && u16(local,8) == e.method)
            val n = u16(local,26); val extra = u16(local,28)
            ensure(read(raf,e.offset+30,n).contentEquals(e.path.toByteArray(Charsets.US_ASCII)))
            val data = e.offset + 30+n+extra; ensure(data <= offset && e.compressed <= offset-data)
            var next = data+e.compressed
            if (e.flags and 8 != 0) {
                val signature = u32(read(raf,next,4),0) == 0x08074b50L
                if (signature) next += 4
                // The descriptor width follows ZIP64 SIZES, not merely a ZIP64 offset.
                val wide = u32(local,18) == 0xffffffffL || u32(local,22) == 0xffffffffL
                val d = read(raf,next,if(wide)20 else 12)
                ensure(u32(d,0) == e.crc && (if(wide)u64(d,4) else u32(d,4)) == e.compressed
                    && (if(wide)u64(d,12) else u32(d,8)) == e.size)
                next += d.size
                ensure(u32(local,14) == 0L || u32(local,14) == e.crc)
                ensure(u32(local,18) in setOf(0L,0xffffffffL,e.compressed) && u32(local,22) in setOf(0L,0xffffffffL,e.size))
            } else {
                var compressed = u32(local,18); var size = u32(local,22)
                if (compressed == 0xffffffffL || size == 0xffffffffL) {
                    val extras = read(raf,e.offset+30+n,extra); var p = 0; var found = false
                    while(p < extras.size) {
                        ensure(p+4 <= extras.size); val len = u16(extras,p+2); ensure(p+4+len <= extras.size)
                        if (u16(extras,p) == 1) {
                            ensure(!found); found = true; var z = p+4
                            if(size == 0xffffffffL) { ensure(z+8 <= p+4+len); size=u64(extras,z); z+=8 }
                            if(compressed == 0xffffffffL) { ensure(z+8 <= p+4+len); compressed=u64(extras,z) }
                        }
                        p+=4+len
                    }
                    ensure(found)
                }
                ensure(u32(local,14) == e.crc && compressed == e.compressed && size == e.size)
            }
            ensure(next <= offset); previousEnd = next
        }
        ensure(previousEnd == offset)
        Pair(entries,zip64)
    }
    fun inspect(file: File, complete: Boolean = true, stop: () -> Boolean = { false }): Inspection =
        inspectProgress(file, complete, stop, null)
    fun inspectProgress(file: File, complete: Boolean, stop: () -> Boolean,
        progress: ((Long, Int, Int) -> Unit)?): Inspection {
        val start = System.nanoTime(); check(stop,start)
        val (central,zip64) = central(file,stop,start)
        val json = mutableMapOf<String,String>(); val observations = mutableListOf<Observation>(); var total = 0L
        ZipFile(file,Charsets.UTF_8).use { zip ->
            val listed = zip.entries().toList(); ensure(listed.size == central.size)
            val names = central.associateBy { it.path }
            for (entry in listed) {
                check(stop,start); val c = names[entry.name] ?: throw Failure("ARCHIVE_INVALID")
                ensure(entry.size == c.size && entry.compressedSize == c.compressed && entry.crc == c.crc && entry.method == c.method)
            }
            fun consume(path: String) {
                if (observations.any { it.path == path }) return
                val entry = zip.getEntry(path) ?: throw Failure("MISSING_ENTRY")
                val c = names[path]!!; val asJson = path in setOf("manifest.json","books.json","reading.json")
                val bound = if(asJson) MAX_JSON.toLong() else if(path.startsWith("covers/")) 2L*MAX_JSON else MAX_ENTRY
                ensure(c.size <= bound,"LIMIT_EXCEEDED")
                val hash = MessageDigest.getInstance("SHA-256"); val crc = CRC32(); val buffer = ByteArray(64*1024)
                val metadata = if(asJson)ByteArrayOutputStream() else null
                val head = ByteArrayOutputStream(); var tail = ByteArray(0); var size = 0L
                zip.getInputStream(entry).use { input -> while(true) {
                    check(stop,start); val n=input.read(buffer); if(n<0)break; if(n==0)continue
                    size+=n; total+=n
                    ensure(size<=bound && size<=c.size && total<=MAX_TOTAL && size.toDouble()/maxOf(1L,c.compressed)<=1000,"LIMIT_EXCEEDED")
                    hash.update(buffer,0,n); crc.update(buffer,0,n); metadata?.write(buffer,0,n)
                    if(head.size()<65536)head.write(buffer,0,minOf(n,65536-head.size()))
                    tail = if(n>=1024)buffer.copyOfRange(n-1024,n) else (tail+buffer.copyOf(n)).takeLast(1024).toByteArray()
                } }
                ensure(size==c.size && crc.value==c.crc,"INTEGRITY_MISMATCH")
                if(asJson) json[path]=Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(metadata!!.toByteArray())).toString()
                else if(path.startsWith("media/")) {
                    // Reuse the established native structural validator on a fresh bounded ZipFile entry stream.
                    try { zip.getInputStream(entry).use { BasicMediaValidation.validate(it,path.substringAfterLast('.'), { check(stop,start); false }) } }
                    catch(e: StorageFailure) { throw Failure(if(e.code=="OPERATION_CANCELLED")"CANCELLED" else "UNSUPPORTED_ENTRY") }
                    if(path.endsWith(".pdf"))ensure(tail.toString(Charsets.ISO_8859_1).contains("%%EOF"),"UNSUPPORTED_ENTRY")
                } else if(path.startsWith("covers/")) {
                    val h=head.toByteArray(); val s=h.toString(Charsets.ISO_8859_1)
                    val valid=when(path.substringAfterLast('.')) {
                        "png"->h.size>=8 && h.copyOf(8).contentEquals(byteArrayOf(137.toByte(),80,78,71,13,10,26,10))
                        "jpg","jpeg"->h.size>=3 && h[0]==255.toByte() && h[1]==216.toByte() && h[2]==255.toByte()
                        "webp"->s.startsWith("RIFF") && s.length>=12 && s.substring(8,12)=="WEBP"
                        else->false
                    }; ensure(valid,"UNSUPPORTED_ENTRY")
                }
                observations.add(Observation(path,size,hex(hash.digest())))
                progress?.invoke(total, observations.size, central.count { !it.directory })
            }
            consume("manifest.json")
            // Native does not dispatch versions. TS validates the discriminated manifest before making a plan.
            if (zip.getEntry("books.json") != null) consume("books.json")
            if (zip.getEntry("reading.json") != null) consume("reading.json")
            if(complete) for(c in central) if(!c.directory)consume(c.path)
        }
        val sha=MessageDigest.getInstance("SHA-256");val buffer=ByteArray(64*1024)
        file.inputStream().use { input->while(true){check(stop,start);val n=input.read(buffer);if(n<0)break;if(n>0)sha.update(buffer,0,n)} }
        check(stop,start)
        return Inspection(file.length(),hex(sha.digest()),zip64,central,observations,json,complete)
    }
}
