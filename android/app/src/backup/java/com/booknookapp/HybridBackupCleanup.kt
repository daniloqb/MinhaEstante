package com.booknookapp

import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract as D
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** Scoped deletion over the existing export journal. An unacknowledged create or foreign child stays protected. */
internal object HybridBackupCleanup {
    /** Completed backups retain their SAF documents; only their exclusive private staging is disposable. */
    fun temporary(cacheRoot:File,base:File,id:String) {
        if(!id.matches(Regex("backup-[a-f0-9-]{36}"))||!base.canonicalFile.toPath().startsWith(cacheRoot.canonicalFile.toPath()))throw StorageFailure("OWNERSHIP_MISMATCH")
        val dir=File(base,id)
        if(!dir.exists())return
        if(dir.canonicalFile!=File(base.canonicalFile,id)||!dir.isDirectory)throw StorageFailure("OWNERSHIP_MISMATCH")
        val children=dir.listFiles()?:throw StorageFailure("CLEANUP_FAILED")
        if(children.any{!it.isFile||it.canonicalFile!=File(dir.canonicalFile,it.name)||!it.name.matches(Regex("stage-[a-f0-9]{64}\\.bin"))})throw StorageFailure("OWNERSHIP_MISMATCH")
        for(file in children)if(!file.delete())throw StorageFailure("CLEANUP_FAILED")
        if(!dir.delete())throw StorageFailure("CLEANUP_FAILED")
    }
    fun inventory(owned:Map<String,String>,observed:Map<String,String>) {
        if(observed.any{(name,uri)->owned[name]!=uri})throw StorageFailure("OWNERSHIP_MISMATCH")
    }
    fun appendOwnership(file:File,row:JSONObject){java.io.FileOutputStream(file,true).use{out->out.write((row.toString()+"\n").toByteArray(Charsets.UTF_8));out.fd.sync()}}
    fun resolved(r:JSONObject):Boolean = r.optInt("formatVersion") in 3..4 && r.optString("stage")=="cancelled"
        && r.optJSONObject("cleanup")?.let{it.optInt("version")==1&&it.optBoolean("ioDrained")&&it.optBoolean("temporaryRemoved")}==true
        && !r.has("creationIntent") && r.optJSONArray("createdDocuments")?.let{a->(0 until a.length()).all{a.getJSONObject(it).optBoolean("deleted")}}!=false
    fun requireProof(version:Int,creating:Boolean,writer:Boolean,completed:Boolean) {
        if(version !in 3..4 || creating || writer || completed)throw StorageFailure("RECOVERY_REQUIRED")
    }
    fun remove(context:Context,r:JSONObject,ownedLog:File?=null,save:()->Unit) {
        requireProof(r.optInt("formatVersion"),r.has("creationIntent"),false,r.optString("stage")=="completed")
        val rows=r.optJSONArray("createdDocuments")?:JSONArray()
        val docs=(0 until rows.length()).map{rows.getJSONObject(it)}.toMutableList()
        val extra=linkedMapOf<String,JSONObject>()
        if(r.optBoolean("journeyOwnership")){
            if(ownedLog==null||!ownedLog.isFile)throw StorageFailure("OWNERSHIP_MISMATCH")
            ownedLog.bufferedReader().useLines{lines->lines.forEach{line->val doc=JSONObject(line)
                if(doc.has("deletedUri")){val prior=extra[doc.getString("deletedUri")]?:throw StorageFailure("OWNERSHIP_MISMATCH");prior.put("deleted",true)}
                else {val uri=doc.getString("uri");if(extra.put(uri,doc)!=null)throw StorageFailure("OWNERSHIP_MISMATCH");doc.put("journeyOwned",true)}
            }}
            if(extra.values.any{it.getString("parent")!=r.getString("journeyDirectory")||!it.getString("name").matches(Regex("(indice|(?:registros|vinculos|conexoes)-[0-9]{6,})\\.jsonl"))})throw StorageFailure("OWNERSHIP_MISMATCH")
            docs.addAll(extra.values)
        }
        if(docs.isEmpty()) {
            if(r.optString("destination").isNotEmpty())throw StorageFailure("OWNERSHIP_MISMATCH")
            return
        }
        val first=docs.first();val root=Uri.parse(first.getString("uri"));val parent=Uri.parse(first.getString("parent"))
        if(first.getString("name")!="MinhaEstante_Backup_${r.getString("operationId").removePrefix("backup-")}"
            || first.getString("mime")!=D.Document.MIME_TYPE_DIR || r.optString("destination").let{it.isNotEmpty()&&it!=root.toString()})throw StorageFailure("OWNERSHIP_MISMATCH")
        if(context.contentResolver.persistedUriPermissions.none{it.isWritePermission&&it.isReadPermission&&it.uri==parent})throw StorageFailure("PERMISSION_REQUIRED")
        val folder=HybridBackupFolder(context,parent)
        val ids=docs.map{it.getString("uri")}
        if(ids.toSet().size!=ids.size || docs.drop(1).any{it.getString("parent") !in ids})throw StorageFailure("OWNERSHIP_MISMATCH")
        // First prove the entire inventory. Never delete a directory containing an unknown document.
        for(doc in docs.filter{!it.optBoolean("deleted")}) {
            val siblings=folder.children(Uri.parse(doc.getString("parent")),doc.optBoolean("journeyOwned"))
            val actual=siblings[doc.getString("name")]
            if(actual!=null&&actual.toString()!=doc.getString("uri"))throw StorageFailure("OWNERSHIP_MISMATCH")
            if(actual!=null&&doc.getString("mime")==D.Document.MIME_TYPE_DIR) {
                val allowed=docs.filter{!it.optBoolean("deleted")&&it.getString("parent")==doc.getString("uri")}.associate{it.getString("name") to it.getString("uri")}
                inventory(allowed,folder.children(actual,doc.getString("uri")==r.optString("journeyDirectory")).mapValues{it.value.toString()})
            }
        }
        for(doc in docs.asReversed().filter{!it.optBoolean("deleted")}) {
            val actual=folder.children(Uri.parse(doc.getString("parent")),doc.optBoolean("journeyOwned"))[doc.getString("name")]
            if(actual!=null) {
                if(actual.toString()!=doc.getString("uri"))throw StorageFailure("OWNERSHIP_MISMATCH")
                if(doc.getString("mime")==D.Document.MIME_TYPE_DIR&&folder.children(actual).isNotEmpty())throw StorageFailure("OWNERSHIP_MISMATCH")
                if(!D.deleteDocument(context.contentResolver,actual))throw StorageFailure("CLEANUP_FAILED")
                if(folder.children(Uri.parse(doc.getString("parent")),doc.optBoolean("journeyOwned")).values.any{it==actual})throw StorageFailure("CLEANUP_FAILED")
            }
            doc.put("deleted",true)
            if(doc.optBoolean("journeyOwned"))appendOwnership(ownedLog!!,JSONObject().put("deletedUri",doc.getString("uri"))) else save() // deletion acknowledgement survives a process interruption
        }
    }
}
