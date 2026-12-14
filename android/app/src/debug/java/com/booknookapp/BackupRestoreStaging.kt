package com.booknookapp

import java.io.File
import java.io.FilterInputStream
import java.io.InputStream
import java.security.MessageDigest
import java.util.zip.ZipFile

/** DEV stream ingress into the EXISTING storage engine/backend/journal.
 * The host must supply an isolated destination and durable restore intent before constructing this operation.
 * No PluginMethod exposes it against the preexisting DEV library.
 */
internal class BackupRestoreStaging(private val journal: ImportJournal, private val destination: DigitalStorageBackend) {
    companion object { private val operationLock=java.util.concurrent.locks.ReentrantLock() }
    data class Entry(val path:String,val size:Long,val sha256:String,val format:String,val category:String)
    fun stage(cache:BackupRestoreInspection.Cached,operationId:String,tree:String,entry:Entry,
        intentDurable:()->Boolean,stop:()->Boolean={false}):ImportRecord {
        if(!operationLock.tryLock())throw StorageFailure("OPERATION_CONFLICT")
        try{return stageLocked(cache,operationId,tree,entry,intentDurable,stop)}finally{operationLock.unlock()}
    }
    private fun stageLocked(cache:BackupRestoreInspection.Cached,operationId:String,tree:String,entry:Entry,
        intentDurable:()->Boolean,stop:()->Boolean):ImportRecord {
        if(!intentDurable())throw StorageFailure("RECOVERY_REQUIRED")
        if(!operationId.matches(Regex("[a-zA-Z0-9_-]{1,128}")) || entry.size !in 1..BackupRestoreInspection.MAX_ENTRY
            || !entry.sha256.matches(Regex("[a-f0-9]{64}"))
            || entry.category !in setOf("ebook","audiobook"))throw StorageFailure("INVALID_REFERENCE")
        if(entry.format !in (if(entry.category=="ebook")setOf("epub","pdf") else setOf("mp3","m4a","m4b")))throw StorageFailure("UNSUPPORTED_FORMAT")
        val expected="media/${if(entry.category=="ebook")"ebooks" else "audiobooks"}/"
        if(!entry.path.startsWith(expected) || !entry.path.matches(Regex("[a-zA-Z0-9_./-]+")) || entry.path.contains("..")
            || !entry.path.endsWith(".${entry.format}"))throw StorageFailure("INVALID_REFERENCE")
        val inspected=BackupRestoreInspection.inspect(cache.file,true,stop)
        if(inspected.zipSha256!=cache.sha256 || inspected.zipBytes!=cache.size
            || inspected.entries.none{it.path==entry.path && it.size==entry.size && it.sha256==entry.sha256})throw StorageFailure("INTEGRITY_MISMATCH")
        val parent=cache.file.parentFile
        if(parent==null || !parent.name.matches(Regex("inspection-[a-f0-9-]{36}"))
            || cache.file.canonicalFile!=File(parent.canonicalFile,"source.zip")
            || File(parent,"owner.txt").canonicalFile!=File(parent.canonicalFile,"owner.txt")
            || File(parent,"owner.txt").readText()!=parent.name)throw StorageFailure("RECOVERY_REQUIRED")
        // All writes, readback and ownership receipts remain in DigitalStorageEngine.
        val backend=object:DigitalStorageBackend by destination {
            override fun source(spec:ImportSpec):InputStream {
                if(stop())throw StorageFailure("OPERATION_CANCELLED")
                val zip=ZipFile(cache.file)
                val member=zip.getEntry(entry.path) ?: run {zip.close();throw StorageFailure("FILE_UNAVAILABLE")}
                val stream=zip.getInputStream(member)
                return object:FilterInputStream(stream) {
                    private var count=0L
                    private var eof=false
                    private val sha=MessageDigest.getInstance("SHA-256")
                    override fun read():Int {val one=ByteArray(1);return if(read(one,0,1)<0)-1 else one[0].toInt() and 255}
                    override fun read(b:ByteArray,off:Int,len:Int):Int {
                        if(stop())throw StorageFailure("OPERATION_CANCELLED")
                        val n=`in`.read(b,off,minOf(len,65536))
                        if(n>0){count+=n;if(count>entry.size)throw StorageFailure("INTEGRITY_MISMATCH");sha.update(b,off,n)}
                        if(n<0&&!eof){val hash=sha.digest().joinToString(""){"%02x".format(it)}
                            if(count!=entry.size || hash!=entry.sha256)throw StorageFailure("INTEGRITY_MISMATCH");eof=true}
                        return n
                    }
                    override fun close(){try{super.close()}finally{zip.close()}}
                }
            }
        }
        val engine=DigitalStorageEngine(journal,backend)
        val stored=engine.import(ImportSpec(operationId,"restore-entry-$operationId",tree,"restored.${entry.format}","application/octet-stream",
            entry.size,entry.format,entry.category))
        if(stop())throw StorageFailure("OPERATION_CANCELLED")
        return stored
    }
}
