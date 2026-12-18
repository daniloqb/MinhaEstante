package com.booknookapp

import java.io.File

/** Private reader copies only. Durable creation intent proves ownership after a partial copy/process death. */
internal class EpubTemporaryFiles(private val cache:File, private val owners:MetadataFiles,
    private val active:MutableSet<String> = live) {
    companion object { private val live=mutableSetOf<String>(); private val monitor=Any() }
    private fun name(catalog:String):String {
        if(catalog!="original")SyntheticExportPolicy.target(catalog)
        return "reader-epub-$catalog.epub"
    }
    private fun key(catalog:String)=SyntheticExportCatalog.sha("epub:$catalog".toByteArray())
    private fun path(catalog:String)=LibraryLifecycle.file(cache,name(catalog))
    private fun proof(catalog:String):ByteArray = "1\n$catalog\n${name(catalog)}".toByteArray()
    private fun registered():List<String> = owners.keys().map { entry ->
        val bytes=owners.read(entry) ?: throw StorageFailure("RECOVERY_REQUIRED")
        val catalog=bytes.toString(Charsets.UTF_8).split('\n').getOrNull(1) ?: throw StorageFailure("RECOVERY_REQUIRED")
        if(entry!=key(catalog) || !bytes.contentEquals(proof(catalog)))throw StorageFailure("OWNERSHIP_MISMATCH")
        catalog
    }
    /** Existing deletion planner consumes this inventory. Legacy copies are never attributed to a catalog. */
    fun inventory(catalog:String):List<File> = synchronized(monitor) {
        val bytes=owners.read(key(catalog)) ?: return@synchronized emptyList()
        if(!bytes.contentEquals(proof(catalog)))throw StorageFailure("OWNERSHIP_MISMATCH")
        val file=path(catalog)
        if(file.path in active)throw StorageFailure("BUSY")
        if(file.exists() && !file.isFile)throw StorageFailure("OWNERSHIP_MISMATCH")
        if(file.exists())listOf(file) else emptyList()
    }
    fun create(catalog:String,size:Long):File = synchronized(monitor) {
        check(size in 1..EpubArchivePolicy.ZIP_LIMIT)
        // Live copies remain pinned across Activity instances; only abandoned, proven copies are removed.
        for(previous in registered())if(path(previous).path !in active)for(file in inventory(previous))
            if(!file.delete() || file.exists())throw StorageFailure("CLEANUP_FAILED")
        val retained=cache.listFiles { f->f.name.startsWith("reader-epub-")&&f.name.endsWith(".epub") }
            ?: throw StorageFailure("RECOVERY_REQUIRED")
        check(retained.size<3 && retained.sumOf{it.length()}+size<=128L*1024*1024)
        val file=path(catalog)
        if(file.exists() || file.path in active)throw StorageFailure("BUSY")
        owners.write(key(catalog),proof(catalog))
        if(!file.createNewFile())throw StorageFailure("OPERATION_FAILED")
        active.add(file.path)
        file
    }
    fun release(file:File) = synchronized(monitor) {
        // Failed removal stays owned for a later attempt. No scan or deletion of unregistered files.
        if(active.remove(file.path))file.delete()
        Unit
    }
}
