package com.booknookapp

import com.getcapacitor.*
import com.getcapacitor.annotation.CapacitorPlugin
import android.os.StatFs
import android.database.sqlite.SQLiteDatabase
import org.json.JSONObject
import org.json.JSONArray
import java.io.File
import java.io.FilterInputStream
import java.io.FilterOutputStream
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/** Only fixed isolated targets, bounded private journal records and owned ZIP entries. No URI/path/SQL API. */
@CapacitorPlugin(name="BackupRestoreExecution")
class BackupRestoreExecutionPlugin: Plugin() {
    companion object { private val leases=SyntheticTargetLeases.holders; private val targetMutex=LibraryActivationPolicy.monitor }
    private val io=Executors.newFixedThreadPool(2)
    private val stops=ConcurrentHashMap<String,AtomicBoolean>()
    private data class HeldLease(val token:String,var io:Int=0)
    private val held=ConcurrentHashMap<String,HeldLease>()
    @Volatile private var destroyed=false
    private val consent=ConcurrentHashMap<String,String>()
    private fun gate() {
        IsolatedRestoreEnvironment.assert(context)
    }
    private fun target(call:PluginCall)=call.getString("targetId").orEmpty().also{if(!it.matches(Regex("[a-f0-9-]{36}")))throw StorageFailure("INVALID_REFERENCE")}
    private fun root(id:String)=File(context.filesDir,"${IsolatedRestoreEnvironment.parent(context)}/$id").also {
        val parent=File(context.filesDir,IsolatedRestoreEnvironment.parent(context))
        if(it.canonicalFile!=File(parent.canonicalFile,id) || parent.canonicalFile!=File(context.filesDir.canonicalFile,parent.name))throw StorageFailure("ISOLATION_REQUIRED")
    }
    private fun key(id:String)=MessageDigest.getInstance("SHA-256").digest(id.toByteArray()).joinToString(""){"%02x".format(it)}
    private fun files(id:String)=SyntheticExportCatalog.metadata(File(root(id),"journal"))
    private fun records(id:String)=if(!File(root(id),"journal").exists())emptyList() else files(id).keys().map{key->
        JSONObject(String(files(id).read(key) ?: throw StorageFailure("RECOVERY_REQUIRED"),Charsets.UTF_8))}
    private fun operation(call:PluginCall)=call.getString("operationId").orEmpty().also{if(!it.matches(Regex("restore-[a-f0-9-]{36}")))throw StorageFailure("INVALID_REFERENCE")}
    private fun record(id:String,op:String)=files(id).read(key(op))?.let{JSONObject(String(it,Charsets.UTF_8))} ?: throw StorageFailure("RECOVERY_REQUIRED")
    private fun lease(call:PluginCall,id:String) { val actual=leases[id] ?: throw StorageFailure("OPERATION_CONFLICT")
        if(actual!=call.getString("lease") || held[id]?.token!=actual)throw StorageFailure("OPERATION_CONFLICT") }
    private fun storage()=bridge.getPlugin("DigitalLibraryStorage").instance as DigitalLibraryStoragePlugin
    private fun owner(id:String):JSONObject {
        LibraryLifecycle.assertAvailable(context,id)
        val bytes=AndroidMetadataFiles(root(id)).read(key("owner")) ?: throw StorageFailure("ISOLATION_REQUIRED")
        return JSONObject(String(bytes,Charsets.UTF_8)).also{if(it.optString("state")!="PREPARED" || it.optString("targetId")!=id)throw StorageFailure("RECOVERY_REQUIRED")}
    }
    private fun <T> database(id:String,work:(SQLiteDatabase)->T):T {
        val path=context.getDatabasePath(IsolatedRestoreEnvironment.database(context,id)+"SQLite.db")
        if(!path.isFile || path.canonicalFile!=File(File(context.applicationInfo.dataDir).canonicalFile,"databases/${path.name}"))throw StorageFailure("ISOLATION_REQUIRED")
        return SQLiteDatabase.openDatabase(path.path,null,SQLiteDatabase.OPEN_READONLY).use {db->BackupRestoreDatabase.validate(db);work(db)}
    }
    private fun assertNoCommitAndEmpty(id:String) = database(id) {db->
        for(table in listOf("books","book_attachments","reader_positions","reading_sessions","reading_progress","restore_commit_receipts"))
            if(db.rawQuery("SELECT count(*) FROM $table",null).use{it.moveToFirst();it.getLong(0)}!=0L)throw StorageFailure("CANCELLATION_REQUIRES_REVIEW")
        for(table in listOf("personal_entries","entry_books","entry_links")) {
            if(db.rawQuery("SELECT name FROM sqlite_master WHERE type='table' AND name=?",arrayOf(table)).use{it.moveToFirst()}
                && db.rawQuery("SELECT count(*) FROM $table",null).use{it.moveToFirst();it.getLong(0)}!=0L)throw StorageFailure("CANCELLATION_REQUIRES_REVIEW")
        }
        if(db.rawQuery("SELECT name FROM sqlite_master WHERE type='table' AND name=?",arrayOf("reading_tracking")).use{it.moveToFirst()}
            && db.rawQuery("SELECT count(*) FROM reading_tracking",null).use{it.moveToFirst();it.getLong(0)}!=0L)throw StorageFailure("CANCELLATION_REQUIRES_REVIEW")
    }
    private fun resolved(id:String,r:JSONObject):Boolean = when(r.optString("state")) {
        "RECONCILED" -> database(id) {db->
            val receipt=db.rawQuery("SELECT receipt_json FROM restore_commit_receipts WHERE operation_id=?",arrayOf(r.getString("operationId"))).use {c->if(c.moveToFirst())c.getString(0) else null}
            if(receipt==null || !r.has("commit") || SyntheticExportCatalog.canonical(JSONObject(receipt))!=SyntheticExportCatalog.canonical(r.getJSONObject("commit"))
                || RestoreReceiptPolicy.sourceVersion(r.optInt("sourceVersion",2))!=RestoreReceiptPolicy.sourceVersion(JSONObject(receipt).optInt("sourceVersion",2)))throw StorageFailure("RECOVERY_REQUIRED")
            true
        }
        "CANCELLED" -> r.optJSONObject("cancellation")?.let {c->
            if(c.optInt("version")!=1 || !c.optBoolean("noCommit") || !c.optBoolean("emptyDomain") || r.has("commit"))false
            else {assertNoCommitAndEmpty(id);true}
        } ?: false
        else -> false
    }
    /** Discover durable executions across ALL owned targets; a prepared empty target is not an operation. */
    private fun unresolved():List<Pair<String,JSONObject>> {
        val parent=File(context.filesDir,IsolatedRestoreEnvironment.parent(context))
        if(!parent.exists())return emptyList()
        if(!parent.isDirectory || parent.canonicalFile!=File(context.filesDir.canonicalFile,parent.name))throw StorageFailure("ISOLATION_REQUIRED")
        val result=mutableListOf<Pair<String,JSONObject>>();var bytes=0L
        for(entry in parent.listFiles() ?: throw StorageFailure("RECOVERY_REQUIRED")) {
            if(!entry.isDirectory || !entry.name.matches(Regex("[a-f0-9-]{36}")) || entry.canonicalFile!=File(parent.canonicalFile,entry.name))throw StorageFailure("ISOLATION_REQUIRED")
            if(LibraryLifecycle.retired(context,entry.name))continue
            owner(entry.name)
            for(r in records(entry.name)) {
                bytes+=r.toString().toByteArray().size
                if(bytes>BackupCapacity.SNAPSHOT || r.optInt("version")!=1 || !r.optString("operationId").matches(Regex("restore-[a-f0-9-]{36}")))throw StorageFailure("RECOVERY_REQUIRED")
                if(!resolved(entry.name,r))result.add(entry.name to r)
            }
        }
        return result
    }
    internal fun assertInspectionRetirementIdle() = synchronized(targetMutex) {
        gate()
        if(LibraryActivationPolicy.switching || leases.isNotEmpty() || BackupV2ExportPlugin.libraryBusy() || storage().libraryStorageBusy())throw StorageFailure("OPERATION_CONFLICT")
        if(unresolved().isNotEmpty())throw StorageFailure("RECOVERY_REQUIRED")
    }
    @PluginMethod fun restoreStatus(call:PluginCall)=async(call) { synchronized(targetMutex) {
        val pending=unresolved()
        JSONObject().put("active",leases.isNotEmpty()).put("pending",JSONArray(pending.map{(id,r)->JSONObject().put("targetId",id).put("record",r)}))
    } }
    private fun fileIO(call:PluginCall,work:()->JSONObject):JSONObject {
        val id=target(call)
        synchronized(targetMutex){lease(call,id);held.getValue(id).io++}
        try{return work()}finally{synchronized(targetMutex){
            held[id]?.let{h->h.io--;if(destroyed && h.io==0){leases.remove(id,h.token);held.remove(id)}}
        }}
    }
    private fun ok(call:PluginCall,value:JSONObject=JSONObject())=call.resolve(JSObject().put("status","success").put("value",value))
    private fun async(call:PluginCall,work:()->JSONObject) { io.execute { try{gate();ok(call,work())}catch(e:Exception){
        val code=when(e){is StorageFailure->e.code;is BackupRestoreInspection.Failure->e.code;is SecurityException->"PERMISSION_REQUIRED";else->BackupCapacity.failure(e) ?: "IO_FAILED"}
        call.resolve(JSObject().put("status","error").put("code",code))
    } } }
    @PluginMethod fun capabilities(call:PluginCall)=async(call) { JSONObject().put("enabled",true).put("isolated",true).put("applicationId",context.packageName)
        .put("legacyLifecycle",true) }
    @PluginMethod fun prepareTarget(call:PluginCall)=async(call) { synchronized(targetMutex) {
        val id=target(call);LibraryLifecycle.assertAvailable(context,id);val existed=root(id).exists()
        if(!existed){
            if(leases.isNotEmpty()||BackupV2ExportPlugin.libraryBusy())throw StorageFailure("OPERATION_CONFLICT")
            if(unresolved().isNotEmpty())throw StorageFailure("RECOVERY_REQUIRED")
        }
        val metadata=AndroidMetadataFiles(root(id)); val db=IsolatedRestoreEnvironment.database(context,id)
        val fresh=metadata.read(key("owner"))==null
        if(fresh) {
            if(existed)throw StorageFailure("ISOLATION_REQUIRED")
            if(context.getDatabasePath(db+"SQLite.db").exists())throw StorageFailure("ISOLATION_REQUIRED")
            metadata.write(key("owner"),JSONObject().put("targetId",id).put("state","PREPARING").toString().toByteArray())
            storage().prepareRestoreDestination(id)
            BackupRestoreDatabase.prepare(context,id,true)
            metadata.write(key("owner"),JSONObject().put("targetId",id).put("state","PREPARED").put("databaseName",db).toString().toByteArray())
        }
        val own=owner(id);if(!LibraryLifecycle.emptyOrigin(context,id))storage().restoreTree(id);if(!fresh)BackupRestoreDatabase.prepare(context,id,false)
        JSONObject().put("applicationId",context.packageName).put("targetId",id).put("databaseName",own.getString("databaseName"))
            .put("freshDatabase",fresh).put("privateAvailableBytes",StatFs(context.cacheDir.path).availableBytes)
    } }
    @PluginMethod fun assertTarget(call:PluginCall)=async(call) {
        val id=target(call);owner(id);if(!LibraryLifecycle.emptyOrigin(context,id))storage().restoreTree(id)
        JSONObject().put("applicationId",context.packageName).put("privateAvailableBytes",StatFs(context.cacheDir.path).availableBytes)
            .put("destinationAvailableBytes",if(storage().catalogHasTree(id))storage().restoreAvailableBytes(id) ?: JSONObject.NULL else JSONObject.NULL)
    }
    @PluginMethod fun authorizeAttempt(call:PluginCall)=async(call) {
        val id=target(call);owner(id);storage().restoreTree(id)
        if(call.getString("intent")!="allow-bounded-synthetic-attempt-with-unknown-saf-space")throw StorageFailure("EXPLICIT_INTENT_REQUIRED")
        val source=BackupV2RestorePlugin.executionCache[call.getString("sourceToken")] ?: throw StorageFailure("INVALID_REFERENCE")
        BackupRestoreInspection.assertOwned(source)
        val inspection=BackupRestoreInspection.inspect(source.file,true)
        if(source.size>BackupCapacity.ZIP || inspection.central.filter{!it.directory}.sumOf{it.size}>BackupCapacity.TOTAL
            || inspection.central.count{!it.directory}>BackupCapacity.ENTRIES || source.sha256!=inspection.zipSha256)throw StorageFailure("LIMIT_EXCEEDED")
        BackupCapacity.privateSpace(context, inspection.central.filter{it.path.startsWith("covers/")}.sumOf{it.size})
        val external=storage().restoreAvailableBytes(id)
        if(external!=null && external<inspection.central.filter{!it.directory}.sumOf{it.size}+BackupCapacity.RESERVE)throw StorageFailure("INSUFFICIENT_SPACE")
        val hybrid=source.hybrid
        val mediaBytes=hybrid?.files?.sumOf{it.getLong("sizeBytes")}?:0L
        val journeyBytes=hybrid?.marker?.optJSONObject("journey")?.getLong("totalBytes")?:0L
        BackupCapacity.privateSpace(context,journeyBytes)
        if(mediaBytes>HybridBackupStreams.TOTAL || external!=null&&external<mediaBytes+BackupCapacity.RESERVE)throw StorageFailure("INSUFFICIENT_SPACE")
        consent[id]=hybrid?.identity?:source.sha256;JSONObject().put("spaceKnown",external!=null).put("limitBytes",if(hybrid!=null)HybridBackupStreams.TOTAL else BackupCapacity.TOTAL)
    }
    @PluginMethod fun acquire(call:PluginCall)=async(call) { synchronized(targetMutex) {
        val id=target(call);owner(id);storage().restoreTree(id)
        if(BackupV2ExportPlugin.libraryBusy())throw StorageFailure("OPERATION_CONFLICT")
        val recovery=call.getString("recoveryOperationId")
        IsolatedRestorePolicy.acquisitionError(leases.isNotEmpty(),unresolved().map{(target,r)->target to r.getString("operationId")},id,recovery)?.let{throw StorageFailure(it)}
        val lease=UUID.randomUUID().toString()
        if(leases.putIfAbsent(id,lease)!=null)throw StorageFailure("OPERATION_CONFLICT")
        held[id]=HeldLease(lease);JSONObject().put("lease",lease)
    } }
    @PluginMethod fun release(call:PluginCall)=async(call) {synchronized(targetMutex){
        val id=target(call);lease(call,id);val h=held.getValue(id)
        if(h.io!=0)throw StorageFailure("OPERATION_CONFLICT")
        leases.remove(id,h.token);held.remove(id);JSONObject()
    }}
    @PluginMethod fun readJournal(call:PluginCall)=async(call) {
        val id=target(call);owner(id)
        if(call.getBoolean("list",false)==true)JSONObject().put("records",JSONArray(records(id)))
        else JSONObject().put("record",files(id).read(key(operation(call)))?.let{JSONObject(String(it,Charsets.UTF_8))} ?: JSONObject.NULL)
    }
    @PluginMethod fun writeJournal(call:PluginCall)=async(call) { synchronized(targetMutex) {
        val id=target(call);owner(id);lease(call,id);val op=operation(call)
        val r=call.getObject("record") ?: throw StorageFailure("INVALID_REFERENCE")
        RestoreReceiptPolicy.sourceVersion(r.optInt("sourceVersion",2))
        if(r.has("commit") && RestoreReceiptPolicy.sourceVersion(r.optInt("sourceVersion",2))!=RestoreReceiptPolicy.sourceVersion(r.getJSONObject("commit").optInt("sourceVersion",2)))throw StorageFailure("RECOVERY_REQUIRED")
        val bytes=r.toString().toByteArray(Charsets.UTF_8)
        if(bytes.size>BackupCapacity.JOURNAL || r.optInt("version")!=1 || r.optString("operationId")!=op || r.getJSONArray("files").length()>BackupCapacity.ENTRIES
            || r.getJSONArray("receipts").length()>BackupCapacity.ENTRIES || bytes.toString(Charsets.UTF_8).contains(Regex("(content|file)://")))throw StorageFailure("INVALID_FILE")
        val intents=r.getJSONArray("files").let{a->(0 until a.length()).map{a.getJSONObject(it)}}
        val hybrid=r.optInt("sourceVersion",2)>=3
        if(intents.any{it.getLong("sizeBytes") !in 1..(if(hybrid)HybridBackupStreams.ENTRY else BackupCapacity.TOTAL)}
            || (!hybrid && intents.map{it.getString("archivePath")}.toSet().size!=intents.size)
            || (hybrid && intents.groupBy{it.getString("archivePath")}.values.any{group->group.map{listOf(it.getLong("sizeBytes").toString(),it.getString("sha256"),it.getString("kind"),it.getString("format"))}.toSet().size!=1})
            || intents.map{it.getString("childId")}.toSet().size!=intents.size
            || intents.sumOf{it.getLong("sizeBytes")}>(if(hybrid)HybridBackupStreams.TOTAL else BackupCapacity.TOTAL))throw StorageFailure("LIMIT_EXCEEDED")
        val previous=records(id).find{it.optString("operationId")==op}
        if(previous!=null && RestoreReceiptPolicy.sourceVersion(previous.optInt("sourceVersion",2))!=RestoreReceiptPolicy.sourceVersion(r.optInt("sourceVersion",2)))throw StorageFailure("RECOVERY_REQUIRED")
        if(previous==null && (r.optString("state")!="INTENT_DURABLE" || unresolved().isNotEmpty()))throw StorageFailure("RECOVERY_REQUIRED")
        if(previous!=null && resolved(id,previous) && SyntheticExportCatalog.canonical(previous)!=SyntheticExportCatalog.canonical(r))throw StorageFailure("RECOVERY_REQUIRED")
        if(r.optString("state")=="CANCELLED") {
            if(held.getValue(id).io!=0)throw StorageFailure("OPERATION_CONFLICT")
            val c=r.optJSONObject("cancellation") ?: throw StorageFailure("CANCELLATION_REQUIRES_REVIEW")
            if(c.optInt("version")!=1 || !c.optBoolean("noCommit") || !c.optBoolean("emptyDomain") || r.has("commit"))throw StorageFailure("CANCELLATION_REQUIRES_REVIEW")
            assertNoCommitAndEmpty(id)
        }
        if(r.optString("state")=="RECONCILED" && !resolved(id,r))throw StorageFailure("RECOVERY_REQUIRED")
        files(id).write(key(op),bytes);JSONObject()
    } }
    private fun intent(r:JSONObject,child:String):JSONObject {
        val array=r.getJSONArray("files")
        return (0 until array.length()).map{array.getJSONObject(it)}.singleOrNull{it.optString("childId")==child} ?: throw StorageFailure("INVALID_REFERENCE")
    }
    private fun stored(r:ImportRecord)=JSONObject().put("state","stored").put("operationId",r.spec.operationId)
        .put("file",JSONObject().put("kind","managed").put("storageProvider","saf_document").put("storageReference",r.token))
        .put("metadata",JSONObject().put("filename",r.spec.filename).put("mimeType",canonicalMime(r.spec.format)).put("sizeBytes",r.size).put("format",r.spec.format))
        .put("integrity",JSONObject().put("sizeBytes",r.size).put("checksum",JSONObject().put("algorithm","sha256").put("value",r.hash)))
    @PluginMethod fun stage(call:PluginCall)=async(call) { fileIO(call) {
        val id=target(call);owner(id);lease(call,id)
        val op=operation(call);val r=record(id,op);val child=call.getString("childId").orEmpty();val f=intent(r,child)
        if(r.getString("state")!="STAGING")throw StorageFailure("RECOVERY_REQUIRED")
        val source=BackupV2RestorePlugin.executionCache[call.getString("sourceToken")] ?: throw StorageFailure("INVALID_REFERENCE")
        val sourceIdentity=source.hybrid?.identity?:source.sha256
        if((r.optInt("sourceVersion",2)>=3)!=(source.hybrid!=null))throw StorageFailure("INVALID_REFERENCE")
        if(consent[id]!=sourceIdentity)throw StorageFailure("EXPLICIT_INTENT_REQUIRED")
        if(r.getJSONObject("source").getString("sha256")!=sourceIdentity || source.size>BackupCapacity.ZIP)throw StorageFailure("INTEGRITY_MISMATCH")
        val stopped=stops.computeIfAbsent(child){AtomicBoolean(false)};val stop={stopped.get()}
        BackupCapacity.privateSpace(context, if(f.getString("kind")=="cover") f.getLong("sizeBytes") else 0)
        val available=storage().restoreAvailableBytes(id)
        if(available!=null && available<f.getLong("sizeBytes")+BackupCapacity.RESERVE)throw StorageFailure("INSUFFICIENT_SPACE")
        val receipt=JSONObject().put("intent",f)
        if(f.getString("kind")=="cover")receipt.put("coverReference",BackupRestoreCovers(context.filesDir).stage(source,child,f.getString("archivePath"),
            f.getString("format"),f.getLong("sizeBytes"),f.getString("sha256"),{record(id,op).getString("state")=="STAGING"},stop,
            {AndroidMetadataFiles(File(root(id),"file-owners")).write(key(child),JSONObject().put("targetId",id).put("operationId",op).put("childId",child).put("format",f.getString("format")).toString().toByteArray())}))
        else {
            val destination=storage().restoreBackend()
            val bounded=object:DigitalStorageBackend by destination {
                override fun write(tree:String,uri:String)=object:FilterOutputStream(destination.write(tree,uri)) {
                    var count=0L
                    var checked=0L
                    override fun write(b:ByteArray,off:Int,len:Int){if(stop())throw StorageFailure("OPERATION_CANCELLED");count+=len
                        if(count>f.getLong("sizeBytes") || count>(if(source.hybrid!=null)HybridBackupStreams.ENTRY else BackupCapacity.TOTAL))throw StorageFailure("LIMIT_EXCEEDED")
                        if(count-checked>=1024*1024){checked=count;BackupCapacity.privateSpace(context)
                            if((storage().restoreAvailableBytes(id) ?: Long.MAX_VALUE)<BackupCapacity.RESERVE)throw StorageFailure("INSUFFICIENT_SPACE")}
                        out.write(b,off,len)}
                }
                override fun read(tree:String,uri:String)=object:FilterInputStream(destination.read(tree,uri)) {
                    override fun read(b:ByteArray,off:Int,len:Int):Int{if(stop())throw StorageFailure("OPERATION_CANCELLED");return `in`.read(b,off,minOf(len,65536))}
                }
            }
            val media=BackupRestoreStaging(storage().restoreImportJournal(),bounded).stage(source,child,storage().restoreTree(id),
                BackupRestoreStaging.Entry(f.getString("archivePath"),f.getLong("sizeBytes"),f.getString("sha256"),f.getString("format"),f.getString("type")),
                {record(id,op).getString("state")=="STAGING"},stop)
            receipt.put("stored",stored(media))
        }
        if(stop())throw StorageFailure("OPERATION_CANCELLED")
        JSONObject().put("receipt",receipt)
    } }
    @PluginMethod fun verifyFile(call:PluginCall)=async(call) { fileIO(call) {
        val id=target(call);owner(id);lease(call,id)
        val r=record(id,operation(call));val child=call.getString("childId").orEmpty();val f=intent(r,child)
        val stop={stops[child]?.get()==true}
        if(f.getString("kind")=="cover")BackupRestoreCovers(context.filesDir).verify(child,f.getString("format"),f.getLong("sizeBytes"),f.getString("sha256"),stop)
        else {
            if(stop())throw StorageFailure("OPERATION_CANCELLED")
            val engine=storage().restoreStorage();val media=engine.operation(child)
            if(media.spec.tree!=storage().restoreTree(id))throw StorageFailure("ISOLATION_REQUIRED")
            val result=engine.verify(media.token,child,{if(stop())throw StorageFailure("OPERATION_CANCELLED")})
            if(result.size!=f.getLong("sizeBytes") || result.sha256!=f.getString("sha256") || media.spec.format!=f.getString("format"))throw StorageFailure("INTEGRITY_MISMATCH")
        }
        JSONObject()
    } }
    @PluginMethod fun reconcileFile(call:PluginCall)=async(call) { fileIO(call) {
        val id=target(call);owner(id);lease(call,id);val r=record(id,operation(call));val child=call.getString("childId").orEmpty();val f=intent(r,child)
        if(f.getString("kind")=="media") {
            val engine=storage().restoreStorage();val media=engine.operation(child)
            if(media.spec.tree!=storage().restoreTree(id))throw StorageFailure("ISOLATION_REQUIRED")
            val link=call.getObject("link") ?: throw StorageFailure("INVALID_REFERENCE")
            engine.beginLink(child,link.toString());engine.complete(child)
        };JSONObject()
    } }
    @PluginMethod fun cancel(call:PluginCall) {try{gate();val child=call.getString("childId").orEmpty()
        if(!child.matches(Regex("[a-f0-9-]{36}")))throw StorageFailure("INVALID_REFERENCE")
        stops.computeIfAbsent(child){AtomicBoolean(false)}.set(true);storage().restoreStorage().cancel(child);ok(call)
    }catch(_:Exception){call.resolve(JSObject().put("status","error").put("code","CANCEL_FAILED"))}}
    /** Existing lease + zero writers + empty SQL domain precede any resource deletion. No catalog is deleted. */
    @PluginMethod fun cleanupCancelled(call:PluginCall)=async(call) {synchronized(targetMutex){
        val id=target(call);owner(id);lease(call,id);val op=operation(call);val r=record(id,op)
        if(held.getValue(id).io!=0||r.has("commit"))throw StorageFailure("OPERATION_CONFLICT")
        assertNoCommitAndEmpty(id)
        val intents=r.getJSONArray("files");val engine=storage().restoreStorage();val tree=storage().restoreTree(id)
        for(n in 0 until intents.length()) {
            val f=intents.getJSONObject(n);val child=f.getString("childId")
            if(f.getString("kind")=="cover") {
                val covers=BackupRestoreCovers(context.filesDir)
                val proof=AndroidMetadataFiles(File(root(id),"file-owners")).read(key(child))?.let{JSONObject(String(it))}
                if(proof==null) {if(covers.exists(child,f.getString("format")))throw StorageFailure("OWNERSHIP_MISMATCH")}
                else {
                    if(proof.optString("targetId")!=id||proof.optString("operationId")!=op||proof.optString("childId")!=child||proof.optString("format")!=f.getString("format"))throw StorageFailure("OWNERSHIP_MISMATCH")
                    covers.removeOwned(child,f.getString("format"))
                }
            }else {
                val media=engine.lookup(child)?:continue
                if(media.spec.tree!=tree||media.spec.operationId!=child||media.spec.source!="restore-entry-$child"||media.spec.format!=f.getString("format")||media.link.isNotEmpty())throw StorageFailure("OWNERSHIP_MISMATCH")
                if(media.uri.isNotEmpty())engine.delete(media.token) else engine.discard(child)
            }
        }
        val own=owner(id).put("cancelledAttempt",op)
        AndroidMetadataFiles(root(id)).write(key("owner"),own.toString().toByteArray())
        JSONObject().put("cleaned",true)
    }}
    override fun handleOnStop(){if(!activity.isChangingConfigurations)stops.values.forEach{it.set(true)};super.handleOnStop()}
    override fun handleOnDestroy(){destroyed=true;stops.values.forEach{it.set(true)}
        synchronized(targetMutex){held.entries.toList().forEach{(id,h)->if(h.io==0){leases.remove(id,h.token);held.remove(id)}}}
        io.shutdown();super.handleOnDestroy()}
}
