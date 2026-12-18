package com.booknookapp

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.StatFs
import android.provider.OpenableColumns
import android.util.Log
import androidx.activity.result.ActivityResult
import com.getcapacitor.*
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONArray
import org.json.JSONObject
import java.io.Closeable
import java.io.File
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/** App identity/sandbox gate on EVERY method. Source grants are session-only; library/journal/configuration never written. */
@CapacitorPlugin(name = "BackupV2RestoreInspection")
class BackupV2RestorePlugin : Plugin() {
    companion object { internal val executionCache = ConcurrentHashMap<String,BackupRestoreInspection.Cached>() }
    private val io = Executors.newSingleThreadExecutor()
    private val selecting = AtomicBoolean(false)
    private val sources = ConcurrentHashMap<String,Uri>()
    private val hybridSources=ConcurrentHashMap<String,Uri>()
    private val cached = ConcurrentHashMap<String,BackupRestoreInspection.Cached>()
    private val stops = ConcurrentHashMap<String,AtomicBoolean>()
    private val streams = ConcurrentHashMap<String,Closeable>()
    private enum class InspectionStage { GATE, SOURCE, CAPACITY, FINGERPRINT, CACHE_LOOKUP, CACHE_COPY, PRELIMINARY, VERIFY, MARKER, STRUCTURE, DATA_ZIP, MEDIA_FORMAT, MEDIA_HASH }
    private val stages = ConcurrentHashMap<String,InspectionStage>()
    private fun stage(call: PluginCall, value: InspectionStage) { stages[call.callbackId]=value }
    private fun gate() { BackupAppEnvironment.assert(context) }
    private fun registry()=SyntheticExportCatalog.metadata(File(context.filesDir,"library-selection-dev-v1"))
    private val hybridCacheKey get()=SyntheticExportCatalog.sha("hybrid-exclusive-caches-v1".toByteArray())
    private fun hybridCaches():JSONArray=registry().read(hybridCacheKey)?.let{JSONObject(String(it)).getJSONArray("entries")}?:JSONArray()
    private fun saveHybridCaches(rows:JSONArray)=registry().write(hybridCacheKey,JSONObject().put("version",1).put("entries",rows).toString().toByteArray())
    private fun cleanHybridCaches(token:String?=null) {
        if(selecting.get()||streams.isNotEmpty()||SyntheticTargetLeases.holders.isNotEmpty())throw StorageFailure("OPERATION_CONFLICT")
        val rows=hybridCaches();val keep=JSONArray();val root=File(context.cacheDir,"backup-v2-restore-inspection")
        for(n in 0 until rows.length()) {
            val r=rows.getJSONObject(n);val dir=File(root,r.getString("directory"))
            if(token!=null&&r.optString("sourceToken")!=token||executionCache.values.any{it.file.parentFile==dir}){keep.put(r);continue}
            if(!dir.name.matches(Regex("inspection-[a-f0-9-]{36}"))||dir.canonicalFile!=File(root.canonicalFile,dir.name))throw StorageFailure("OWNERSHIP_MISMATCH")
            if(dir.exists()) {
                val marker=File(dir,"owner.txt")
                if(marker.exists()&&(marker.canonicalFile!=File(dir.canonicalFile,"owner.txt")||marker.length()>=128||marker.readText()!=dir.name))throw StorageFailure("OWNERSHIP_MISMATCH")
                if(!marker.exists()&&!r.optBoolean("cleanupStarted"))throw StorageFailure("OWNERSHIP_MISMATCH")
                val children=dir.listFiles()?:throw StorageFailure("CLEANUP_FAILED")
                if(children.any{!it.isFile||it.name !in setOf("source.zip","owner.txt")||it.canonicalFile!=File(dir.canonicalFile,it.name)})throw StorageFailure("OWNERSHIP_MISMATCH")
                r.put("cleanupStarted",true);saveHybridCaches(rows)
                for(file in children.sortedBy{if(it.name=="owner.txt")1 else 0})if(!file.delete())throw StorageFailure("CLEANUP_FAILED")
                if(!dir.delete())throw StorageFailure("CLEANUP_FAILED")
            }
        }
        saveHybridCaches(keep)
    }
    @PluginMethod fun releaseHybridSource(call:PluginCall)=async(call) {
        val token=call.getString("sourceToken")?:throw StorageFailure("INVALID_REFERENCE")
        if(SyntheticTargetLeases.holders.isNotEmpty())throw StorageFailure("OPERATION_CONFLICT")
        executionCache.remove(token)?.let{copy->cached.entries.removeAll{it.value.file==copy.file}}
        hybridSources.remove(token);cleanHybridCaches(token);JSONObject()
    }
    @PluginMethod fun cleanupHybridCaches(call:PluginCall)=async(call){cleanHybridCaches();JSONObject()}
    private val retirementKey get()=SyntheticExportCatalog.sha("inspection-cache-retirements-v1".toByteArray())
    private fun retirements():Map<String,BackupRestoreInspection.RetiredCache> {
        val bytes=registry().read(retirementKey) ?: return emptyMap()
        val record=JSONObject(String(bytes,Charsets.UTF_8))
        if(record.optInt("version")!=1 || record.optString("applicationId")!=context.packageName
            || !record.optBoolean("inactiveProven") || record.optLong("selectionGeneration",-1)<0)throw BackupRestoreInspection.Failure("INSPECTION_CACHE_UNTRUSTED")
        val rows=record.getJSONArray("entries");if(rows.length()>1024)throw BackupRestoreInspection.Failure("LIMIT_EXCEEDED")
        val result=mutableMapOf<String,BackupRestoreInspection.RetiredCache>()
        for(n in 0 until rows.length()) {
            val r=rows.getJSONObject(n);val name=r.getString("directory");val hash=r.getString("sha256");val size=r.getLong("bytes")
            if(!name.matches(Regex("inspection-[a-f0-9-]{36}")) || !hash.matches(Regex("[a-f0-9]{64}")) || size !in 0..BackupRestoreInspection.MAX_ZIP || result.containsKey(name))
                throw BackupRestoreInspection.Failure("INSPECTION_CACHE_UNTRUSTED")
            result[name]=BackupRestoreInspection.RetiredCache(name,r.getBoolean("zipPresent"),size,hash)
        }
        return result
    }
    /** Functional review: no caller-supplied paths, no marker repair, no physical cleanup. */
    @PluginMethod fun retireUntrustedCache(call:PluginCall)=async(call) { synchronized(LibraryActivationPolicy.monitor) {
        val storage=bridge.getPlugin("DigitalLibraryStorage").instance as DigitalLibraryStoragePlugin
        synchronized(storage.catalogActivityMonitor) {
        if(call.getString("intent")!="retire-inactive-inspection")throw BackupRestoreInspection.Failure("EXPLICIT_INTENT_REQUIRED")
        val execution=bridge.getPlugin("BackupRestoreExecution").instance as BackupRestoreExecutionPlugin
        execution.assertInspectionRetirementIdle()
        val before=retirements();val root=File(context.cacheDir,"backup-v2-restore-inspection")
        val added=BackupRestoreInspection.retirementCandidates(root,before)
        val all=before.values+added
        if(all.size>1024)throw BackupRestoreInspection.Failure("LIMIT_EXCEEDED")
        val selection=registry().read(SyntheticExportCatalog.sha("selection".toByteArray()))?.let{JSONObject(String(it,Charsets.UTF_8))}
        if(selection!=null && (selection.optInt("version")!=1 || selection.optLong("generation",-1)<0))throw BackupRestoreInspection.Failure("RECOVERY_REQUIRED")
        val entries=JSONArray(all.map{r->JSONObject().put("directory",r.directory).put("zipPresent",r.zipPresent).put("bytes",r.bytes).put("sha256",r.sha256)})
        val record=JSONObject().put("version",1).put("applicationId",context.packageName).put("inactiveProven",true)
            .put("selectionGeneration",selection?.getLong("generation") ?: 0).put("reviewedAt",System.currentTimeMillis()).put("entries",entries)
        execution.assertInspectionRetirementIdle()
        if(added.isNotEmpty())registry().write(retirementKey,record.toString().toByteArray(Charsets.UTF_8))
        if(retirements().values.toSet()!=all.toSet())throw BackupRestoreInspection.Failure("INSPECTION_CACHE_UNTRUSTED")
        // Recheck preserved evidence after the atomic receipt. A failed readback stays blocking.
        BackupRestoreInspection.retirementCandidates(root,retirements())
        JSONObject().put("retired",added.size).put("evidencePreserved",true)
    } } }
    private fun ok(call: PluginCall, value: JSONObject) { call.resolve(JSObject().put("status","success").put("value",value)) }
    private fun failed(call: PluginCall, error: Exception) {
        val code = if(stops[call.getString("operationId") ?: ""]?.get()==true) "CANCELLED" else when(error) {
            is BackupRestoreInspection.Failure -> error.inspectionCode
            is StorageFailure -> error.code
            is SecurityException -> "PERMISSION_REQUIRED"
            is java.io.FileNotFoundException -> "MEDIA_UNAVAILABLE"
            else -> BackupCapacity.failure(error) ?: "IO_FAILED"
        }
        // Only fixed codes/enums. Never log exception text, file names, URIs, hashes or catalog data.
        if(call.methodName in setOf("prepare","verify","prepareHybrid","verifyHybrid")) Log.w("BackupInspection",JSONObject()
            .put("operation",call.methodName).put("stage",(stages[call.callbackId] ?: InspectionStage.GATE).name)
            .put("code",code).put("cacheCondition",(error as? BackupRestoreInspection.Failure)?.cacheCondition?.name ?: "NONE")
            .put("catalogJournalOrLeaseConsulted",false).toString())
        call.resolve(JSObject().put("status","error").put("code",code))
    }
    private fun async(call: PluginCall, work: () -> JSONObject) = io.execute {
        try { stage(call,InspectionStage.GATE);gate();ok(call,work()) }
        catch(e:Exception){failed(call,e)} finally { stages.remove(call.callbackId) }
    }
    private fun operation(call: PluginCall): String = (call.getString("operationId") ?: "").also {
        if(!it.matches(Regex("inspection-[a-f0-9-]{36}")))throw BackupRestoreInspection.Failure("INVALID_REFERENCE")
    }
    @PluginMethod fun capabilities(call: PluginCall) = async(call) {
        JSONObject().put("enabled",true).put("temporaryAvailableBytes",StatFs(context.cacheDir.path).availableBytes)
    }
    @PluginMethod fun selectSource(call: PluginCall) {
        var claimed=false
        try {
            gate(); if(call.getString("interaction")!="user-initiated")throw BackupRestoreInspection.Failure("PERMISSION_REQUIRED")
            if(sources.size>=8 || !selecting.compareAndSet(false,true))throw BackupRestoreInspection.Failure("CONFLICT")
            claimed=true
            val intent=Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/zip")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            startActivityForResult(call,intent,"selected")
        }catch(e:Exception){if(claimed)selecting.set(false);failed(call,e)}
    }
    @ActivityCallback private fun selected(call:PluginCall?,result:ActivityResult) {
        selecting.set(false); if(call==null)return
        try {
            gate(); val uri=result.data?.data
            if(result.resultCode!=Activity.RESULT_OK || uri==null)throw BackupRestoreInspection.Failure("CANCELLED")
            if(uri.scheme!="content")throw BackupRestoreInspection.Failure("INVALID_REFERENCE")
            val token=UUID.randomUUID().toString();sources[token]=uri;ok(call,JSONObject().put("sourceToken",token))
        }catch(e:Exception){failed(call,e)}
    }
    private fun evidence(result: BackupRestoreInspection.Inspection): JSONObject {
        val inventory=JSONArray();for(e in result.central)inventory.put(JSONObject().put("rawPath",e.path).put("kind",if(e.directory)"directory" else "file")
            .put("uncompressedBytes",e.size).put("compressedBytes",e.compressed).put("encrypted",false).put("compression",if(e.method==0)"store" else "deflate"))
        val entries=JSONArray();for(e in result.entries)entries.put(JSONObject().put("archivePath",e.path).put("sizeBytes",e.size).put("sha256",e.sha256)
            .put("crcVerified",true).put("payloadSignatureVerified",true).put("head",JSONArray()).put("tail",JSONArray()))
        val json=JSONObject();for((key,value)in result.json)json.put(key,value)
        return JSONObject().put("source",JSONObject().put("sizeBytes",result.zipBytes).put("sha256",result.zipSha256)).put("zip64",result.zip64)
            .put("inventory",inventory).put("entries",entries).put("json",json).put("complete",result.complete)
    }
    @PluginMethod fun prepare(call: PluginCall) = async(call) {
        stage(call,InspectionStage.SOURCE)
        val id=operation(call);val token=call.getString("sourceToken") ?: ""
        val uri=sources[token] ?: throw BackupRestoreInspection.Failure("INVALID_REFERENCE")
        val previous=stops.putIfAbsent(id,AtomicBoolean(false))
        if(previous!=null)throw BackupRestoreInspection.Failure(if(previous.get())"CANCELLED" else "CONFLICT")
        val stop={stops[id]?.get()==true}
        try {
            var known:Long?=null
            context.contentResolver.query(uri,arrayOf(OpenableColumns.SIZE),null,null,null)?.use { cursor ->
                if(cursor.moveToFirst() && !cursor.isNull(0))known=cursor.getLong(0).takeIf { it>=0 }
            }
            if(context.packageName=="com.booknookapp.restoretest" && (known==null || known!!>8L*1024*1024))
                throw BackupRestoreInspection.Failure("LIMIT_EXCEEDED")
            if(known!=null && known!! !in 1..BackupRestoreInspection.MAX_ZIP)throw BackupRestoreInspection.Failure("LIMIT_EXCEEDED")
            stage(call,InspectionStage.CAPACITY);BackupCapacity.privateSpace(context)
            val open={
                val input=context.contentResolver.openInputStream(uri) ?: throw BackupRestoreInspection.Failure("MEDIA_UNAVAILABLE")
                streams[id]=input;input
            }
            stage(call,InspectionStage.FINGERPRINT)
            val current=open().use{BackupRestoreInspection.fingerprint(it,known,stop)}
            val root=File(context.cacheDir,"backup-v2-restore-inspection")
            stage(call,InspectionStage.CACHE_LOOKUP)
            val copy=BackupRestoreInspection.findCached(root,current,stop,retirements()) ?: run {
                stage(call,InspectionStage.CACHE_COPY)
                BackupCapacity.privateSpace(context,current.first)
                BackupRestoreInspection.cache(open,root,current.first,StatFs(context.cacheDir.path).availableBytes,
                    stop,{StatFs(context.cacheDir.path).availableBytes},retirements())
            }
            if(copy.size!=current.first || copy.sha256!=current.second)throw BackupRestoreInspection.Failure("INTEGRITY_MISMATCH")
            cached[id]=copy
            executionCache[token]=copy
            stage(call,InspectionStage.PRELIMINARY)
            val result=BackupRestoreInspection.inspect(copy.file,false,stop)
            if(result.zipSha256!=copy.sha256)throw BackupRestoreInspection.Failure("INTEGRITY_MISMATCH")
            evidence(result)
        } finally { streams.remove(id) }
    }
    @PluginMethod fun verify(call: PluginCall) = async(call) {
        stage(call,InspectionStage.VERIFY)
        val id=operation(call);val copy=cached[id] ?: throw BackupRestoreInspection.Failure("INVALID_REFERENCE")
        BackupRestoreInspection.assertOwned(copy)
        val result=BackupRestoreInspection.inspectProgress(copy.file,true,{stops[id]?.get()==true}) { bytes,files,totalFiles ->
            notifyListeners("inspectionProgress", JSObject().put("operationId",id).put("bytes",bytes)
                .put("files",files).put("totalFiles",totalFiles))
        }
        if(result.zipSha256!=copy.sha256 || result.zipBytes!=copy.size)throw BackupRestoreInspection.Failure("INTEGRITY_MISMATCH")
        evidence(result)
    }
    @PluginMethod fun selectHybridSource(call:PluginCall) {
        try {gate();if(!BackupAppEnvironment.ordinary(context)||call.getString("interaction")!="user-initiated")throw StorageFailure("PERMISSION_REQUIRED")
            if(hybridSources.size>=8||!selecting.compareAndSet(false,true))throw StorageFailure("CONFLICT")
            startActivityForResult(call,Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION),"hybridSelected")
        }catch(e:Exception){selecting.set(false);failed(call,e)}
    }
    @ActivityCallback private fun hybridSelected(call:PluginCall?,result:ActivityResult){
        selecting.set(false);if(call==null)return
        try {gate();val uri=result.data?.data;if(result.resultCode!=Activity.RESULT_OK||uri==null)throw StorageFailure("CANCELLED")
            if(uri.scheme!="content")throw StorageFailure("INVALID_REFERENCE")
            context.contentResolver.takePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION)
            val token=UUID.randomUUID().toString();hybridSources[token]=uri;ok(call,JSONObject().put("sourceToken",token))
        }catch(e:Exception){failed(call,e)}
    }
    private fun hybridEvidence(call:PluginCall,copy:BackupRestoreInspection.Cached,complete:Boolean,stop:()->Boolean,progress:(Long,Int,Int)->Unit):JSONObject {
        val source=copy.hybrid?:throw StorageFailure("INVALID_REFERENCE")
        stage(call,InspectionStage.MARKER)
        val fresh=source.folder.json("backup-completo.json");HybridBackupMarker.verify(fresh)
        if(HybridBackupMarker.digest(fresh)!=source.identity)throw StorageFailure("INTEGRITY_MISMATCH")
        stage(call,InspectionStage.STRUCTURE);source.folder.validateStructure(source.files.map{it.getString("relativePath")},fresh.optJSONObject("journey"))
        val data=fresh.getJSONObject("data")
        stage(call,InspectionStage.DATA_ZIP)
        source.folder.input("dados.zip").use{HybridBackupStreams.copy(it,null,data.getLong("sizeBytes"),data.getString("sha256"),stop)}
        val zip=BackupRestoreInspection.inspect(copy.file,true,stop)
        if(zip.zipSha256!=data.getString("sha256"))throw StorageFailure("INTEGRITY_MISMATCH")
        val external=JSONArray();var bytes=0L;val files=source.files.distinctBy{it.getString("relativePath")}
        if(complete)for((index,f) in files.withIndex()){
            val path=f.getString("relativePath")
            stage(call,InspectionStage.MEDIA_FORMAT)
            source.external(path,f.getLong("sizeBytes"),f.getString("sha256")).use{BasicMediaValidation.validate(it,f.getString("format"),stop)}
            stage(call,InspectionStage.MEDIA_HASH)
            val observed=source.external(path,f.getLong("sizeBytes"),f.getString("sha256")).use{HybridBackupStreams.copy(it,null,f.getLong("sizeBytes"),f.getString("sha256"),stop){n->progress(bytes+n,index,files.size)}}
            bytes+=observed.size
            external.put(JSONObject().put("archivePath",path).put("sizeBytes",observed.size).put("sha256",observed.sha256))
            progress(bytes,index+1,files.size)
        }
        var journeyVerified=false
        fresh.optJSONObject("journey")?.let {j->if(complete){
            val id=operation(call);val group=JourneyReadResources(id,streams)
            try{val folder=HybridBackupFolder(context,source.folder.root,wrapInput={group.wrap(it)})
                JourneyJsonl.verify(j,{folder.input(it)}){if(stop())throw StorageFailure("CANCELLED")};journeyVerified=true
            }finally{group.close()}
        }}
        return JSONObject().put("zip",evidence(zip.copy(complete=complete))).put("completion",fresh).put("external",external).put("markerVerified",true).put("journeyVerified",journeyVerified)
    }
    @PluginMethod fun prepareHybrid(call:PluginCall)=async(call){
        val id=operation(call);val token=call.getString("sourceToken")?:""
        stage(call,InspectionStage.SOURCE)
        val folder=HybridBackupFolder(context,hybridSources[token]?:throw StorageFailure("INVALID_REFERENCE"),
            wrapInput={HybridBackupStreams.tracked(it,id,streams)})
        if(stops.putIfAbsent(id,AtomicBoolean(false))!=null)throw StorageFailure("CONFLICT")
        val stop={stops[id]?.get()==true};stage(call,InspectionStage.MARKER);val marker=folder.json("backup-completo.json");HybridBackupMarker.verify(marker)
        val data=marker.getJSONObject("data");val size=data.getLong("sizeBytes");val hash=data.getString("sha256")
        val root=File(context.cacheDir,"backup-v2-restore-inspection")
        stage(call,InspectionStage.CACHE_LOOKUP)
        val copy=(BackupRestoreInspection.findCached(root,Pair(size,hash),stop,retirements())?:run {stage(call,InspectionStage.CACHE_COPY);BackupRestoreInspection.cache(
            {folder.input("dados.zip")},root,size,StatFs(context.cacheDir.path).availableBytes,stop,{StatFs(context.cacheDir.path).availableBytes},retirements(),{new->
                val rows=hybridCaches();if(rows.length()>=1024)throw StorageFailure("LIMIT_EXCEEDED")
                rows.put(JSONObject().put("directory",new.parentFile!!.name).put("sourceToken",token));saveHybridCaches(rows)
            })})
            .copy(hybrid=HybridRestoreSource(folder,marker))
        if(copy.sha256!=hash)throw StorageFailure("INTEGRITY_MISMATCH")
        cached[id]=copy;executionCache[token]=copy
        hybridEvidence(call,copy,false,stop){_,_,_->}
    }
    @PluginMethod fun verifyHybrid(call:PluginCall)=async(call){
        val id=operation(call);val copy=cached[id]?:throw StorageFailure("INVALID_REFERENCE");BackupRestoreInspection.assertOwned(copy)
        hybridEvidence(call,copy,true,{stops[id]?.get()==true}){bytes,files,total->notifyListeners("inspectionProgress",JSObject().put("operationId",id).put("bytes",bytes).put("files",files).put("totalFiles",total))}
    }
    private data class JourneyCursor(val source:HybridRestoreSource,val rows:Iterator<Pair<String,JSONObject>>,val resources:JourneyReadResources)
    private val journeyCursors=ConcurrentHashMap<String,JourneyCursor>()
    @PluginMethod fun openJourney(call:PluginCall)=async(call){
        val source=executionCache[call.getString("sourceToken")]?.hybrid?:throw StorageFailure("INVALID_REFERENCE")
        val fresh=source.folder.json("backup-completo.json");HybridBackupMarker.verify(fresh)
        if(fresh.optInt("formatVersion")!=4||HybridBackupMarker.digest(fresh)!=source.identity)throw StorageFailure("SOURCE_CHANGED")
        val id="inspection-"+UUID.randomUUID().toString();stops[id]=AtomicBoolean(false)
        val resources=JourneyReadResources(id,streams)
        val folder=HybridBackupFolder(context,source.folder.root,wrapInput={resources.wrap(it)})
        val iterator=JourneyJsonl.rows(fresh.getJSONObject("journey"),{folder.input(it)}){if(stops[id]?.get()!=false)throw StorageFailure("CANCELLED")}.iterator()
        journeyCursors[id]=JourneyCursor(source,iterator,resources)
        JSONObject().put("cursorToken",id)
    }
    @PluginMethod fun readJourney(call:PluginCall)=async(call){
        val id=call.getString("cursorToken");val cursor=journeyCursors[id]?:throw StorageFailure("INVALID_REFERENCE")
        if(cursor.rows.hasNext()){val (kind,row)=cursor.rows.next();JSONObject().put("done",false).put("row",JSONObject().put("kind",kind).put("value",row))}
        else {
            if(HybridBackupMarker.digest(cursor.source.folder.json("backup-completo.json"))!=cursor.source.identity)throw StorageFailure("SOURCE_CHANGED")
            cursor.resources.close();journeyCursors.remove(id);stops.remove(id);JSONObject().put("done",true)
        }
    }
    @PluginMethod fun closeJourney(call:PluginCall)=async(call){
        val id=call.getString("cursorToken")?:throw StorageFailure("INVALID_REFERENCE")
        journeyCursors[id]?.resources?.close();journeyCursors.remove(id);stops.remove(id);JSONObject()
    }
    /** Only the already inspected legacy source, through the existing local WebView file server.
     * Digital payloads never cross this API; no arbitrary path/URI input or Base64 ZIP. */
    @PluginMethod fun legacySource(call: PluginCall) = async(call) {
        val token=call.getString("sourceToken") ?: throw BackupRestoreInspection.Failure("INVALID_REFERENCE")
        val copy=executionCache[token] ?: throw BackupRestoreInspection.Failure("INVALID_REFERENCE")
        BackupRestoreInspection.assertOwned(copy)
        val inspected=BackupRestoreInspection.inspect(copy.file,false)
        val manifest=JSONObject(inspected.json.getValue("manifest.json"))
        if(manifest.has("format") || manifest.has("backupVersion") || manifest.optInt("version")!=1
            || manifest.optString("appId").isBlank() || inspected.zipSha256!=copy.sha256)
            throw BackupRestoreInspection.Failure("INVALID_MANIFEST")
        JSONObject().put("url",bridge.localUrl.trimEnd('/')+"/_capacitor_file_"+copy.file.absolutePath)
            .put("sizeBytes",copy.size).put("sha256",copy.sha256)
    }
    @PluginMethod fun cancel(call:PluginCall) {
        try { gate();val id=operation(call);stops.computeIfAbsent(id){AtomicBoolean(false)}.set(true);try{streams[id]?.close()}catch(_:Exception){};ok(call,JSONObject()) }
        catch(e:Exception){failed(call,e)}
    }
    override fun handleOnStop() {
        if(!selecting.get()&&!activity.isChangingConfigurations){stops.values.forEach{it.set(true)};streams.values.forEach{runCatching{it.close()}}}
        super.handleOnStop()
    }
    override fun handleOnDestroy() {
        stops.values.forEach { it.set(true) };streams.values.forEach { try{it.close()}catch(_:Exception){} }
        journeyCursors.values.forEach{runCatching{it.resources.close()}};journeyCursors.clear()
        io.shutdown();sources.clear();hybridSources.clear();super.handleOnDestroy()
    }
}
