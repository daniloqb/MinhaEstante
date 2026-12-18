package com.booknookapp

import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.FilterOutputStream
import java.io.InputStream
import java.security.MessageDigest

/** Transport policy over existing ZIP/SAF codecs. Caller retains the existing export journal and native lease. */
internal class HybridBackupWriter(private val folder:HybridBackupFolder,private val check:()->Unit,
    private val open:(JSONObject)->InputStream,private val progress:(String,Long,Long,Int,Int)->Unit,private val journeyOpen:((String)->InputStream)?=null) {
    private fun require(ok:Boolean,code:String="INTEGRITY_MISMATCH"){if(!ok)throw StorageFailure(code)}
    private fun millis(start:Long)=(System.nanoTime()-start)/1_000_000
    fun write(manifest:JSONObject,descriptors:JSONArray):JSONObject {
        val began=System.nanoTime();check()
        require(manifest.optInt("formatVersion") in 3..4&&manifest.optString("format")=="minhaestante-backup","UNSUPPORTED_VERSION")
        val list=(0 until descriptors.length()).map{descriptors.getJSONObject(it)}
        require(list.size+1<=1024,"LIMIT_EXCEEDED")
        val metadata=list.filter{!it.has("storageReference")};val media=list.filter{it.has("storageReference")}
        val expected=mutableMapOf<String,JSONObject>()
        for(f in listOf(manifest.getJSONObject("bibliography"),manifest.getJSONObject("reading"))+(0 until manifest.getJSONArray("covers").length()).map{manifest.getJSONArray("covers").getJSONObject(it)}) {
            require(expected.put(f.getString("archivePath"),f)==null,"DUPLICATE_ENTRY")
        }
        require(metadata.size==expected.size && metadata.map{it.getString("archivePath")}.toSet()==expected.keys)
        for(f in metadata){val e=expected.getValue(f.getString("archivePath"));require(f.getLong("sizeBytes")==e.getLong("sizeBytes")&&f.getString("sha256")==e.getString("sha256"))}
        val manifestMedia=manifest.getJSONArray("media").let{a->(0 until a.length()).map{a.getJSONObject(it)}}
        val included=manifestMedia.filter{it.optString("state")=="included"}
        require(manifestMedia.all{it.optString("state")=="included"||it.optString("state")=="omitted"&&it.optString("reason")=="category-not-selected"},"MEDIA_UNAVAILABLE")
        require(included.size==media.size && media.map{it.getString("attachmentId")}.toSet().size==media.size)
        for(f in media){val m=included.singleOrNull{it.getString("id")==f.getString("attachmentId")}?:throw StorageFailure("INVALID_REFERENCE")
            require(listOf("archivePath","sizeBytes","sha256","bookUuid","type","format").all{f.get(it).toString()==m.get(it).toString()})}
        val files=JSONArray(included.map{m->JSONObject().put("id",m.getString("id")).put("relativePath",m.getString("archivePath")).put("sizeBytes",m.getLong("sizeBytes"))
            .put("sha256",m.getString("sha256")).put("type",m.getString("type")).put("format",m.getString("format")).put("bookUuid",m.getString("bookUuid"))})
        val unique=media.distinctBy{it.getString("archivePath")}
        val metadataBytes=metadata.sumOf{it.getLong("sizeBytes")};require(metadataBytes<=BackupCapacity.TOTAL,"LIMIT_EXCEEDED")
        val allBytes=metadataBytes+unique.sumOf{it.getLong("sizeBytes")};require(allBytes<=HybridBackupStreams.TOTAL,"LIMIT_EXCEEDED")
        val available=SafAvailableSpace.read(folder.context.contentResolver,folder.root)
        if(available!=null)require(available>=allBytes+(manifest.optJSONObject("journey")?.getLong("totalBytes")?:0L)+BackupCapacity.RESERVE,"INSUFFICIENT_SPACE")
        val digitalFolder=folder.document(folder.root,"arquivos",android.provider.DocumentsContract.Document.MIME_TYPE_DIR)
        folder.document(digitalFolder,"ebooks",android.provider.DocumentsContract.Document.MIME_TYPE_DIR);folder.document(digitalFolder,"audiolivros",android.provider.DocumentsContract.Document.MIME_TYPE_DIR)
        val preparationMs=millis(began);val zipBegan=System.nanoTime();val manifestBytes=manifest.toString().toByteArray(Charsets.UTF_8)
        require(manifestBytes.size<=1024*1024,"LIMIT_EXCEEDED")
        var zipSize=0L;val zipSha=MessageDigest.getInstance("SHA-256")
        val sources=listOf(BackupZipProof.Source("manifest.json"){ByteArrayInputStream(manifestBytes)})+metadata.map{f->BackupZipProof.Source(f.getString("archivePath")){check();open(f)}}
        folder.write("dados.zip"){output->
            val sink=object:FilterOutputStream(output){override fun write(b:Int){write(byteArrayOf(b.toByte()),0,1)}
                override fun write(b:ByteArray,off:Int,len:Int){check();zipSize+=len;require(zipSize<=BackupCapacity.ZIP,"LIMIT_EXCEEDED");out.write(b,off,len);zipSha.update(b,off,len)}}
            val result=BackupZipProof.write(sources,sink,stop={check();false}){p->progress("preparing",p.inputBytes,metadataBytes,p.files,sources.size)}
            for(e in result.entries.filter{it.path!="manifest.json"}){val wanted=expected[e.path]?:throw StorageFailure("UNEXPECTED_ENTRY");require(e.size==wanted.getLong("sizeBytes")&&e.sha256==wanted.getString("sha256"))}
        }
        val zipHash=zipSha.digest().joinToString(""){"%02x".format(it)};val zipMs=millis(zipBegan)
        val marker=JSONObject().put("format","minhaestante-backup").put("formatVersion",manifest.getInt("formatVersion")).put("backupId",manifest.getString("backupId")).put("createdAt",manifest.getString("createdAt"))
            .put("data",JSONObject().put("relativePath","dados.zip").put("sizeBytes",zipSize).put("sha256",zipHash)).put("files",files)
        if(manifest.getInt("formatVersion")==4)marker.put("journey",manifest.getJSONObject("journey").also(JourneyJsonl::descriptor))
        marker.put("setSha256",HybridBackupMarker.digest(marker))
        val transferBegan=System.nanoTime();var transferred=0L;val total=unique.sumOf{it.getLong("sizeBytes")}+(manifest.optJSONObject("journey")?.getLong("totalBytes")?:0L)
        for((index,f) in unique.withIndex()){check()
            val size=f.getLong("sizeBytes");val free=SafAvailableSpace.read(folder.context.contentResolver,folder.root)
            if(free!=null)require(free>=size+BackupCapacity.RESERVE,"INSUFFICIENT_SPACE")
            folder.write(f.getString("archivePath")){output->open(f).use{input->HybridBackupStreams.copy(input,output,size,f.getString("sha256"),{check();false}){n->progress("transferring",transferred+n,total,index,unique.size)}}}
            transferred+=size;progress("transferring",transferred,total,index+1,unique.size)
        }
        if(manifest.getInt("formatVersion")==4){
            val j=manifest.getJSONObject("journey");val source=journeyOpen?:throw StorageFailure("INVALID_REFERENCE")
            var filesDone=unique.size.toLong();val filesTotal=(unique.size+j.getLong("parts")+1).coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
            for(f in JourneyJsonl.parts(j,source,check)){
                check();val free=SafAvailableSpace.read(folder.context.contentResolver,folder.root)
                if(free!=null)require(free>=f.getLong("sizeBytes")+BackupCapacity.RESERVE,"INSUFFICIENT_SPACE")
                folder.write(f.getString("archivePath")){out->source(f.getString("archivePath")).use{JourneyJsonl.copy(it,out,f.getLong("sizeBytes"),f.getString("sha256"),check){n->progress("transferring",transferred+n,total,filesDone.coerceAtMost(Int.MAX_VALUE.toLong()).toInt(),filesTotal)}}}
                transferred+=f.getLong("sizeBytes");filesDone++;progress("transferring",transferred,total,filesDone.coerceAtMost(Int.MAX_VALUE.toLong()).toInt(),filesTotal)
            }
            folder.write(JourneyJsonl.INDEX){out->source(JourneyJsonl.INDEX).use{JourneyJsonl.copy(it,out,j.getLong("sizeBytes"),j.getString("sha256"),check){n->progress("transferring",transferred+n,total,filesDone.coerceAtMost(Int.MAX_VALUE.toLong()).toInt(),filesTotal)}}}
            transferred+=j.getLong("sizeBytes");progress("transferring",transferred,total,filesTotal,filesTotal)
        }
        val transferMs=millis(transferBegan);val verifyBegan=System.nanoTime()
        // Final readback is performed once, at confirmHybrid, before the completion marker.
        return JSONObject().put("completion",marker).put("metrics",JSONObject().put("preparationMs",preparationMs).put("dataZipMs",zipMs).put("transferMs",transferMs)
            .put("verificationMs",millis(verifyBegan)).put("bytesTransferred",zipSize+transferred).put("approxBytesPerSecond",if(transferMs>0)transferred*1000/transferMs else JSONObject.NULL)
            .put("destinationSpaceKnown",available!=null)).put("status","transferred-awaiting-verification")
    }
    companion object {
        fun verify(folder:HybridBackupFolder,marker:JSONObject,check:()->Unit={},progress:(String,Long,Long,Int,Int)->Unit={_,_,_,_,_->},markerRequired:Boolean=true){
            HybridBackupMarker.verify(marker)
            val data=marker.getJSONObject("data");val files=marker.getJSONArray("files").let{a->(0 until a.length()).map{a.getJSONObject(it)}}.distinctBy{it.getString("relativePath")}
            val rows=listOf(data)+files;val total=rows.sumOf{it.getLong("sizeBytes")};var done=0L
            for((index,f) in rows.withIndex()){check();folder.input(f.getString("relativePath")).use{input->HybridBackupStreams.copy(input,null,f.getLong("sizeBytes"),f.getString("sha256"),{check();false}){n->progress("verifying",done+n,total,index,rows.size)}}
                done+=f.getLong("sizeBytes");progress("verifying",done,total,index+1,rows.size)}
            marker.optJSONObject("journey")?.let{j->JourneyJsonl.verify(j,{folder.input(it)},check)}
            if(markerRequired){val actual=folder.json("backup-completo.json");HybridBackupMarker.verify(actual)
                if(HybridBackupMarker.digest(actual)!=marker.getString("setSha256"))throw StorageFailure("INTEGRITY_MISMATCH")
                folder.validateStructure(files.map{it.getString("relativePath")},marker.optJSONObject("journey"))}
        }
    }
}
