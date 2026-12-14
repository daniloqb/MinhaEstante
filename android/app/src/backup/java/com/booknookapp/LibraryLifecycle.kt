package com.booknookapp

import android.content.Context
import org.json.JSONObject
import java.io.File

/** Durable lifecycle records share the existing selection registry, outside disposable catalog roots. */
internal object LibraryLifecycle {
    private fun key(value:String)=SyntheticExportCatalog.sha(value.toByteArray())
    fun registry(context:Context)=SyntheticExportCatalog.metadata(File(context.filesDir,"library-selection-dev-v1"))
    fun record(context:Context,id:String)=registry(context).read(key("delete:$id"))?.let{JSONObject(String(it))}
    fun retired(context:Context,id:String)=record(context,id)!=null
    fun assertAvailable(context:Context,id:String) { if(retired(context,id))throw StorageFailure("LIBRARY_DELETING") }
    fun emptyOrigin(context:Context,id:String):Boolean {
        SyntheticExportPolicy.target(id)
        val root=File(context.filesDir,"${IsolatedRestoreEnvironment.parent(context)}/$id")
        return root.isDirectory && SyntheticExportCatalog.metadata(root).read(key("activation-origin"))?.let {
            JSONObject(String(it)).optString("restoreLifecycle")=="empty"
        }==true
    }
    fun exclusive(paths:Set<String>,referenced:Set<String>)=paths-referenced
    fun exclusiveMedia(token:String,uri:String,tokens:Set<String>,uris:Set<String>)=token !in tokens && uri !in uris
    fun protect(target:String,active:String) {
        if(target=="original")throw StorageFailure("LIBRARY_PROTECTED")
        if(target==active)throw StorageFailure("LIBRARY_ACTIVE")
    }
    fun save(context:Context,id:String,value:JSONObject)=registry(context).write(key("delete:$id"),value.toString().toByteArray())
    /** Canonical containment and an exact immutable inventory, including hashes. No recursive deletion. */
    fun file(base:File,path:String):File {
        if(path.isBlank() || path.startsWith('/') || path.split('/').any{it in setOf("",".","..")})throw StorageFailure("OWNERSHIP_MISMATCH")
        val file=File(base,path)
        if(file.canonicalFile!=File(base.canonicalFile,path))throw StorageFailure("OWNERSHIP_MISMATCH")
        return file
    }
    fun remove(base:File,path:String,hash:String) {
        val f=file(base,path)
        if(!f.exists())return
        if(!f.isFile || f.inputStream().use{IncrementalCopy.digest(it).sha256}!=hash)throw StorageFailure("RECOVERY_REQUIRED")
        if(!f.delete() || f.exists())throw StorageFailure("CLEANUP_FAILED")
    }
    fun removeDirectory(base:File,path:String) {
        val f=file(base,path)
        if(f.exists() && (!f.isDirectory || !f.listFiles().isNullOrEmpty() || !f.delete() || f.exists()))throw StorageFailure("CLEANUP_FAILED")
    }
}
