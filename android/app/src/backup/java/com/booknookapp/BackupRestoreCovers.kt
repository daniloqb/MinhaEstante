package com.booknookapp

import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.zip.ZipFile

/** Uses the existing Directory.Data/covers location. Names are generated identities, never ZIP paths. */
internal class BackupRestoreCovers(private val data: File) {
    private fun destination(id: String, format: String): File {
        if (!id.matches(Regex("[a-f0-9-]{36}")) || format !in setOf("png", "jpg", "jpeg", "webp")) throw StorageFailure("INVALID_REFERENCE")
        val root = File(data, "covers")
        if (root.canonicalFile != File(data.canonicalFile, "covers") || !root.exists() && !root.mkdir()) throw StorageFailure("RECOVERY_REQUIRED")
        return File(root, "restore-$id.$format").also {
            if (it.canonicalFile != File(root.canonicalFile, it.name)) throw StorageFailure("RECOVERY_REQUIRED")
        }
    }
    fun verify(id: String, format: String, size: Long, hash: String, stop: () -> Boolean = {false}) {
        val file = destination(id, format)
        if (size !in 1..2L*1024*1024 || file.length() != size) throw StorageFailure("INTEGRITY_MISMATCH")
        val observed = file.inputStream().use { IncrementalCopy.digest(it, cancelled = stop) }
        val head = file.inputStream().use { it.readNBytes(12) }
        val valid = when(format) {
            "png" -> head.size>=8 && head.take(8).toByteArray().contentEquals(byteArrayOf(-119,80,78,71,13,10,26,10))
            "jpg", "jpeg" -> head.size>=3 && head[0]==(-1).toByte() && head[1]==(-40).toByte() && head[2]==(-1).toByte()
            else -> head.size>=12 && String(head,0,4)=="RIFF" && String(head,8,4)=="WEBP"
        }
        if (!valid || observed.size != size || observed.sha256 != hash) throw StorageFailure("INTEGRITY_MISMATCH")
    }
    fun stage(cache: BackupRestoreInspection.Cached, id: String, path: String, format: String, size: Long, hash: String,
        durable: () -> Boolean, stop: () -> Boolean, created: () -> Unit = {}): String {
        if (!durable()) throw StorageFailure("RECOVERY_REQUIRED")
        if (!path.matches(Regex("covers/[A-Za-z0-9_-][A-Za-z0-9_.-]*\\.(png|jpg|jpeg|webp)")) || size !in 1..2L*1024*1024)
            throw StorageFailure("INVALID_REFERENCE")
        try { BackupRestoreInspection.member(cache,path,size,hash,stop) }
        catch(e:BackupRestoreInspection.Failure) { throw StorageFailure(e.code) }
        val file = destination(id, format)
        if (!file.createNewFile()) throw StorageFailure("RECOVERY_REQUIRED")
        created()
        ZipFile(cache.file).use { zip ->
            val entry = zip.getEntry(path) ?: throw StorageFailure("INVALID_REFERENCE")
            zip.getInputStream(entry).use { input -> FileOutputStream(file).use { output ->
                var count=0L
                val crc=java.util.zip.CRC32()
                val buffer=ByteArray(65536)
                while(true) {
                    if(stop()) throw StorageFailure("OPERATION_CANCELLED")
                    val n=input.read(buffer); if(n<0)break
                    count+=n; if(count>size)throw StorageFailure("INTEGRITY_MISMATCH")
                    if(data.usableSpace < 16L*1024*1024+n)throw StorageFailure("INSUFFICIENT_SPACE")
                    crc.update(buffer,0,n)
                    output.write(buffer,0,n)
                }
                output.fd.sync()
                if(count!=size || crc.value!=entry.crc)throw StorageFailure("INTEGRITY_MISMATCH")
            } }
        }
        verify(id,format,size,hash,stop)
        return "covers/${file.name}"
    }
    fun removeOwned(id:String,format:String) {
        val file=destination(id,format)
        if(file.exists()&&(!file.isFile||!file.delete()))throw StorageFailure("CLEANUP_FAILED")
    }
    fun exists(id:String,format:String)=destination(id,format).exists()
}
