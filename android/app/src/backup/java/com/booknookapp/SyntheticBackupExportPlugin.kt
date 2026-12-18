package com.booknookapp

import android.net.Uri
import android.provider.DocumentsContract
import android.os.SystemClock
import com.getcapacitor.*
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.InputStream
import java.util.UUID

/** Only source policy is specialized. All writing/CRC/SHA/SAF callbacks are inherited from 4.2B. */
@CapacitorPlugin(name="SyntheticBackupExport")
internal class SyntheticBackupExportPlugin : BackupV2ExportPlugin() {
    private data class Session(val target: String, val token: String, var expires: Long, val catalog: SyntheticExportCatalog,
        var operationId: String? = null, var entries: JSONArray = JSONArray())
    @Volatile private var session: Session? = null
    private val exportContextId = UUID.randomUUID().toString()
    private val recovery by lazy { SyntheticExportRecovery(context,{storage},exportContextId,{session != null || activeOperation() != null}) }
    private val storage get() = bridge.getPlugin("DigitalLibraryStorage").instance as DigitalLibraryStoragePlugin
    override val maxBytes get() = BackupCapacity.TOTAL
    override val journeyDatabase get()=current().catalog.database
    override val leaseTarget get()=current().target
    override val root get() = File(context.cacheDir,"synthetic-backup-export/${current().target}").also { it.mkdirs() }
    override val receipts get(): AndroidMetadataFiles {
        val root = current().catalog.root
        val directory = File(root,"export-journal")
        demand(directory.canonicalFile == File(root.canonicalFile,"export-journal"))
        return SyntheticExportCatalog.metadata(directory)
    }
    private fun demand(ok: Boolean, code: String="ISOLATION_REQUIRED") = SyntheticExportPolicy.require(ok,code)
    private fun current() = session ?: throw BackupZipProof.Failure("INVALID_SESSION")
    private fun rejectPhysicalInputs(call: PluginCall) {
        demand(listOf("database","databaseName","sql","path","uri","sourceUri","tree","treeId","treeToken","journal","journalId","journalTargetId","base64").none { call.data.has(it) },"INVALID_REFERENCE")
    }
    private fun guard() {
        val s = current()
        demand(SystemClock.elapsedRealtime() < s.expires,"SESSION_EXPIRED")
        demand(SyntheticTargetLeases.holders[s.target] == s.token,"INVALID_SESSION")
    }
    override fun gate(call: PluginCall) {
        rejectPhysicalInputs(call)
        val s = current()
        // Expiry revokes reads/writes/confirmation, but the exact owner can still
        // cancel/abandon its own output and release the lease. Never grant new I/O.
        val cleanup = call.methodName in setOf("cancel", "abandon", "finishHybridOperation")
        SyntheticExportPolicy.session(s.target,s.token,s.expires,call.getString("targetId").orEmpty(),call.getString("sessionToken").orEmpty(),SystemClock.elapsedRealtime(),cleanup)
        demand(SyntheticTargetLeases.holders[s.target] == s.token,"INVALID_SESSION")
        call.getString("operationId")?.let { demand(s.operationId == null || s.operationId == it,"CONFLICT") }
    }
    override val defaultTiming get() = false
    override fun check(id: String) {super.check(id);guard();demand(current().operationId == id,"INVALID_SESSION")}
    override fun failureMayCheckpoint(call: PluginCall,id: String): Boolean {
        val s = session ?: return false
        return s.target == call.getString("targetId") && s.token == call.getString("sessionToken") && s.operationId == id
    }
    private fun reply(call: PluginCall, action: () -> JSONObject) {
        io.execute {try {call.resolve(JSObject().put("status","success").put("value",action()))}
        catch(e: Exception) {val code=when(e){is BackupZipProof.Failure -> e.code;is StorageFailure -> e.code;is SecurityException -> "PERMISSION_REQUIRED";else -> "IO_FAILED"}
            call.resolve(JSObject().put("status","error").put("code",code))}}
    }
    @PluginMethod fun catalogChoices(call: PluginCall) = reply(call) {
        rejectPhysicalInputs(call)
        SyntheticExportCatalog.assertEnvironment(context)
        // Identity metadata only, for an explicit chooser. No database or media from unselected targets is opened.
        val parent=File(context.filesDir,IsolatedRestoreEnvironment.parent(context))
        demand(parent.canonicalFile==File(context.filesDir.canonicalFile,parent.name))
        val ids=parent.listFiles().orEmpty().filter { file -> file.isDirectory && file.canonicalFile==File(parent.canonicalFile,file.name)
            && !LibraryLifecycle.retired(context,file.name) && runCatching {SyntheticExportPolicy.target(file.name)}.isSuccess }.mapNotNull { file ->
            SyntheticExportCatalog.metadata(file).read(SyntheticExportCatalog.sha("owner".toByteArray()))?.let { raw ->
                val owner=JSONObject(String(raw))
                file.name.takeIf {owner.optString("targetId")==it && owner.optString("state")=="PREPARED"
                    && owner.optString("databaseName")==IsolatedRestoreEnvironment.database(context,it)}
            }
        }.sorted()
        JSONObject().put("targets",JSONArray(ids))
    }
    @PluginMethod fun openSource(call: PluginCall) = reply(call) {
        rejectPhysicalInputs(call)
        demand(session == null,"CONFLICT")
        // No attempt to prepare/create a target: opening a nonexistent identity fails closed.
        val target = SyntheticExportPolicy.target(call.getString("targetId").orEmpty())
        val token = UUID.randomUUID().toString()
        synchronized(LibraryActivationPolicy.monitor){
            demand(!BackupV2ExportPlugin.libraryBusy()&&SyntheticTargetLeases.holders.isEmpty(),"CONFLICT")
            demand(SyntheticTargetLeases.holders.putIfAbsent(target,token) == null,"CONFLICT")
        }
        try {
            val catalog = SyntheticExportCatalog(context,target,storage)
            val s = Session(target,token,SystemClock.elapsedRealtime()+(if(IsolatedRestoreEnvironment.ordinary(context))20 else 5)*60*1000,catalog)
            session = s
            val pending = receipts.keys().map { key ->
                val r = JSONObject(String(receipts.read(key) ?: throw BackupZipProof.Failure("RECOVERY_REQUIRED")))
                SyntheticExportPolicy.journalOwner(target,r.optString("sourceTargetId"),r.optString("operationId"),r.optString("sourceRevision"))
                demand(key == SyntheticExportCatalog.sha(r.getString("operationId").toByteArray()),"RECOVERY_REQUIRED")
                r
            }
            // Recovery owns terminal decisions; failed/cancelled outputs with evidence stay blocked.
            demand(recovery.exportAllowed(pending),"RECOVERY_REQUIRED")
            JSONObject().put("sessionToken",token).put("targetId",target).put("revision",catalog.revision)
                .put("books",catalog.bookCount).put("attachments",catalog.attachmentCount).put("expiresInMs",5*60*1000)
                .put("categories",JSONObject().put("ebooks",catalog.categoryCount("ebook")).put("audiobooks",catalog.categoryCount("audiobook")))
                .put("journals",JSONObject().put("restore",catalog.restoreState).put("media","COMPLETED").put("exports",JSONArray(pending.map { it.getString("stage") })))
        } catch(e: Exception) {session=null;SyntheticTargetLeases.holders.remove(target,token);throw e}
    }
    @PluginMethod override fun reviewExportOperations(call: PluginCall) = reply(call) {
        rejectPhysicalInputs(call)
        recovery.run(SyntheticExportPolicy.target(call.getString("targetId").orEmpty()))
    }
    @PluginMethod override fun recoverExportOperation(call: PluginCall) = reply(call) {
        rejectPhysicalInputs(call)
        recovery.run(SyntheticExportPolicy.target(call.getString("targetId").orEmpty()),call.getString("action").orEmpty(),
            call.getString("operationId"),call.getString("expectedJournalSha256"),call.getBoolean("confirmed",false) == true)
    }
    @PluginMethod fun coverMetadata(call: PluginCall) = reply(call) {gate(call);current().catalog.revalidate()
        JSONObject().put("cover",current().catalog.cover(call.getString("bookUuid").orEmpty()) ?: JSONObject.NULL)}
    @PluginMethod fun revalidateSource(call: PluginCall) = reply(call) {gate(call);current().catalog.revalidate();JSONObject().put("current",true)}
    @PluginMethod fun inspectSource(call: PluginCall) = reply(call) {gate(call);current().catalog.revalidate()
        JSONObject().put("observations",current().catalog.observations(::guard))}
    @PluginMethod fun closeSource(call: PluginCall) = reply(call) {
        val s=current()
        demand(s.target==call.getString("targetId") && s.token==call.getString("sessionToken"),"INVALID_SESSION")
        demand(s.operationId==null || activeOperation()!=s.operationId,"CONFLICT")
        SyntheticTargetLeases.holders.remove(s.target,s.token);session=null;JSONObject()
    }
    override fun drained() {session?.let { SyntheticTargetLeases.holders.remove(it.target,it.token) };session=null}
    override fun beforeSelect(id: String) {guard();val s=current();demand(s.operationId==null,"CONFLICT");s.catalog.revalidate();s.operationId=id}
    override fun beforeHybridSelect(id:String){beforeSelect(id);current().expires=SystemClock.elapsedRealtime()+24L*60*60*1000}
    override fun destinationTitle(id: String) = if(IsolatedRestoreEnvironment.ordinary(context)) "MinhaEstante_Backup_v2_${id}.zip" else "MinhaEstante_44A1_${id}.zip"
    override fun validateDestination(id: String,uri: Uri) {
        check(id);current().catalog.revalidate()
        if(IsolatedRestoreEnvironment.ordinary(context))current().expires=SystemClock.elapsedRealtime()+10*60*1000
        demand(uri.scheme=="content" && DocumentsContract.isDocumentUri(context,uri),"INVALID_REFERENCE")
        context.contentResolver.query(uri,arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME),null,null,null)?.use { c ->
            demand(c.moveToFirst() && c.getString(0)==destinationTitle(id),"CONFLICT")
        } ?: throw BackupZipProof.Failure("MEDIA_UNAVAILABLE")
        // A source document or an existing nonempty ZIP cannot be silently truncated.
        context.contentResolver.openInputStream(uri)?.use { demand(it.read()==-1,"CONFLICT") }
            ?: throw BackupZipProof.Failure("MEDIA_UNAVAILABLE")
    }
    override fun augmentCheckpoint(id: String,value: JSONObject) {
        val s=current()
        if (!value.has("createdAt")) value.put("createdAt",System.currentTimeMillis())
        if (!value.has("exportContextId")) value.put("exportContextId",exportContextId)
        value.put("sourceTargetId",s.target).put("sourceRevision",s.catalog.revision).put("entries",s.entries)
    }
    override fun verifiedReceipt(id: String,value: JSONObject) {
        val r = receipt(id)
        r.put("verificationReceipt",value)
        receipts.write(SyntheticExportCatalog.sha(id.toByteArray()),r.toString().toByteArray())
    }
    override fun openManaged(source: JSONObject): InputStream = current().catalog.media(source)
    override fun openPayload(id: String,source: JSONObject): InputStream {
        check(id)
        return if(source.has("coverBookUuid")) current().catalog.coverStream(source) else super.openPayload(id,source)
    }
    override fun validateExport(id: String,manifest: JSONObject,sources: JSONArray) {
        check(id);val c=current().catalog;c.revalidate()
        SyntheticExportPolicy.writable(receipt(id).getString("stage"))
        demand(sources.length()+1<=BackupCapacity.ENTRIES,"LIMIT_EXCEEDED")
        val nativeBooks = c.bookUuids()
        val books = JSONArray(metadataFile(id,"books.json").readText())
        demand(books.length()==nativeBooks.size && (0 until books.length()).map { books.getJSONObject(it).getString("uuid") }.toSet()==nativeBooks,"OWNERSHIP_MISMATCH")
        for (i in 0 until sources.length()) {
            val source=sources.getJSONObject(i);val path=source.getString("archivePath")
            when {
                source.has("storageReference") -> {
                    val m=manifest.getJSONArray("media")
                    demand((0 until m.length()).count { val row=m.getJSONObject(it)
                        row.optString("state")=="included" && row.optString("id")==source.getString("attachmentId")
                            && row.optString("bookUuid")==source.getString("bookUuid") && row.optString("archivePath")==path }==1,"OWNERSHIP_MISMATCH")
                    val category=if(source.getString("type")=="ebook") "ebooks" else "audiobooks"
                    val expected=if(manifest.optInt("formatVersion") in 3..4) "arquivos/${if(category=="ebooks")"ebooks" else "audiolivros"}/${source.getString("sha256")}.${source.getString("format")}" else "media/$category/${source.getString("attachmentId")}.${source.getString("format")}"
                    demand(path==expected,"OWNERSHIP_MISMATCH")
                    c.media(source).use { }
                }
                source.has("coverBookUuid") -> c.coverStream(source).use { }
                else -> demand(path in setOf("books.json","reading.json"),"OWNERSHIP_MISMATCH")
            }
        }
        current().entries=JSONArray(sources.toString())
    }
    override fun beforeConfirm(id: String) {check(id);current().catalog.revalidate()}
    // DEV-only helpers which scan an older proof tree must never be inherited as synthetic capabilities.
    @PluginMethod override fun diagnoseChromeExternal(call: PluginCall) {call.resolve(JSObject().put("status","error").put("code","CAPABILITY_UNAVAILABLE"))}
    @PluginMethod override fun selectChromeExternalDiagnostic(call: PluginCall) {call.resolve(JSObject().put("status","error").put("code","CAPABILITY_UNAVAILABLE"))}
}
