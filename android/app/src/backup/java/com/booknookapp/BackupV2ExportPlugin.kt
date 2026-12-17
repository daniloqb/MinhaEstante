package com.booknookapp

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.StatFs
import android.os.SystemClock
import android.provider.DocumentsContract
import android.util.Base64
import androidx.activity.result.ActivityResult
import com.getcapacitor.*
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONArray
import org.json.JSONObject
import java.io.*
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/** Owned app backup service. Managed bytes stay native; no SQL, association mutation or external deletion. */
@CapacitorPlugin(name = "BackupV2Export")
internal open class BackupV2ExportPlugin : Plugin() {
    companion object {
        private val owner = BackupExportOwnership()
        internal fun libraryBusy() = owner.get()!=null || streams.isNotEmpty()
        private val cancelled = ConcurrentHashMap<String, AtomicBoolean>()
        private val faults = ConcurrentHashMap<String, String>()
        private val streams = ConcurrentHashMap<String, Closeable>()
        private const val MAX_BYTES = 101L * 1024 * 1024
    }
    protected val io = Executors.newSingleThreadExecutor()
    private var selectedOperation: String? = null
    @Volatile private var hybridPicker=false
    private val timing = BackupExportTiming()
    private val ordinaryDev get() = BackupAppEnvironment.ordinary(context)
    protected open val root get() = File(context.cacheDir, "backup-v2-export").also { it.mkdirs() }
    protected open val receipts by lazy { AndroidMetadataFiles(File(context.filesDir, "backup-v2-export-journal"), BackupCapacity.JOURNAL) }
    protected open val maxBytes get() = MAX_BYTES
    protected open val journeyDatabase get()=context.getDatabasePath("minha_estante_dbSQLite.db")
    protected open val leaseTarget:String? get()=null
    private val hybridOperations=ConcurrentHashMap<String,Long>()
    private val finishingHybrid=ConcurrentHashMap.newKeySet<String>()
    protected open fun beforeHybridSelect(id:String){beforeSelect(id)}
    private val exportContextId = java.util.UUID.randomUUID().toString()
    private val recovery by lazy { SyntheticExportRecovery(context,
        { bridge.getPlugin("DigitalLibraryStorage").instance as DigitalLibraryStoragePlugin },exportContextId,
        { streams.isNotEmpty() },ActiveExportRecoveryAccess(
            { token -> owner.acquire("recovery-$token") },{ token -> owner.release("recovery-$token"); Unit },
            { owner.get()!=null || streams.isNotEmpty() })) }
    private fun hash(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
    private fun id(call: PluginCall): String = call.getString("operationId")!!.also {
        if (!it.matches(Regex("backup-[a-f0-9-]{36}"))) throw BackupZipProof.Failure("INVALID_REFERENCE")
    }
    protected open fun gate(call: PluginCall) { BackupAppEnvironment.assert(context)
        if (!ordinaryDev) throw BackupZipProof.Failure("CAPABILITY_UNAVAILABLE") }
    private fun diagnostic() { if(!SyntheticExportPolicy.originalDevEnabled(BuildConfig.DEBUG,context.packageName)) throw BackupZipProof.Failure("CAPABILITY_UNAVAILABLE") }
    protected fun receipt(id: String): JSONObject = receipts.read(hash(id.toByteArray()))?.let { JSONObject(String(it)) }
        ?: throw BackupZipProof.Failure("RECOVERY_REQUIRED")
    protected fun checkpoint(id: String, stage: String, uri: Uri? = null, errorCode: String? = null) {
        val value = receipts.read(hash(id.toByteArray()))?.let { JSONObject(String(it)) } ?: JSONObject().put("version", 1).put("operationId", id)
        value.put("stage", stage)
        if(hybridOperations.containsKey(id))value.put("formatVersion",4)
        if (errorCode != null) value.put("errorCode", errorCode)
        if (uri != null) value.put("destination", uri.toString()) // private only, never returned to JS
        augmentCheckpoint(id, value)
        receipts.write(hash(id.toByteArray()), value.toString().toByteArray())
    }
    protected open val defaultTiming get() = ordinaryDev
    protected open fun check(id: String) {
        if (cancelled[id]?.get() == true) throw BackupZipProof.Failure("CANCELLED")
        if(hybridOperations[id]?.let{SystemClock.elapsedRealtime()>=it}==true)throw BackupZipProof.Failure("SESSION_EXPIRED")
        if (defaultTiming && !hybridOperations.containsKey(id)) timing.check(id,SystemClock.elapsedRealtime())
    }
    private fun ok(call: PluginCall, value: JSONObject = JSONObject()) { call.resolve(JSObject().put("status", "success").put("value", value)) }
    private fun failed(call: PluginCall, error: Exception, operation: String? = null) {
        val code = if (operation != null && cancelled[operation]?.get() == true) "CANCELLED" else when(error) {
            is BackupZipProof.Failure -> error.code
            is StorageFailure -> error.code
            is SecurityException -> "PERMISSION_REQUIRED"
            is FileNotFoundException -> "MEDIA_UNAVAILABLE"
            else -> BackupCapacity.failure(error) ?: "IO_FAILED"
        }
        var outputClosed = false
        if (operation != null && failureMayCheckpoint(call, operation)) { try {
            runCatching{streams.remove(operation)?.close()}
            outputClosed = receipt(operation).optString("stage") in setOf("closed-unverified", "verifying", "verified-awaiting-snapshot")
            checkpoint(operation, if(code == "CANCELLED") "cancelled" else "failed", errorCode=code)
        } catch (_: Exception) {} }
        call.resolve(JSObject().put("status", "error").put("code", code).put("outputClosed", outputClosed).put("operationStarted",operation!=null&&operation==selectedOperation))
    }
    private fun async(call: PluginCall, work: () -> JSONObject) = io.execute { try { gate(call); ok(call, work()) } catch(e: Exception) { failed(call, e, call.getString("operationId")) } }
    private fun operationRoot(id: String): File = File(root, id).also { if (!it.exists()) it.mkdirs() }
    protected fun metadataFile(id: String, path: String): File {
        if (!path.matches(Regex("(books|reading|manifest)\\.json|covers/[a-zA-Z0-9_-]+\\.(png|jpg|webp)"))) throw BackupZipProof.Failure("INVALID_PATH")
        return File(operationRoot(id), "stage-${hash(path.toByteArray())}.bin")
    }
    private fun record(source: JSONObject): ImportRecord {
        val reference = source.getString("storageReference")
        if (!reference.matches(Regex("[a-f0-9-]{36}"))) throw BackupZipProof.Failure("INVALID_REFERENCE")
        val journal = ImportJournal(AndroidMetadataFiles(File(context.filesDir, "digital-storage-v1")))
        val record = journal.all().firstOrNull { it.token == reference && it.stage == "COMPLETED" && it.link.isNotEmpty() }
            ?: throw BackupZipProof.Failure("MEDIA_UNAVAILABLE")
        val link = JSONObject(record.link)
        if (record.size != source.getLong("sizeBytes") || record.hash != source.getString("sha256") || record.spec.format != source.getString("format")
            || link.getInt("bookId") != source.getInt("bookId") || link.getString("attachmentId") != source.getString("attachmentId")) throw BackupZipProof.Failure("CONFLICT")
        return record
    }
    protected open fun openManaged(source: JSONObject): InputStream {
        val record = record(source)
        val prefs = context.getSharedPreferences("digital_library_saf_v1", Context.MODE_PRIVATE)
        val tree = Uri.parse(prefs.getString("tree.${record.spec.tree}", null) ?: throw BackupZipProof.Failure("MEDIA_UNAVAILABLE"))
        if (context.contentResolver.persistedUriPermissions.none { it.uri == tree && it.isReadPermission }) throw BackupZipProof.Failure("PERMISSION_REQUIRED")
        return context.contentResolver.openInputStream(Uri.parse(record.uri)) ?: throw BackupZipProof.Failure("MEDIA_UNAVAILABLE")
    }
    // Policy hooks only; the ZIP writer, CRC/SHA readback and app identity gate remain shared.
    protected open fun augmentCheckpoint(id: String, value: JSONObject) {
        if(!value.has("createdAt"))value.put("createdAt",System.currentTimeMillis())
        if(!value.has("exportContextId"))value.put("exportContextId",exportContextId)
    }
    protected open fun failureMayCheckpoint(call: PluginCall, id: String) = selectedOperation == id && owner.get() == id
    protected fun activeOperation() = owner.get()
    private fun unresolved(value: JSONObject): Boolean = if(value.optInt("formatVersion") in 3..4)
        value.optString("stage")!="completed"&&!HybridBackupCleanup.resolved(value) else when(value.optString("stage")) {
        "completed" -> false
        "closed-unconfirmed", "abandoned" -> !SyntheticExportRecovery.validAudit(value)
        "failed", "cancelled" -> !HybridBackupCleanup.resolved(value) && (value.optString("destination").isNotBlank() || value.has("verificationReceipt"))
        else -> true
    }
    protected open fun beforeSelect(id: String) {
        if(receipts.keys().any { key -> receipts.read(key)?.let { unresolved(JSONObject(String(it))) } != false })
            throw BackupZipProof.Failure("RECOVERY_REQUIRED")
        timing.selecting(id,SystemClock.elapsedRealtime())
    }
    private fun assertEmptyDestination(id: String, uri: Uri) {
        if(uri.scheme!="content" || !DocumentsContract.isDocumentUri(context,uri)) throw BackupZipProof.Failure("INVALID_REFERENCE")
        context.contentResolver.query(uri,arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME),null,null,null)?.use { c ->
            if(!c.moveToFirst() || c.getString(0)!=destinationTitle(id)) throw BackupZipProof.Failure("CONFLICT")
        } ?: throw BackupZipProof.Failure("MEDIA_UNAVAILABLE")
        context.contentResolver.openInputStream(uri)?.use { if(it.read()!=-1) throw BackupZipProof.Failure("CONFLICT") }
            ?: throw BackupZipProof.Failure("MEDIA_UNAVAILABLE")
    }
    protected open fun validateDestination(id: String, uri: Uri) {
        assertEmptyDestination(id,uri)
        timing.selected(id,SystemClock.elapsedRealtime())
    }
    protected open fun validateExport(id: String, manifest: JSONObject, sources: JSONArray) {}
    protected open fun beforeConfirm(id: String) {}
    protected open fun verifiedReceipt(id: String, value: JSONObject) {
        val r=receipt(id).put("verificationReceipt",value)
        receipts.write(hash(id.toByteArray()),r.toString().toByteArray())
    }
    protected open fun drained() {}
    protected open fun destinationTitle(id: String) = "MinhaEstante_Backup_v2_${id}.zip"
    protected open fun openPayload(id: String, source: JSONObject): InputStream =
        if (source.has("storageReference")) openManaged(source) else metadataFile(id,source.getString("archivePath")).inputStream()
    @PluginMethod fun capabilities(call: PluginCall) = async(call) {
        JSONObject().put("enabled", true).put("hybrid",true).put("maxBytes", maxBytes).put("temporaryAvailableBytes", StatFs(context.cacheDir.path).availableBytes)
    }
    @PluginMethod open fun reviewExportOperations(call: PluginCall) = async(call) {
        recovery.run(call.getString("targetId").orEmpty())
    }
    @PluginMethod open fun recoverExportOperation(call: PluginCall) = async(call) {
        recovery.run(call.getString("targetId").orEmpty(),call.getString("action").orEmpty(),call.getString("operationId"),
            call.getString("expectedJournalSha256"),call.getBoolean("confirmed",false)==true)
    }
    @PluginMethod open fun diagnoseChromeExternal(call: PluginCall) = async(call) {
        diagnostic()
        // Only the pre-authorized 4.2A synthetic tree; no general filesystem scan or personal file picker.
        val owned = ImportJournal(AndroidMetadataFiles(File(context.filesDir,"digital-storage-v1"))).read("dev-proof-42a-pdf")
            ?: throw BackupZipProof.Failure("MEDIA_UNAVAILABLE")
        val prefs = context.getSharedPreferences("digital_library_saf_v1", Context.MODE_PRIVATE)
        val tree = Uri.parse(prefs.getString("tree.${owned.spec.tree}",null) ?: throw BackupZipProof.Failure("MEDIA_UNAVAILABLE"))
        if(context.contentResolver.persistedUriPermissions.none { it.uri==tree && it.isReadPermission }) throw BackupZipProof.Failure("PERMISSION_REQUIRED")
        val children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,DocumentsContract.getTreeDocumentId(tree))
        val observations=JSONArray()
        context.contentResolver.query(children,arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME),null,null,null)!!.use { cursor ->
            while(cursor.moveToNext()) {
                val name=cursor.getString(1)
                if(!name.matches(Regex("minhaestante-synthetic-external-42b( \\([0-9]+\\))?\\.zip"))) continue
                if(observations.length()>=10) throw BackupZipProof.Failure("LIMIT_EXCEEDED")
                val uri=DocumentsContract.buildDocumentUriUsingTree(tree,cursor.getString(0));val file=File(root,"chrome-external-${observations.length()}.zip")
                var count=0L
                val digest=context.contentResolver.openInputStream(uri)!!.use { input -> file.outputStream().use { output ->
                    val bounded=object:FilterInputStream(input){override fun read(b:ByteArray,off:Int,len:Int):Int {val n=`in`.read(b,off,len);if(n>0)count+=n;if(count>128*1024)throw BackupZipProof.Failure("LIMIT_EXCEEDED");return n}}
                    IncrementalCopy.digest(bounded,output)
                } }
                var valid=false;var entries=0
                try {entries=BackupZipProof.inspect(file).size;valid=true}catch(_:Exception){}
                val bytes=file.readBytes();val signature=bytes.asList().windowed(4).any {it==listOf<Byte>(80,75,5,6)}
                observations.put(JSONObject().put("bytes",digest.size).put("sha256",digest.sha256).put("valid",valid).put("entries",entries).put("hasEocd",signature))
            }
        }
        val report=JSONObject().put("scope","authorized-synthetic-tree").put("matches",observations)
        File(root,"chrome-external-diagnostic.json").writeText(report.toString());report
    }
    @PluginMethod open fun selectChromeExternalDiagnostic(call: PluginCall) {
        try {
            diagnostic()
            gate(call)
            if (call.getString("interaction") != "user-initiated" || owner.get() != null) throw BackupZipProof.Failure("CONFLICT")
            activity.runOnUiThread {
                try { startActivityForResult(call, Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE); type = "application/zip"
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }, "chromeExternalSelected") } catch (e: Exception) { failed(call, e) }
            }
        } catch (e: Exception) { failed(call, e) }
    }
    @ActivityCallback private fun chromeExternalSelected(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        io.execute {
            try {
                diagnostic()
                gate(call)
                val uri = result.data?.data
                if (result.resultCode != Activity.RESULT_OK || uri == null) throw BackupZipProof.Failure("CANCELLED")
                val name = context.contentResolver.query(uri, arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME), null, null, null)?.use {
                    if (it.moveToFirst()) it.getString(0) else null
                }
                // The explicit read-only picker never opens arbitrary personal ZIP contents.
                if (name == null || !name.matches(Regex("minhaestante-synthetic-external-42b( \\([0-9]+\\))?\\.zip"))) throw BackupZipProof.Failure("INVALID_REFERENCE")
                val copy = File(root, "chrome-selected-${System.currentTimeMillis()}.zip")
                var count = 0L
                val observed = context.contentResolver.openInputStream(uri)!!.use { input -> copy.outputStream().use { output ->
                    val bounded = object : FilterInputStream(input) {
                        override fun read(b: ByteArray, off: Int, len: Int): Int {
                            val n = `in`.read(b, off, minOf(len.toLong(), 128 * 1024 - count + 1).toInt())
                            if (n > 0) count += n
                            if (count > 128 * 1024) throw BackupZipProof.Failure("LIMIT_EXCEEDED")
                            return n
                        }
                    }
                    IncrementalCopy.digest(bounded, output)
                } }
                var valid = false; var entries = 0
                try { entries = BackupZipProof.inspect(copy).size; valid = true } catch (_: Exception) { }
                val bytes = copy.readBytes()
                val report = JSONObject().put("scope", "user-selected-synthetic-document").put("bytes", observed.size).put("sha256", observed.sha256)
                    .put("valid", valid).put("entries", entries).put("hasEocd", bytes.asList().windowed(4).any { it == listOf<Byte>(80,75,5,6) })
                File(root, "chrome-selected-diagnostic.json").writeText(report.toString()); ok(call, report)
            } catch (e: Exception) { failed(call, e) }
        }
    }
    @PluginMethod fun setDiagnosticFault(call: PluginCall) = async(call) {
        diagnostic()
        val id=id(call); val mode=call.getString("mode")
        if(owner.get()!=id || mode !in setOf("write","finalize","verify")) throw BackupZipProof.Failure("INVALID_REFERENCE")
        faults[id]=mode!!; JSONObject()
    }
    @PluginMethod fun validateSources(call: PluginCall) = async(call) {
        val sources = call.getArray("sources") ?: JSONArray()
        for (i in 0 until sources.length()) openManaged(sources.getJSONObject(i)).use { }
        JSONObject().put("accessible", true)
    }
    @PluginMethod fun selectDestination(call: PluginCall) = io.execute {
        var claimed: String? = null
        try {
            gate(call); val id = id(call)
            if (call.getString("interaction") != "user-initiated") throw BackupZipProof.Failure("PERMISSION_REQUIRED")
            if (receipts.read(hash(id.toByteArray())) != null) throw BackupZipProof.Failure("CONFLICT")
            beforeSelect(id)
            if (!owner.acquire(id,leaseTarget)) throw BackupZipProof.Failure("CONFLICT")
            claimed = id
            selectedOperation = id
            cancelled[id] = AtomicBoolean(false); checkpoint(id, "selecting")
            activity.runOnUiThread {
                try { startActivityForResult(call, Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE); type = "application/zip"; putExtra(Intent.EXTRA_TITLE, destinationTitle(id))
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
                }, "destinationSelected") } catch(e: Exception) { failed(call, e, id); owner.release(id) }
            }
        } catch(e: Exception) { claimed?.let { owner.release(it); cancelled.remove(it) }; failed(call, e) }
    }
    @ActivityCallback private fun destinationSelected(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        io.execute {
            val id = id(call); val uri = result.data?.data
            try {
                // A returned document may exist even if later validation/session checks fail.
                // Keep its reference private; recovery must never infer nonexistence from a failed callback.
                if (uri != null && owner.get() == id && failureMayCheckpoint(call, id)) checkpoint(id, "selecting", uri)
                if(result.resultCode==Activity.RESULT_OK && uri!=null && owner.get()==id) {
                    try { context.contentResolver.takePersistableUriPermission(uri, result.data!!.flags and
                        (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)) } catch(_:SecurityException) {}
                }
                gate(call)
                if (owner.get() != id) throw BackupZipProof.Failure("CONFLICT")
                if (result.resultCode != Activity.RESULT_OK || uri == null) throw BackupZipProof.Failure("CANCELLED")
                validateDestination(id, uri)
                checkpoint(id, "destination-selected", uri); check(id)
                try { context.contentResolver.takePersistableUriPermission(uri, (result.data!!.flags and (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION))) } catch (_: SecurityException) { }
                ok(call)
            } catch(e: Exception) { failed(call, e, id); owner.release(id); cancelled.remove(id) }
        }
    }
    private fun hybridResources(id:String):(Closeable)->Unit {
        val resources=ConcurrentHashMap.newKeySet<Closeable>()
        streams[id]=Closeable{resources.forEach{runCatching{it.close()}}}
        return {resources.add(it);Unit}
    }
    private fun hybridFolder(id:String,uri:Uri,opened:(Closeable)->Unit={}):HybridBackupFolder = HybridBackupFolder(context,uri,opened,
        {parent,name,mime->val r=receipt(id);r.put("creationIntent",JSONObject().put("parent",parent.toString()).put("name",name).put("mime",mime));receipts.write(hash(id.toByteArray()),r.toString().toByteArray())},
        {parent,name,mime,created->val r=receipt(id);val rows=r.optJSONArray("createdDocuments")?:JSONArray()
            val doc=JSONObject().put("parent",parent.toString()).put("name",name).put("mime",mime).put("uri",created.toString())
            if(parent.toString()==r.optString("journeyDirectory")) {
                HybridBackupCleanup.appendOwnership(journeyOwnership(id),doc);r.put("journeyOwnership",true)
            } else rows.put(doc)
            if(name=="jornada")r.put("journeyDirectory",created.toString())
            r.put("createdDocuments",rows);r.remove("creationIntent");receipts.write(hash(id.toByteArray()),r.toString().toByteArray())})
    private fun journeyOwnership(id:String)=File(operationRoot(id),"stage-${hash("journey-ownership".toByteArray())}.bin")
    private fun assertJourneyCurrent(id:String){
        val expected=receipt(id).optJSONObject("journey")?:return
        val current=JourneyBackup.fingerprint(journeyDatabase){check(id)}
        if((JourneyJsonl.kinds+"contentSha256").any{current.get(it).toString()!=expected.get(it).toString()})throw StorageFailure("CONFLICT")
    }
    @PluginMethod fun prepareJourney(call:PluginCall)=async(call){val id=id(call);check(id)
        if(owner.get()!=id||receipt(id).getString("stage")!in setOf("destination-selected","preparing"))throw StorageFailure("CONFLICT")
        val j=JourneyBackup.snapshot(journeyDatabase,operationRoot(id)){check(id);BackupCapacity.privateSpace(context)}
        val r=receipt(id).put("journey",j);receipts.write(hash(id.toByteArray()),r.toString().toByteArray());j
    }
    private fun removeTemporary(base:File,id:String) {
        HybridBackupCleanup.temporary(context.cacheDir,base,id)
    }
    /** Runs on the same serial I/O queue as the writer. Never resumes streaming. */
    private fun finishHybrid(id:String,store:AndroidMetadataFiles=receipts,temporary:File=root):JSONObject {
        val key=hash(id.toByteArray());val r=JSONObject(String(store.read(key)?:throw StorageFailure("RECOVERY_REQUIRED")))
        if(r.optString("operationId")!=id||r.optInt("formatVersion") !in 3..4||streams.containsKey(id))throw StorageFailure("RECOVERY_REQUIRED")
        if(r.optString("stage")=="completed"||HybridBackupCleanup.resolved(r)) {
            removeTemporary(temporary,id)
            return JSONObject().put("state",if(r.optString("stage")=="completed")"completed" else "cancelled").also{r.optJSONObject("verificationReceipt")?.let{report->it.put("report",report)}}
        }
        val destination=r.optString("destination");val report=r.optJSONObject("hybridPendingReport")
        if(destination.isNotEmpty()&&report!=null) {
            val folder=HybridBackupFolder(context,Uri.parse(destination))
            if(folder.children(folder.root).containsKey("backup-completo.json")) {
                val marker=report.getJSONObject("completion")
                HybridBackupWriter.verify(folder,marker)
                report.put("status","completed");r.put("verificationReceipt",report).put("stage","completed");r.remove("creationIntent")
                store.write(key,r.toString().toByteArray());removeTemporary(temporary,id)
                return JSONObject().put("state","completed").put("report",report)
            }
        }
        HybridBackupCleanup.remove(context,r,File(File(temporary,id),"stage-${hash("journey-ownership".toByteArray())}.bin")){store.write(key,r.toString().toByteArray())}
        removeTemporary(temporary,id)
        r.put("stage","cancelled").put("cleanup",JSONObject().put("version",1).put("ioDrained",true).put("temporaryRemoved",true).put("confirmedAt",System.currentTimeMillis()))
        store.write(key,r.toString().toByteArray())
        return JSONObject().put("state","cancelled")
    }
    @PluginMethod fun finishHybridOperation(call:PluginCall)=async(call) {
        val id=id(call)
        try{finishHybrid(id)}finally{owner.release(id);cancelled.remove(id);streams.remove(id);hybridOperations.remove(id);finishingHybrid.remove(id)}
    }
    /** Boot-time reconciliation of owned journals, including catalogs other than the selected one. */
    @PluginMethod fun recoverHybridOperations(call:PluginCall)=async(call) {synchronized(LibraryActivationPolicy.monitor){
        if(owner.get()!=null||streams.isNotEmpty()||SyntheticTargetLeases.holders.isNotEmpty())throw StorageFailure("OPERATION_CONFLICT")
        val locations=mutableListOf(File(context.filesDir,"backup-v2-export-journal") to File(context.cacheDir,"backup-v2-export"))
        val parent=File(context.filesDir,IsolatedRestoreEnvironment.parent(context))
        for(entry in parent.listFiles().orEmpty()) {
            if(!entry.name.matches(Regex("[a-f0-9-]{36}"))||!entry.isDirectory||entry.canonicalFile!=File(parent.canonicalFile,entry.name))throw StorageFailure("OWNERSHIP_MISMATCH")
            if(LibraryLifecycle.retired(context,entry.name))continue
            val identity=SyntheticExportCatalog.identity(context,entry.name)
            locations.add(File(identity.root,"export-journal") to File(context.cacheDir,"synthetic-backup-export/${entry.name}"))
        }
        var ended=0
        for((directory,temp) in locations)if(directory.exists()) {
            val store=SyntheticExportCatalog.metadata(directory)
            for(key in store.keys()) {
                val r=JSONObject(String(store.read(key)?:throw StorageFailure("RECOVERY_REQUIRED")))
                val incomplete=unresolved(r)
                // A process may die after the completed receipt but before JS requests staging cleanup.
                // Terminal v3 journals also pass through finishHybrid; it preserves all completed SAF output.
                if(incomplete||r.optInt("formatVersion") in 3..4) {
                    if(r.optInt("formatVersion") !in 3..4)throw StorageFailure("RECOVERY_REQUIRED")
                    val id=r.getString("operationId");if(!id.matches(Regex("backup-[a-f0-9-]{36}"))||hash(id.toByteArray())!=key)throw StorageFailure("OWNERSHIP_MISMATCH")
                    finishHybrid(id,store,temp);if(incomplete)ended++
                }
            }
        }
        JSONObject().put("ended",ended)
    }}
    @PluginMethod fun selectHybridDestination(call:PluginCall)=io.execute {
        var claimed:String?=null
        try {gate(call);val id=id(call)
            if(call.getString("interaction")!="user-initiated"||receipts.read(hash(id.toByteArray()))!=null)throw StorageFailure("CONFLICT")
            beforeHybridSelect(id);if(!owner.acquire(id,leaseTarget))throw StorageFailure("CONFLICT")
            claimed=id;selectedOperation=id;hybridOperations[id]=SystemClock.elapsedRealtime()+24L*60*60*1000;cancelled[id]=AtomicBoolean(false)
            checkpoint(id,"selecting");val r=receipt(id).put("formatVersion",4);receipts.write(hash(id.toByteArray()),r.toString().toByteArray());hybridPicker=true
            activity.runOnUiThread {try{startActivityForResult(call,Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION),"hybridDestinationSelected")}
                catch(e:Exception){hybridPicker=false;failed(call,e,id);owner.release(id)}}
        }catch(e:Exception){claimed?.let{owner.release(it)};failed(call,e,claimed)}
    }
    @ActivityCallback private fun hybridDestinationSelected(call:PluginCall?,result:ActivityResult){if(call==null)return
        hybridPicker=false
        io.execute {val id=id(call)
            try {gate(call);if(owner.get()!=id)throw StorageFailure("CONFLICT")
                val tree=result.data?.data;if(result.resultCode!=Activity.RESULT_OK||tree==null)throw StorageFailure("CANCELLED")
                context.contentResolver.takePersistableUriPermission(tree,result.data!!.flags and (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION))
                check(id);val folder=hybridFolder(id,tree);val name="MinhaEstante_Backup_${id.removePrefix("backup-")}"
                val uri=folder.document(tree,name,DocumentsContract.Document.MIME_TYPE_DIR)
                checkpoint(id,"destination-selected",uri);check(id)
                if(HybridBackupFolder(context,uri).children(uri).isNotEmpty())throw StorageFailure("CONFLICT")
                ok(call,JSONObject().put("destinationSpaceKnown",SafAvailableSpace.read(context.contentResolver,uri)!=null))
            }catch(e:Exception){failed(call,e,id);owner.release(id);cancelled.remove(id)}
        }
    }
    @PluginMethod fun writeHybrid(call:PluginCall)=io.execute {var operation:String?=null
        try {gate(call);val id=id(call);operation=id;check(id)
            if(owner.get()!=id||receipt(id).optInt("formatVersion") !in 3..4)throw StorageFailure("CONFLICT")
            val text=call.getString("manifest")?:throw StorageFailure("INVALID_MANIFEST")
            if(text.toByteArray().size>1024*1024)throw StorageFailure("LIMIT_EXCEEDED")
            val manifest=JSONObject(text);if(manifest.optString("backupId")!=id)throw StorageFailure("INVALID_REFERENCE")
            val descriptors=call.getArray("sources")?:throw StorageFailure("INVALID_REFERENCE")
            validateExport(id,manifest,descriptors);checkpoint(id,"transferring")
            val register=hybridResources(id)
            val folder=hybridFolder(id,Uri.parse(receipt(id).getString("destination")),register)
            var last=0L
            assertJourneyCurrent(id)
            if(manifest.optInt("formatVersion")==4 && JourneyJsonl.canonical(manifest.getJSONObject("journey"))!=JourneyJsonl.canonical(receipt(id).getJSONObject("journey")))throw StorageFailure("INTEGRITY_MISMATCH")
            val writer=HybridBackupWriter(folder,{check(id)},{source->openPayload(id,source).also(register)},progress={stage,bytes,total,files,count->
                val now=System.nanoTime();if(now-last>100_000_000L||bytes==total){last=now;notifyListeners("progress",JSObject().put("operationId",id).put("direction","export").put("stage",stage).put("bytesProcessed",bytes).put("totalBytes",total).put("filesProcessed",files).put("totalFiles",count).put("cancellable",true))}},journeyOpen={path->JourneyJsonl.file(operationRoot(id),path).inputStream().also(register)})
            val report=writer.write(manifest,descriptors)
            val r=receipt(id).put("hybridPendingReport",report);receipts.write(hash(id.toByteArray()),r.toString().toByteArray())
            checkpoint(id,"closed-unverified");ok(call,report)
        }catch(e:Exception){failed(call,e,operation);operation?.let{owner.release(it)}}finally{operation?.let{streams.remove(it)}}
    }
    @PluginMethod fun confirmHybrid(call:PluginCall)=async(call){val id=id(call);check(id)
        if(owner.get()!=id||receipt(id).optInt("formatVersion") !in 3..4||receipt(id).optString("stage")!="closed-unverified")throw StorageFailure("CONFLICT")
        beforeConfirm(id);assertJourneyCurrent(id);val report=receipt(id).getJSONObject("hybridPendingReport");val marker=report.getJSONObject("completion")
        val register=hybridResources(id);val folder=hybridFolder(id,Uri.parse(receipt(id).getString("destination")),register);checkpoint(id,"verifying")
        val start=System.nanoTime();var last=0L
        HybridBackupWriter.verify(folder,marker,{check(id)},{stage,bytes,total,files,count->val now=System.nanoTime();if(now-last>100_000_000L||bytes==total){last=now;notifyListeners("progress",JSObject().put("operationId",id).put("direction","export").put("stage",stage).put("bytesProcessed",bytes).put("totalBytes",total).put("filesProcessed",files).put("totalFiles",count).put("cancellable",true))}},false)
        beforeConfirm(id);assertJourneyCurrent(id);synchronized(cancelled){check(id);finishingHybrid.add(id)}
        notifyListeners("progress",JSObject().put("operationId",id).put("direction","export").put("stage","finalizing").put("bytesProcessed",0).put("totalBytes",JSONObject.NULL).put("filesProcessed",0).put("totalFiles",JSONObject.NULL).put("cancellable",false))
        // Cancellation no longer interrupts the final marker/readback acknowledgement.
        val bytes=marker.toString().toByteArray(Charsets.UTF_8);folder.write("backup-completo.json"){it.write(bytes)}
        val actual=folder.json("backup-completo.json");HybridBackupMarker.verify(actual)
        if(HybridBackupMarker.digest(actual)!=marker.getString("setSha256"))throw StorageFailure("INTEGRITY_MISMATCH")
        folder.validateStructure((0 until marker.getJSONArray("files").length()).map{marker.getJSONArray("files").getJSONObject(it).getString("relativePath")},marker.optJSONObject("journey"))
        report.getJSONObject("metrics").put("verificationMs",(System.nanoTime()-start)/1_000_000)
        report.put("status","completed");verifiedReceipt(id,report);checkpoint(id,"completed");owner.release(id);cancelled.remove(id);hybridOperations.remove(id);finishingHybrid.remove(id);streams.remove(id);report
    }
    @PluginMethod fun stageMetadata(call: PluginCall) = async(call) {
        val id = id(call); check(id)
        if (owner.get() != id || receipt(id).getString("stage") !in setOf("destination-selected", "preparing")) throw BackupZipProof.Failure("CONFLICT")
        val path = call.getString("archivePath") ?: throw BackupZipProof.Failure("INVALID_PATH")
        val text = call.getString("text"); val base64 = call.getString("base64")
        if ((text?.length ?: 0) > 1024 * 1024 || (base64?.length ?: 0) > 3 * 1024 * 1024) throw BackupZipProof.Failure("LIMIT_EXCEEDED")
        val bytes = if (text != null && path.endsWith(".json")) text.toByteArray() else if (base64 != null && path.startsWith("covers/")) Base64.decode(base64, Base64.DEFAULT)
            else throw BackupZipProof.Failure("INVALID_REFERENCE")
        // Capacitor getLong accepts only boxed Long; JSON bridge small integers are Integer.
        val expectedSize = call.data.opt("sizeBytes") as? Number ?: throw BackupZipProof.Failure("INVALID_REFERENCE")
        if (bytes.size > 2 * 1024 * 1024 || expectedSize.toDouble() != bytes.size.toDouble() || hash(bytes) != call.getString("sha256")) throw BackupZipProof.Failure("INTEGRITY_MISMATCH")
        val file = metadataFile(id, path)
        if (file.exists()) throw BackupZipProof.Failure("CONFLICT")
        file.outputStream().use { it.write(bytes) }; checkpoint(id, "preparing")
        JSONObject()
    }
    @PluginMethod fun write(call: PluginCall) = io.execute {
        var operation: String? = null
        try {
            gate(call); val id = id(call); operation = id; check(id)
            if (owner.get() != id) throw BackupZipProof.Failure("CONFLICT")
            val manifestText = call.getString("manifest") ?: throw BackupZipProof.Failure("INVALID_MANIFEST")
            if (manifestText.toByteArray().size > 1024 * 1024) throw BackupZipProof.Failure("LIMIT_EXCEEDED")
            val manifest = JSONObject(manifestText)
            if (manifest.getInt("backupVersion") != 2 || manifest.getString("backupId") != id || manifest.getString("format") != "minhaestante-backup") throw BackupZipProof.Failure("INVALID_MANIFEST")
            val descriptors = call.getArray("sources") ?: throw BackupZipProof.Failure("INVALID_REFERENCE")
            validateExport(id, manifest, descriptors)
            var total = manifestText.toByteArray().size.toLong()
            val expected = mutableMapOf<String, Pair<Long, String>>()
            val sources = (0 until descriptors.length()).map { index ->
                val source = descriptors.getJSONObject(index); val path = source.getString("archivePath"); val size = source.getLong("sizeBytes"); val sha = source.getString("sha256")
                if (size < 0 || size > 104858276L || !sha.matches(Regex("[a-f0-9]{64}")) || expected.put(path, Pair(size,sha)) != null) throw BackupZipProof.Failure("INVALID_REFERENCE")
                total += size
                BackupZipProof.Source(path) {
                    check(id)
                    val input = openPayload(id, source)
                    val digest = MessageDigest.getInstance("SHA-256"); var count = 0L
                    val wrapper = object: FilterInputStream(input) {
                        override fun read(b: ByteArray, off: Int, len: Int): Int {
                            check(id); val n = `in`.read(b,off,len)
                            if (n > 0) { count += n; if (count > size) throw BackupZipProof.Failure("INTEGRITY_MISMATCH"); digest.update(b,off,n) }
                            if (n < 0 && (count != size || digest.digest().joinToString("") { "%02x".format(it) } != sha)) throw BackupZipProof.Failure("INTEGRITY_MISMATCH")
                            return n
                        }
                        override fun close() { streams.remove(id); super.close() }
                    }
                    streams[id] = wrapper; wrapper
                }
            }.toMutableList()
            if (total > maxBytes || sources.size + 1 > BackupCapacity.ENTRIES) throw BackupZipProof.Failure("LIMIT_EXCEEDED")
            BackupCapacity.privateSpace(context, total + 3L * 1024 * 1024)
            val manifestBytes = manifestText.toByteArray(); expected["manifest.json"] = Pair(manifestBytes.size.toLong(),hash(manifestBytes))
            sources.add(BackupZipProof.Source("manifest.json") { ByteArrayInputStream(manifestBytes) })
            val startedAt=System.nanoTime()
            checkpoint(id,"writing")
            val uri = Uri.parse(receipt(id).getString("destination"))
            if((SafAvailableSpace.read(context.contentResolver, uri) ?: Long.MAX_VALUE) < total + 3L * 1024 * 1024)
                throw BackupZipProof.Failure("INSUFFICIENT_SPACE")
            // Staging may take time. Check again before any truncating open.
            if (ordinaryDev) assertEmptyDestination(id,uri)
            val raw = context.contentResolver.openOutputStream(uri,"wt") ?: throw BackupZipProof.Failure("IO_FAILED")
            val writtenSha = MessageDigest.getInstance("SHA-256")
            var written=0L
            var spaceChecked=0L
            val output = object: FilterOutputStream(raw) {
                override fun write(b: ByteArray, off: Int, len: Int) { check(id)
                    if(written-spaceChecked >= 1024*1024) { spaceChecked=written;BackupCapacity.privateSpace(context,total+3L*1024*1024)
                        if((SafAvailableSpace.read(context.contentResolver,uri) ?: Long.MAX_VALUE)<1024*1024)throw StorageFailure("INSUFFICIENT_SPACE") }
                    if(faults[id]=="write" && written>=1024)throw BackupZipProof.Failure("DESTINATION_WRITE")
                    out.write(b,off,len); writtenSha.update(b,off,len);written+=len }
                override fun write(b: Int) { write(byteArrayOf(b.toByte()),0,1) }
            }
            var last = 0L
            val metrics = BackupZipProof.write(sources,output,stop={cancelled[id]?.get()==true},progress={ p ->
                if (p.phase == "before-finalize") {checkpoint(id,"finalizing");if(faults[id]=="finalize")throw BackupZipProof.Failure("DESTINATION_WRITE")}
                val now=System.nanoTime()
                if (now-last>100_000_000L || p.phase in setOf("before-finalize","finalize")) { last=now; notifyListeners("progress",JSObject().put("operationId",id).put("stage",if(p.phase in setOf("finalize","before-finalize"))"finalizing" else "transferring")
                    .put("filesProcessed",p.files).put("totalFiles",sources.size).put("bytesProcessed",p.inputBytes).put("totalBytes",total)
                    .put("currentPath",p.path).put("outputBytes",p.outputBytes).put("direction","export").put("cancellable",true)) }
            })
            checkpoint(id,"closed-unverified"); check(id)
            if(faults[id]=="verify")throw BackupZipProof.Failure("INTEGRITY")
            notifyListeners("progress",JSObject().put("operationId",id).put("stage","verifying").put("filesProcessed",0).put("totalFiles",sources.size)
                .put("bytesProcessed",0).put("totalBytes",JSONObject.NULL).put("outputBytes",metrics.outputBytes).put("currentPath",JSONObject.NULL)
                .put("direction","export").put("cancellable",true))
            val copy = File(operationRoot(id),"verified.zip")
            val observed = context.contentResolver.openInputStream(uri)!!.use { input ->
                streams[id] = input
                try { var nextSpaceCheck=0L
                    copy.outputStream().use { target -> BackupExportReadback.copy(input,target,metrics.outputBytes,stop={check(id)
                        val now=SystemClock.elapsedRealtime();if(now>=nextSpaceCheck){BackupCapacity.privateSpace(context);nextSpaceCheck=now+500};false}) } }
                finally { streams.remove(id) }
            }
            if (observed.size != metrics.outputBytes || observed.sha256 != writtenSha.digest().joinToString("") { "%02x".format(it) }) throw BackupZipProof.Failure("INTEGRITY_MISMATCH")
            checkpoint(id,"verifying")
            val entries = BackupZipProof.inspect(copy,stop={check(id);false})
            if (entries.size != expected.size || entries.any { expected[it.path] != Pair(it.size,it.sha256) }) throw BackupZipProof.Failure("INTEGRITY_MISMATCH")
            check(id)
            verifiedReceipt(id, JSONObject().put("outputBytes",observed.size).put("zipSha256",observed.sha256)
                .put("entries",JSONArray(BackupZipProof.json(entries))).put("manifest",manifestText))
            checkpoint(id,"verified-awaiting-snapshot")
            ok(call,JSONObject().put("status","verified").put("outputBytes",observed.size).put("zipSha256",observed.sha256)
                .put("durationMs",(System.nanoTime()-startedAt)/1000000).put("writeDurationMs",metrics.durationMs).put("destination","saf").put("entries",JSONArray(BackupZipProof.json(entries.filter { it.path!="manifest.json" }))))
        } catch(e: Exception) { failed(call,e,operation); operation?.let { owner.release(it) } }
        finally { operation?.let { faults.remove(it); streams.remove(it)?.let { input -> try { input.close() } catch(_:Exception){} } } }
    }
    @PluginMethod fun confirm(call: PluginCall) = async(call) {
        val id=id(call); check(id)
        if(owner.get()!=id || receipt(id).getString("stage")!="verified-awaiting-snapshot") throw BackupZipProof.Failure("CONFLICT")
        beforeConfirm(id)
        checkpoint(id,"completed"); owner.release(id); cancelled.remove(id); JSONObject()
    }
    @PluginMethod fun cancel(call: PluginCall) {
        try { gate(call); val id=id(call)
            if(owner.get()!=id) throw BackupZipProof.Failure("CONFLICT")
            synchronized(cancelled){if(id !in finishingHybrid){cancelled[id]?.set(true);try {streams.remove(id)?.close()}catch(_:Exception){}}};ok(call)
        } catch(e:Exception){failed(call,e)}
    }
    @PluginMethod fun abandon(call: PluginCall) = async(call) {
        val id=id(call); val stage=receipt(id).getString("stage")
        if(owner.get()!=id && (selectedOperation!=id || stage !in setOf("failed","cancelled"))) throw BackupZipProof.Failure("CONFLICT")
        if(owner.get()==id && stage!="cancelled" && stage!="completed") checkpoint(id,if(cancelled[id]?.get()==true) "cancelled" else "failed")
        owner.release(id); cancelled.remove(id); faults.remove(id); streams.remove(id);hybridOperations.remove(id);finishingHybrid.remove(id); JSONObject()
    }
    @PluginMethod fun unfinished(call: PluginCall) = async(call) {
        val values=receipts.keys().mapNotNull { receipts.read(it)?.let { b -> JSONObject(String(b)) } }
            .filter { call.getBoolean("includeCompleted",false)==true || it.getString("stage")!="completed" }
        JSONObject().put("operations",JSONArray(values.map { JSONObject().put("operationId",it.getString("operationId")).put("stage",it.getString("stage")).put("blocking",unresolved(it)) }))
    }
    override fun handleOnStop() {
        if(!hybridPicker&&!activity.isChangingConfigurations)selectedOperation?.let{id->if(hybridOperations.containsKey(id)&&id !in finishingHybrid){
            cancelled[id]?.set(true);runCatching{streams.remove(id)?.close()}
            io.execute{try{finishHybrid(id)}catch(_:Exception){}finally{owner.release(id)}}
        }}
        super.handleOnStop()
    }
    override fun handleOnDestroy() {
        val id = selectedOperation
        if (id != null && owner.get() == id) {
            cancelled[id]?.set(true)
            try { streams.remove(id)?.close() } catch (_: Exception) { }
            // Drain the writer before releasing process ownership; a replacement WebView cannot overlap it.
            io.execute {
                try { if(hybridOperations.containsKey(id))finishHybrid(id) else if (receipt(id).optString("stage") != "completed") checkpoint(id, "cancelled") } catch (_: Exception) { }
                owner.release(id); cancelled.remove(id); faults.remove(id)
            }
        }
        io.execute { drained() }
        io.shutdown()
        super.handleOnDestroy()
    }
}
