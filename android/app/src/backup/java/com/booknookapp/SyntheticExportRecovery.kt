package com.booknookapp

import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.OutputStream
import java.util.UUID
import java.util.zip.ZipFile

/** Same decisions/audit/readback engine for owned isolated catalogs and the fixed DEV active journal. */
internal data class ActiveExportRecoveryAccess(val acquire: (String)->Boolean, val release: (String)->Unit, val busy: ()->Boolean)

internal class SyntheticExportRecovery(private val context: Context, private val storage: () -> DigitalLibraryStoragePlugin,
    private val contextId: String, private val active: () -> Boolean, private val primary: ActiveExportRecoveryAccess? = null) {
    companion object {
        fun validAudit(r: JSONObject): Boolean {
            val audit=r.optJSONArray("recoveryAudit") ?: return false
            if(audit.length()!=1)return false
            return runCatching {
                val e=audit.getJSONObject(0);val prior=e.getJSONObject("previousJournal")
                e.optString("sourceTargetId")==r.optString("sourceTargetId") && e.optString("operationId")==r.optString("operationId")
                    && e.optString("operationId")==prior.optString("operationId")
                    && e.optString("to")==r.optString("stage") && e.optString("from")==prior.optString("stage")
                    && e.optString("previousJournalSha256")==SyntheticExportCatalog.sha(SyntheticExportCatalog.canonical(prior).toByteArray())
                    && when(e.optString("action")) {
                        "retire" -> r.optString("stage")=="closed-unconfirmed" && e.optBoolean("externalOutputUnconfirmed")
                            && e.optString("quiescence")=="exclusive-native-lease" && prior.optString("stage") in setOf("failed","cancelled")
                            && prior.optString("destination").isNotBlank() && !prior.has("verificationReceipt")
                        "close" -> r.optString("stage")=="abandoned"
                        "reconcile" -> r.optString("stage")=="completed"
                        else -> false
                    }
            }.getOrDefault(false)
        }
    }
    private val verified = mutableMapOf<String,String>()
    private val verificationErrors = mutableMapOf<String,String>()
    private fun demand(ok: Boolean, code: String = "RECOVERY_REQUIRED") = SyntheticExportPolicy.require(ok,code)
    private fun sha(r: JSONObject) = SyntheticExportCatalog.sha(SyntheticExportCatalog.canonical(r).toByteArray())
    private fun audited(r: JSONObject) = validAudit(r)
    private fun facts(r: JSONObject, current: Boolean, busy: Boolean) = BackupExportRecoveryPolicy.Facts(
        r.getString("stage"), !r.optString("destination").isBlank(), (r.optJSONArray("entries")?.length() ?: 0) != 0,
        r.has("verificationReceipt"), r.optString("exportContextId").let { it.isNotBlank() && it != contextId }, busy, current,
        BackupExportRecoveryPolicy.protected(r.optString("sourceTargetId")), audited(r), verified[r.getString("operationId")] == sha(r),
        IsolatedRestoreEnvironment.ordinary(context), primary == null)
    private fun decision(r:JSONObject,f:BackupExportRecoveryPolicy.Facts):BackupExportRecoveryPolicy.Decision {
        if(r.optInt("formatVersion") !in 3..4)return BackupExportRecoveryPolicy.decide(f)
        if(f.active)return BackupExportRecoveryPolicy.Decision("ACTIVE_OPERATION")
        if(f.protected)return BackupExportRecoveryPolicy.Decision("HISTORICAL_READ_ONLY")
        if(!BackupExportRecoveryPolicy.pending(f))return BackupExportRecoveryPolicy.Decision("RESOLVED")
        return BackupExportRecoveryPolicy.Decision(if(f.verifiedNow)"VERIFIED_NOW" else "NEEDS_REVIEW",
            listOf("inspect","verify","close")+(if(f.verifiedNow)listOf("reconcile") else emptyList()))
    }
    fun exportAllowed(rows: List<JSONObject>) = rows.none { if(it.optInt("formatVersion") in 3..4)it.optString("stage")!="completed"&&!HybridBackupCleanup.resolved(it)
        else BackupExportRecoveryPolicy.pending(facts(it,true,false)) }
    private fun records(files: AndroidMetadataFiles, target: String): List<JSONObject> = files.keys().map { key ->
        val r = JSONObject(String(files.read(key) ?: throw BackupZipProof.Failure("RECOVERY_REQUIRED")))
        demand(r.optInt("version") == 1 && r.has("stage") && r.optString("operationId").matches(Regex("backup-[a-f0-9-]{36}")))
        if(primary == null) {
            demand(r.optJSONArray("entries") != null)
            SyntheticExportPolicy.journalOwner(target,r.optString("sourceTargetId"),r.optString("operationId"),r.optString("sourceRevision"))
        } else demand(!r.has("sourceTargetId") || r.optString("sourceTargetId")==target,"OWNERSHIP_MISMATCH")
        demand(key == SyntheticExportCatalog.sha(r.getString("operationId").toByteArray()))
        r
    }
    fun run(target: String, action: String = "review", operationId: String? = null, expected: String? = null, confirmed: Boolean = false): JSONObject {
        val directory = if(primary == null) File(SyntheticExportCatalog.identity(context,target).root,"export-journal") else {
            IsolatedRestoreEnvironment.assert(context)
            demand(target=="active-dev" && IsolatedRestoreEnvironment.ordinary(context),"ISOLATION_REQUIRED")
            File(context.filesDir,"backup-v2-export-journal").also {demand(it.canonicalFile==File(context.filesDir.canonicalFile,it.name))}
        }
        // Existing metadata only; inspection does not create an export journal directory.
        val files = if (directory.exists()) SyntheticExportCatalog.metadata(directory) else null
        val token = UUID.randomUUID().toString()
        // Inspection does not reserve a writer lease or compete with the library's
        // startup audit. Its result is advisory; every decision reacquires and rereads.
        val acquired = action != "review" && (primary?.acquire?.invoke(token) ?: (SyntheticTargetLeases.holders.putIfAbsent(target,token) == null))
        try {
            val busy = (if(action == "review") (primary?.busy?.invoke() ?: SyntheticTargetLeases.holders.containsKey(target)) else !acquired) || active()
            val rows = files?.let { records(it,target) } ?: emptyList()
            val catalog = if (!busy && primary == null) runCatching { SyntheticExportCatalog(context,target,storage()) }.getOrNull() else null
            fun current(r: JSONObject) = primary != null || catalog != null && catalog.revision == r.optString("sourceRevision")
            if (action != "review") {
                demand(action in setOf("inspect","verify","close","reconcile","retire"),"INVALID_REFERENCE")
                demand(!busy,"CONFLICT")
                demand(!BackupExportRecoveryPolicy.protected(target),"HISTORICAL_READ_ONLY")
                val r = rows.singleOrNull { it.getString("operationId") == operationId } ?: throw BackupZipProof.Failure("RECOVERY_REQUIRED")
                demand(current(r)||r.optInt("formatVersion") in 3..4&&action=="close","SOURCE_REVIEW_REQUIRED")
                val digest = sha(r)
                val event = r.optJSONArray("recoveryAudit")?.optJSONObject(0)
                // Repeated delivery of the SAME confirmed decision is a read, including after reopening.
                val repeated = audited(r) && event?.optString("action") == action
                    && expected in setOf(digest,event.optString("previousJournalSha256"))
                if (!repeated) {
                    demand(expected == digest,"CONFLICT")
                    val decision = decision(r,facts(r,true,false))
                    demand(action in decision.actions)
                    when (action) {
                        "inspect" -> observe(r)
                        "verify" -> {
                            try {verify(r,catalog); verified[operationId!!] = digest; verificationErrors.remove(operationId)}
                            catch(e: Exception) {
                                verified.remove(operationId)
                                verificationErrors[operationId!!] = when(e) {is BackupZipProof.Failure -> e.code; is SecurityException -> "PERMISSION_REQUIRED";else -> "NEEDS_REVIEW"}
                            }
                        }
                        "close", "reconcile", "retire" -> {
                            demand(confirmed,"CONFIRMATION_REQUIRED")
                            if (action == "reconcile") {
                                try {verify(r,catalog)} catch(e: Exception) {
                                    verified.remove(operationId); verificationErrors[operationId!!] = "NEEDS_REVIEW"; throw e
                                }
                            }
                            catalog?.revalidate()
                            demand(files != null && sha(records(files,target).single { it.getString("operationId") == operationId }) == digest,"CONFLICT")
                            val prior = JSONObject(r.toString())
                            demand(!active(),"CONFLICT")
                            val next = when(action) {"close" -> "abandoned"; "retire" -> "closed-unconfirmed"; else -> "completed"}
                            val audit = JSONObject().put("action",action).put("from",r.getString("stage")).put("to",next)
                                .put("at",System.currentTimeMillis()).put("sourceTargetId",target).put("operationId",operationId)
                                .put("previousJournalSha256",digest).put("previousJournal",prior)
                                .put("unknownExternalDocumentMayExist",action == "close")
                                .put("externalOutputUnconfirmed",action == "retire").put("quiescence","exclusive-native-lease")
                            r.put("stage",next).put("sourceTargetId",target).put("recoveryAudit",JSONArray().put(audit))
                            files!!.write(SyntheticExportCatalog.sha(operationId!!.toByteArray()),r.toString().toByteArray())
                            verified.remove(operationId); verificationErrors.remove(operationId)
                        }
                    }
                }
            }
            val result = files?.let { records(it,target) } ?: emptyList()
            val operations = result.filter { BackupExportRecoveryPolicy.pending(facts(it,true,false)) || it.has("recoveryAudit") }.map { r ->
                val f = facts(r,current(r),busy)
                val d = decision(r,f)
                val error = verificationErrors[r.getString("operationId")]
                JSONObject().put("operationId",r.getString("operationId")).put("stage",r.getString("stage"))
                    .put("createdAt",r.optLong("createdAt",0)).put("destination",if(f.destination) "selected" else "unknown")
                    .put("integrity",if(f.verifiedNow) "verified" else if(f.receipt) "recorded" else "unknown")
                    .put("externalState",observations[r.getString("operationId")] ?: "unchecked").put("hasReceipt",f.receipt)
                    .put("active",busy).put("lease",if(busy) "busy" else "free").put("reason",error ?: d.reason)
                    .put("actions",JSONArray(if(error != null) d.actions.filter { it in (if(r.optInt("formatVersion") in 3..4)setOf("verify","inspect","close") else setOf("verify","inspect","retire")) } else d.actions))
                    .put("journalSha256",sha(r)).put("auditCount",r.optJSONArray("recoveryAudit")?.length() ?: 0)
                    .put("decidedAt",r.optJSONArray("recoveryAudit")?.optJSONObject(0)?.optLong("at",0) ?: 0)
            }
            return JSONObject().put("targetId",target).put("operations",JSONArray(operations))
                .put("newExportAllowed",!busy && (primary != null || catalog != null) && result.none { BackupExportRecoveryPolicy.pending(facts(it,true,false)) })
                .put("reason",if(busy) "ACTIVE_OPERATION" else if(primary == null && catalog == null) "SOURCE_REVIEW_REQUIRED" else if(result.any { BackupExportRecoveryPolicy.pending(facts(it,true,false)) }) "RECOVERY_REQUIRED" else "READY")
        } finally {if(acquired) {if(primary != null)primary.release(token) else SyntheticTargetLeases.holders.remove(target,token)}}
    }
    private val observations = mutableMapOf<String,String>()
    private fun observe(r: JSONObject) {
        val id=r.getString("operationId")
        if(r.optInt("formatVersion") in 3..4){
            try {HybridBackupFolder(context,Uri.parse(r.getString("destination"))).children(Uri.parse(r.getString("destination")));observations[id]="present-unconfirmed";verificationErrors.remove(id)}
            catch(_:Exception){observations[id]="inaccessible";verificationErrors[id]="NEEDS_REVIEW"};return
        }
        try {
            val uri=Uri.parse(r.getString("destination"))
            demand(uri.scheme=="content" && DocumentsContract.isDocumentUri(context,uri),"INVALID_REFERENCE")
            demand(context.contentResolver.persistedUriPermissions.any {it.uri==uri && it.isReadPermission},"PERMISSION_REQUIRED")
            val state=context.contentResolver.openInputStream(uri)?.use {if(it.read()==-1)"present-empty-unconfirmed" else "present-unconfirmed"}
                ?: throw BackupZipProof.Failure("MEDIA_UNAVAILABLE")
            observations[id]=state;verificationErrors.remove(id)
        } catch(e: Exception) {
            observations[id]="inaccessible"
            verificationErrors[id]=when(e) {is SecurityException -> "PERMISSION_REQUIRED";is BackupZipProof.Failure -> e.code;is java.io.FileNotFoundException -> "MEDIA_UNAVAILABLE";else -> "NEEDS_REVIEW"}
        }
    }
    private fun verify(r: JSONObject, catalog: SyntheticExportCatalog?) {
        if(r.optInt("formatVersion") in 3..4){
            val report=r.optJSONObject("verificationReceipt")?:r.optJSONObject("hybridPendingReport")?:throw StorageFailure("RECOVERY_REQUIRED")
            HybridBackupWriter.verify(HybridBackupFolder(context,Uri.parse(r.getString("destination"))),report.getJSONObject("completion"))
            observations[r.getString("operationId")]="receipt-verified";return
        }
        catalog?.observations {} // Rehash owned media and covers, in addition to the catalog/binding revision.
        val v = r.getJSONObject("verificationReceipt")
        val size = v.getLong("outputBytes"); val hash = v.getString("zipSha256")
        demand(size in 1..BackupCapacity.ZIP && hash.matches(Regex("[a-f0-9]{64}")),"INTEGRITY_MISMATCH")
        val uri = Uri.parse(r.getString("destination"))
        demand(uri.scheme == "content" && DocumentsContract.isDocumentUri(context,uri),"INVALID_REFERENCE")
        demand(context.contentResolver.persistedUriPermissions.any { it.uri == uri && it.isReadPermission },"PERMISSION_REQUIRED")
        val dir = File(context.cacheDir,"synthetic-export-recovery").also {it.mkdirs()}
        demand(dir.canonicalFile == File(context.cacheDir.canonicalFile,dir.name))
        val copy = File(dir,"${r.getString("operationId")}-${hash}.zip")
        demand(copy.canonicalFile == File(dir.canonicalFile,copy.name))
        BackupCapacity.privateSpace(context, if(copy.exists()) 0 else size)
        val fresh = copy.createNewFile()
        val observed = context.contentResolver.openInputStream(uri)?.use { input ->
            val sink = if(fresh) copy.outputStream() else object: OutputStream() {override fun write(b:Int) {};override fun write(b:ByteArray,off:Int,len:Int) {}}
            sink.use { BackupExportReadback.copy(input,it,size,stop={BackupCapacity.privateSpace(context);false}) }
        } ?: throw BackupZipProof.Failure("MEDIA_UNAVAILABLE")
        demand(observed.sha256 == hash,"INTEGRITY_MISMATCH")
        val local = copy.inputStream().use { input -> BackupExportReadback.copy(input,object: OutputStream() {override fun write(b:Int) {};override fun write(b:ByteArray,off:Int,len:Int) {}},size) }
        demand(local.sha256 == hash,"INTEGRITY_MISMATCH")
        val entries = BackupZipProof.inspect(copy)
        demand(SyntheticExportCatalog.canonical(JSONArray(BackupZipProof.json(entries))) == SyntheticExportCatalog.canonical(v.getJSONArray("entries")),"INTEGRITY_MISMATCH")
        ZipFile(copy).use { zip ->
            val entry = zip.getEntry("manifest.json") ?: throw BackupZipProof.Failure("INVALID_MANIFEST")
            demand(entry.size in 1..1024*1024,"INVALID_MANIFEST")
            val manifestText = zip.getInputStream(entry).bufferedReader().use {it.readText()}
            demand(manifestText == v.getString("manifest"),"INTEGRITY_MISMATCH")
            val m = JSONObject(manifestText)
            demand(m.getInt("backupVersion") == 2 && m.getString("format") == "minhaestante-backup" && m.getString("backupId") == r.getString("operationId"),"INVALID_MANIFEST")
        }
        catalog?.revalidate()
        observations[r.getString("operationId")]="receipt-verified"
    }
}
