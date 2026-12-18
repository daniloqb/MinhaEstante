package com.booknookapp

import android.database.sqlite.SQLiteDatabase
import android.graphics.BitmapFactory
import com.getcapacitor.*
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

/** Owned app catalogs. Logical IDs in; native identity, durable selection and lifecycle authority. */
@CapacitorPlugin(name="LibraryActivation")
class LibraryActivationPlugin : Plugin() {
    private val io = Executors.newSingleThreadExecutor()
    private val storage get() = bridge.getPlugin("DigitalLibraryStorage").instance as DigitalLibraryStoragePlugin
    override fun load() {
        super.load();storage.isEmptyCatalog={LibraryLifecycle.emptyOrigin(context,it)};storage.librarySwitchBlocked={LibraryActivationPolicy.switching}
        storage.resolveCatalogStorage={ call ->
            synchronized(LibraryActivationPolicy.monitor) {
                demand(!LibraryActivationPolicy.switching,"OPERATION_CONFLICT")
                val active=selection().getString("active")
                val supplied=call.getString("catalogId")
                if(active!="original" || supplied!=null)gate()
                if(active=="original") { demand(supplied==null,"INVALID_REFERENCE");null }
                else {
                    demand(supplied==active,"OPERATION_CONFLICT")
                    val owner=CurrentLibraryCatalog(context,active,storage)
                    demand(!SyntheticTargetLeases.holders.containsKey(active),"OPERATION_CONFLICT")
                    call.data.optJSONObject("targetBook")?.let { owner.book(it.getLong("id"),it.getString("uuid")) }
                    CatalogStorageContext(active,owner.tree,owner.engine(),owner::book,owner::validateLink,owner::validateCancellation)
                }
            }
        }
    }
    private fun demand(ok: Boolean, code: String="ISOLATION_REQUIRED") { if (!ok) throw StorageFailure(code) }
    private fun gate() { IsolatedRestoreEnvironment.assert(context); demand(IsolatedRestoreEnvironment.ordinary(context)) }
    private fun sha(bytes: ByteArray) = SyntheticExportCatalog.sha(bytes)
    private fun key(name: String) = sha(name.toByteArray())
    private fun metadata(root: File) = SyntheticExportCatalog.metadata(root)
    private fun registry() = metadata(File(context.filesDir,"library-selection-dev-v1"))
    private fun selection(): JSONObject = registry().read(key("selection"))?.let { JSONObject(String(it)).also { s ->
        demand(s.optInt("version")==1 && s.getLong("generation")>=0,"RECOVERY_REQUIRED")
        id(s.getString("active")); s.optString("previous").takeIf { it.isNotEmpty() }?.let(::id)
    } } ?: JSONObject().put("version",1).put("active","original").put("generation",0)
    private fun id(value: String): String { demand(value=="original" || value.matches(Regex("[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}")),"INVALID_REFERENCE"); return value }
    private fun rows(directory: File): List<JSONObject> = if (!directory.exists()) emptyList() else metadata(directory).let { m ->
        m.keys().map { JSONObject(String(m.read(it) ?: throw StorageFailure("RECOVERY_REQUIRED"))) }
    }
    private fun journalDigest(root: File) = sha(SyntheticExportCatalog.canonical(JSONArray(rows(File(root,"journal")))).toByteArray())
    private fun seal(root: File) = metadata(root).read(key("activation-origin"))?.let { JSONObject(String(it)) }
    private fun legacy(root: File) = metadata(root).read(key("legacy-completed")) != null
    private fun coverPath(book: JSONObject): String? = if(book.isNull("capa_local_path")) null else book.optString("capa_local_path").takeIf { it.isNotEmpty() }
    private fun cover(path: String, target: String, allowed: Set<String>): String {
        demand(path in allowed || path.startsWith("covers/library-$target-cover_"),"OWNERSHIP_MISMATCH")
        val file=File(context.filesDir,path)
        demand(file.isFile && file.canonicalFile==File(context.filesDir.canonicalFile,path) && path.matches(Regex("covers/[a-zA-Z0-9_.-]+")),"MEDIA_UNAVAILABLE")
        val bounds=BitmapFactory.Options().also { it.inJustDecodeBounds=true };BitmapFactory.decodeFile(file.path,bounds)
        demand(bounds.outWidth>0 && bounds.outHeight>0 && bounds.outWidth.toLong()*bounds.outHeight<=4_000_000,"INTEGRITY_MISMATCH")
        val bitmap=BitmapFactory.decodeFile(file.path);demand(bitmap!=null,"INTEGRITY_MISMATCH");bitmap?.recycle()
        return file.inputStream().use { IncrementalCopy.digest(it).sha256 }
    }
    private fun schema(database: File, restored: Boolean=true) {
        SQLiteDatabase.openDatabase(database.path,null,SQLiteDatabase.OPEN_READONLY).use { db ->
            demand(LibraryActivationPolicy.schemaVersion(restored,db.version),"SCHEMA_INCOMPATIBLE")
            BackupRestoreDatabase.validateCompatible(context,db,restored)
            demand(db.rawQuery("PRAGMA quick_check",null).use { it.moveToFirst() && it.getString(0)=="ok" },"INTEGRITY_MISMATCH")
            demand(db.rawQuery("PRAGMA foreign_key_check",null).use { !it.moveToFirst() },"INTEGRITY_MISMATCH")
            val versions=mutableSetOf<Int>();db.rawQuery("SELECT version FROM schema_migrations",null).use { while(it.moveToNext()) versions.add(it.getInt(0)) }
            demand(LibraryActivationPolicy.schemaHistory(restored,versions),"SCHEMA_INCOMPATIBLE")
        }
    }
    private data class Catalog(val summary: JSONObject, val origin: JSONObject?, val root: File?)
    /** Once legitimately activated, edits are current domain, not a replay of the immutable restore receipt.
     * The origin seal retains its file allowlist and journal proof; each reopen rechecks ownership and SQL.
     */
    private fun inspect(target: String, allowUnsealedLegacy: Boolean=false, allowPending: Boolean=false): Catalog {
        if (target=="original") {
            val db=context.getDatabasePath("minha_estante_dbSQLite.db")
            demand(db.isFile && db.canonicalFile==File(File(context.applicationInfo.dataDir).canonicalFile,"databases/${db.name}"),"MEDIA_UNAVAILABLE")
            schema(db,false)
            val count=SQLiteDatabase.openDatabase(db.path,null,SQLiteDatabase.OPEN_READONLY).use { d -> d.rawQuery("SELECT count(*) FROM books",null).use { it.moveToFirst();it.getLong(0) } }
            return Catalog(JSONObject().put("id",target).put("kind","original").put("books",count).put("version",JSONObject.NULL)
                .put("integrity","verified").put("available",true).put("revision",sha("original:$count".toByteArray())),null,null)
        }
        val identity=SyntheticExportCatalog.identity(context,target); schema(identity.database)
        val data=SyntheticExportCatalog.nativeSnapshot(identity.database)
        val books=data.getValue("books");val attachments=data.getValue("book_attachments")
        val own=seal(identity.root)
        val restoreRows=rows(File(identity.root,"journal"));val commits=data.getValue("restore_commit_receipts")
        val version=if (own!=null) own.getInt("sourceVersion") else if(restoreRows.isNotEmpty()) RestoreReceiptPolicy.sourceVersion(restoreRows.single().optInt("sourceVersion",2)) else if (legacy(identity.root) || allowUnsealedLegacy) 1 else 2
        val emptyOrigin=own?.optString("restoreLifecycle")=="empty"
        val journaled=!emptyOrigin && (version>=2 || own?.optString("restoreLifecycle")=="journaled" || restoreRows.isNotEmpty())
        var origin=own
        if(journaled) {
            val restored=SyntheticExportCatalog.reconciledRestore(restoreRows,commits)
            demand(RestoreReceiptPolicy.sourceVersion(restored.optInt("sourceVersion",2))==version,"RECOVERY_REQUIRED")
        } else demand(restoreRows.isEmpty() && commits.isEmpty(),"RECOVERY_REQUIRED")
        if (origin==null) {
            if (journaled) {
                val catalog=SyntheticExportCatalog(context,target,storage)
                val observations=catalog.observations { }
                demand((0 until observations.length()).all { val o=observations.getJSONObject(it); !o.has("decoded") || o.getBoolean("decoded") },"INTEGRITY_MISMATCH")
            } else {
                demand(books.isNotEmpty() && attachments.isEmpty() && data.getValue("restore_commit_receipts").isEmpty()
                    && rows(File(identity.root,"journal")).isEmpty(),"RECOVERY_REQUIRED")
                demand(books.all { b -> b.isNull("capa_local_path") || b.optString("capa_local_path").isEmpty()
                    || b.getString("capa_local_path").startsWith("covers/dev-legacy-$target-") },"OWNERSHIP_MISMATCH")
            }
            origin=JSONObject().put("version",1).put("targetId",target).put("sourceVersion",version)
                .put("restoreLifecycle",if(journaled) "journaled" else "historical")
                .put("journalDigest",journalDigest(identity.root)).put("restoredAt",identity.database.lastModified())
                .put("covers",JSONArray(books.mapNotNull(::coverPath)))
                .put("attachments",JSONArray(attachments))
            val paths=origin.getJSONArray("covers").let { a -> (0 until a.length()).map { a.getString(it) }.toSet() }
            origin.put("coverHashes",JSONObject(paths.associateWith { cover(it,target,paths) }))
        }
        demand(origin.getString("targetId")==target && origin.getString("journalDigest")==journalDigest(identity.root),"RECOVERY_REQUIRED")
        val allowedCovers=origin.getJSONArray("covers").let { a -> (0 until a.length()).map { a.getString(it) }.toSet() }
        val allowedMedia=origin.getJSONArray("attachments").let { a -> (0 until a.length()).map { a.getJSONObject(it) }.associateBy { it.getString("id") } }
        val tree=storage.catalogTree(target)
        val uuids=books.map { it.optString("uuid") }
        demand(uuids.all { it.isNotEmpty() } && uuids.toSet().size==uuids.size,"INTEGRITY_MISMATCH")
        val currentCoverHashes=JSONObject()
        for (b in books) coverPath(b)?.let { path ->
            val hash=cover(path,target,allowedCovers);currentCoverHashes.put(path,hash)
            if(path in allowedCovers) demand(origin.getJSONObject("coverHashes").getString(path)==hash,"INTEGRITY_MISMATCH")
        }
        for (a in attachments) {
            if(own!=null) {
                val current=CurrentLibraryCatalog(context,target,storage)
                current.binding(a,books,allowPending)
                val actual=current.engine().verify(a.getString("storage_reference"))
                demand(actual.size==a.getLong("size_bytes") && actual.sha256==a.getString("checksum"),"INTEGRITY_MISMATCH")
            } else {
                val original=allowedMedia[a.getString("id")] ?: throw StorageFailure("OWNERSHIP_MISMATCH")
                demand(SyntheticExportCatalog.canonical(a)==SyntheticExportCatalog.canonical(original),"OWNERSHIP_MISMATCH")
                val record=storage.restoreImportJournal().all().singleOrNull { it.token==a.getString("storage_reference") } ?: throw StorageFailure("MEDIA_UNAVAILABLE")
                demand(record.spec.tree==tree && record.stage=="COMPLETED" && record.link.isNotEmpty(),"OWNERSHIP_MISMATCH")
                val link=JSONObject(record.link)
                demand(link.getLong("bookId")==a.getLong("book_id") && link.getString("attachmentId")==a.getString("id"),"OWNERSHIP_MISMATCH")
                val actual=storage.restoreStorage().verify(record.token,"activation-${java.util.UUID.randomUUID()}")
                demand(actual.size==a.getLong("size_bytes") && actual.sha256==a.getString("checksum"),"INTEGRITY_MISMATCH")
            }
        }
        val revision=sha(SyntheticExportCatalog.canonical(JSONObject().put("domain",JSONObject(data.mapValues { JSONArray(it.value) }))
            .put("origin",origin).put("currentCovers",currentCoverHashes).put("binding",storage.restoreExportBinding(target))).toByteArray())
        return Catalog(JSONObject().put("id",target).put("kind",if(emptyOrigin) "empty" else "restored").put("books",books.size).put("version",version)
            .put("restoredAt",origin.getLong("restoredAt")).put("integrity",if(journaled || emptyOrigin) "verified" else "legacy-checked")
            .put("available",true).put("activatedBefore",own!=null).put("recovery","reconciled").put("storageId",target).put("revision",revision),origin,identity.root)
    }
    private fun idle() {
        LibraryActivationPolicy.idle(BackupV2ExportPlugin.libraryBusy(),SyntheticTargetLeases.holders.isNotEmpty(),
            storage.libraryStorageBusy())
    }
    private fun exportsResolved(target: String) {
        if(target!="original") {
            val root=SyntheticExportCatalog.identity(context,target).root
            if(seal(root)!=null) demand(CurrentLibraryCatalog(context,target,storage).imports().all().none { it.stage=="LINKING" },"RECOVERY_REQUIRED")
        }
        val directory=if(target=="original") File(context.filesDir,"backup-v2-export-journal")
            else File(SyntheticExportCatalog.identity(context,target).root,"export-journal")
        val pending=rows(directory).any { r -> if(r.optInt("formatVersion") in 3..4)r.optString("stage")!="completed"&&!HybridBackupCleanup.resolved(r) else when(r.optString("stage")) {
            "completed" -> false
            "closed-unconfirmed","abandoned" -> !SyntheticExportRecovery.validAudit(r)
            "cancelled","failed" -> !HybridBackupCleanup.resolved(r) && (r.optString("destination").isNotBlank() || r.has("verificationReceipt"))
            else -> true
        } }
        demand(!pending,"RECOVERY_REQUIRED")
    }
    private fun reply(call: PluginCall, work: () -> JSONObject) { io.execute { try { gate();call.resolve(JSObject().put("status","success").put("value",work())) }
        catch(e: Exception) { val code=when(e) { is StorageFailure -> e.code; is BackupZipProof.Failure -> e.code; is SecurityException -> "PERMISSION_REQUIRED"; else -> "IO_FAILED" }
            call.resolve(JSObject().put("status","error").put("code",code)) } } }
    @PluginMethod fun bootstrap(call: PluginCall) = reply(call) {
        synchronized(LibraryActivationPolicy.monitor) {
            recoverDeletions();recoverEmptyCreation()
            val s=selection();val target=s.getString("active")
            val catalog=if(target=="original") Catalog(JSONObject().put("id",target).put("kind","original"),null,null) else inspect(target,allowPending=true)
            LibraryActivationPolicy.switching=false
            JSONObject().put("selection",s).put("catalog",catalog.summary)
        }
    }
    @PluginMethod fun list(call: PluginCall) = reply(call) {
        val s=selection();val parent=File(context.filesDir,IsolatedRestoreEnvironment.parent(context))
        demand(parent.canonicalFile==File(context.filesDir.canonicalFile,parent.name))
        val ids=listOf("original")+parent.listFiles().orEmpty().filter { it.isDirectory && it.name.matches(Regex("[a-f0-9-]{36}")) }
            .filter{!LibraryLifecycle.retired(context,it.name)}
            .filter{entry->metadata(entry).read(key("owner"))?.let{JSONObject(String(it)).has("cancelledAttempt")}!=true}.map { it.name }.sorted()
        // Listing is deliberately lightweight. Full file hashes are checked only on explicit preview/startup/activation.
        val summaries=ids.map { target -> runCatching {
            if(target=="original") inspect(target).summary else {
                val own=SyntheticExportCatalog.identity(context,target);val origin=seal(own.root)
                val restore=rows(File(own.root,"journal"))
                val version=origin?.optInt("sourceVersion") ?: if(legacy(own.root))1 else if(restore.size==1) RestoreReceiptPolicy.sourceVersion(restore.single().optInt("sourceVersion",2)) else 2
                val count=SQLiteDatabase.openDatabase(own.database.path,null,SQLiteDatabase.OPEN_READONLY).use { d -> d.rawQuery("SELECT count(*) FROM books",null).use { it.moveToFirst();it.getLong(0) } }
                JSONObject().put("id",target).put("kind",if(origin?.optString("restoreLifecycle")=="empty")"empty" else "restored").put("books",count).put("version",version)
                    .put("restoredAt",origin?.optLong("restoredAt") ?: own.database.lastModified()).put("available",true).put("integrity","unchecked")
            }
        }.getOrElse { JSONObject().put("id",target).put("kind",if(target=="original")"original" else "restored").put("available",false).put("integrity","unavailable") } }
        JSONObject().put("selection",s).put("catalogs",JSONArray(summaries))
    }
    @PluginMethod fun preview(call: PluginCall) = reply(call) {
        CatalogPlaybackLifecycle.beforeSwitch()
        synchronized(LibraryActivationPolicy.monitor) { idle();inspect(id(call.getString("id").orEmpty())).summary }
    }
    @PluginMethod fun registerLegacy(call: PluginCall) = reply(call) {
        synchronized(LibraryActivationPolicy.monitor) {
            val target=id(call.getString("id").orEmpty());demand(target!="original")
            val checked=inspect(target,true);demand(checked.summary.getInt("version")==1,"RECOVERY_REQUIRED")
            metadata(checked.root!!).write(key("legacy-completed"),JSONObject().put("version",1).put("targetId",target).toString().toByteArray())
            JSONObject()
        }
    }
    @PluginMethod fun activate(call: PluginCall) = reply(call) {
        CatalogPlaybackLifecycle.beforeSwitch()
        synchronized(LibraryActivationPolicy.monitor) { synchronized(storage.catalogActivityMonitor) {
            val s=selection();val target=id(call.getString("id").orEmpty())
            LibraryActivationPolicy.selection(s.getString("active"),call.getString("expectedActive").orEmpty(),s.getLong("generation"),call.data.optLong("expectedGeneration",-1),call.getBoolean("confirmed",false)==true)
            idle();exportsResolved(s.getString("active"));exportsResolved(target)
            val checked=inspect(target);demand(checked.summary.getString("revision")==call.getString("revision"),"STALE_SELECTION")
            if(target!=s.getString("active")) {
                checked.origin?.let { metadata(checked.root!!).write(key("activation-origin"),it.toString().toByteArray()) }
                val next=JSONObject().put("version",1).put("active",target).put("previous",s.getString("active")).put("generation",s.getLong("generation")+1)
                registry().write(key("selection"),next.toString().toByteArray())
                LibraryActivationPolicy.switching=true
                JSONObject().put("selection",next)
            } else JSONObject().put("selection",s)
        } }
    }
    private fun expected(call:PluginCall):JSONObject = selection().also { s ->
        LibraryActivationPolicy.selection(s.getString("active"),call.getString("expectedActive").orEmpty(),s.getLong("generation"),call.data.optLong("expectedGeneration",-1),call.getBoolean("confirmed",false)==true)
    }
    /** A new owned database, using the SAME generated DDL and durable selection as activation. */
    @PluginMethod fun startEmpty(call:PluginCall)=reply(call) {
        CatalogPlaybackLifecycle.beforeSwitch()
        synchronized(LibraryActivationPolicy.monitor) { synchronized(storage.catalogActivityMonitor) {
            val s=expected(call);idle();exportsResolved(s.getString("active"));restoreIdle()
            val target=java.util.UUID.randomUUID().toString()
            demand(!File(context.filesDir,"${IsolatedRestoreEnvironment.parent(context)}/$target").exists()
                && !context.getDatabasePath(IsolatedRestoreEnvironment.database(context,target)+"SQLite.db").exists(),"OWNERSHIP_MISMATCH")
            registry().write(key("empty-creation"),JSONObject().put("version",1).put("id",target).put("stage","CREATING")
                .put("expectedActive",s.getString("active")).put("expectedGeneration",s.getLong("generation")).toString().toByteArray())
            LibraryActivationPolicy.switching=true
            try{completeEmptyCreation(target,s)}catch(e:Exception){throw StorageFailure("LIBRARY_SWITCH_REOPEN_REQUIRED")}
        } }
    }
    private fun completeEmptyCreation(target:String,s:JSONObject):JSONObject {
            val root=File(context.filesDir,"${IsolatedRestoreEnvironment.parent(context)}/$target")
            val db=IsolatedRestoreEnvironment.database(context,target)
            val existed=root.exists();val m=metadata(root)
            if(existed)demand(m.read(key("owner"))?.let{JSONObject(String(it)).optString("targetId")==target}==true
                || root.listFiles()?.isEmpty()==true,"OWNERSHIP_MISMATCH")
            m.write(key("owner"),JSONObject().put("targetId",target).put("state","PREPARING").put("databaseName",db).toString().toByteArray())
            BackupRestoreDatabase.prepareEmptyCreation(context,target)
            metadata(File(root,"journal"))
            m.write(key("activation-origin"),JSONObject().put("version",1).put("targetId",target).put("sourceVersion",3)
                .put("restoreLifecycle","empty").put("journalDigest",journalDigest(root)).put("restoredAt",System.currentTimeMillis())
                .put("covers",JSONArray()).put("attachments",JSONArray()).put("coverHashes",JSONObject()).toString().toByteArray())
            m.write(key("owner"),JSONObject().put("targetId",target).put("state","PREPARED").put("databaseName",db).toString().toByteArray())
            val snapshot=SyntheticExportCatalog.nativeSnapshot(context.getDatabasePath(db+"SQLite.db"))
            demand(snapshot.values.all{it.isEmpty()},"INTEGRITY_MISMATCH")
            val next=JSONObject().put("version",1).put("active",target).put("previous",s.getString("active")).put("generation",s.getLong("generation")+1)
            registry().write(key("selection"),next.toString().toByteArray())
            registry().write(key("empty-creation"),JSONObject().put("version",1).put("id",target).put("stage","CREATED").toString().toByteArray())
            LibraryActivationPolicy.switching=true
            return JSONObject().put("selection",next)
    }
    private fun recoverEmptyCreation() {
        val record=registry().read(key("empty-creation"))?.let{JSONObject(String(it))} ?: return
        if(record.optString("stage")!="CREATING")return
        val target=id(record.getString("id"));val s=selection()
        if(s.getString("active")==target) {
            inspect(target,allowPending=true)
            registry().write(key("empty-creation"),record.put("stage","CREATED").toString().toByteArray());return
        }
        LibraryActivationPolicy.selection(s.getString("active"),record.getString("expectedActive"),s.getLong("generation"),record.getLong("expectedGeneration"),true)
        completeEmptyCreation(target,s)
    }
    private fun restoreIdle() {
        (bridge.getPlugin("BackupRestoreExecution").instance as BackupRestoreExecutionPlugin).assertInspectionRetirementIdle()
    }
    private fun catalogIds()=File(context.filesDir,IsolatedRestoreEnvironment.parent(context)).listFiles().orEmpty().map { entry ->
        demand(entry.isDirectory && entry.name.matches(Regex("[a-f0-9-]{36}")) && entry.canonicalFile==File(entry.parentFile.canonicalFile,entry.name),"OWNERSHIP_MISMATCH")
        entry.name
    }.filter{!LibraryLifecycle.retired(context,it)}
    private fun deletionPlan(target:String):JSONObject {
        LibraryLifecycle.protect(target,selection().getString("active"))
        idle();exportsResolved(target);exportsResolved(selection().getString("active"));restoreIdle()
        val checked=inspect(target)
        val identity=SyntheticExportCatalog.identity(context,target)
        val owner=CurrentLibraryCatalog(context,target,storage)
        val imports=owner.imports().all().sortedBy{it.spec.operationId}
        demand(imports.all{it.stage in setOf("COMPLETED","DELETED","DISCARDED")},"RECOVERY_REQUIRED")
        val covers=mutableSetOf<String>();val refs=mutableSetOf<String>();val sharedUris=mutableSetOf<String>()
        fun references(database:File) {
            demand(database.isFile,"RECOVERY_REQUIRED")
            SQLiteDatabase.openDatabase(database.path,null,SQLiteDatabase.OPEN_READONLY).use { db ->
                db.rawQuery("SELECT capa_local_path FROM books WHERE capa_local_path IS NOT NULL",null).use{c->while(c.moveToNext())covers.add(c.getString(0))}
                db.rawQuery("SELECT storage_reference FROM book_attachments",null).use{c->while(c.moveToNext())refs.add(c.getString(0))}
            }
        }
        references(context.getDatabasePath("minha_estante_dbSQLite.db"))
        for(other in catalogIds().filter{it!=target}) {
            val peer=SyntheticExportCatalog.identity(context,other);references(peer.database)
            seal(peer.root)?.optJSONArray("covers")?.let{a->for(i in 0 until a.length())covers.add(a.getString(i))}
            // Retained/unlinked imports still belong to their other catalog.
            if(storage.catalogHasTree(other))storage.catalogJournal(other,peer.root).all().forEach{refs.add(it.token);if(it.uri.isNotEmpty())sharedUris.add(it.uri)}
        }
        // Global historical records are shared metadata. Only records in this target's native tree are candidates.
        val targetTree=if(storage.catalogHasTree(target))storage.restoreExportTree(target) else ""
        storage.restoreImportJournal().all().filter{it.spec.tree!=targetTree || it.token in refs}.forEach{if(it.uri.isNotEmpty())sharedUris.add(it.uri)}
        val ownCovers=mutableSetOf<String>()
        owner.origin.getJSONArray("covers").let{a->for(i in 0 until a.length())ownCovers.add(a.getString(i))}
        File(context.filesDir,"covers").listFiles().orEmpty().filter{it.name.startsWith("library-$target-cover_")}.forEach{ownCovers.add("covers/"+it.name)}
        val files=JSONArray();val dirs=JSONArray()
        fun add(file:File) {
            val relative=file.relativeTo(File(context.applicationInfo.dataDir)).path
            val trusted=LibraryLifecycle.file(File(context.applicationInfo.dataDir),relative)
            demand(trusted.isFile,"OWNERSHIP_MISMATCH")
            files.put(JSONObject().put("path",relative).put("sha256",trusted.inputStream().use{IncrementalCopy.digest(it).sha256}).put("bytes",trusted.length()))
        }
        for(path in LibraryLifecycle.exclusive(ownCovers,covers).sorted()) {
            demand(path.matches(Regex("covers/[A-Za-z0-9_.-]+")),"OWNERSHIP_MISMATCH")
            val file=File(context.filesDir,path);if(file.exists())add(file)
        }
        fun inventory(directory:File,depth:Int=0) {
            demand(directory.canonicalFile==File(directory.parentFile.canonicalFile,directory.name),"OWNERSHIP_MISMATCH")
            for(f in (directory.listFiles() ?: throw StorageFailure("RECOVERY_REQUIRED")).sortedBy{it.name}) {
                if(f.isDirectory) {demand(depth==0 && f.name in setOf("journal","imports","export-journal","file-owners"),"OWNERSHIP_MISMATCH");inventory(f,depth+1)}
                else {demand(f.name.matches(Regex("[a-f0-9]{64}\\.op(\\.bak)?")),"OWNERSHIP_MISMATCH");add(f)}
            }
            dirs.put(directory.relativeTo(File(context.applicationInfo.dataDir)).path)
        }
        inventory(identity.root)
        // Copies made by the reader carry a durable catalog-specific creation proof.
        EpubTemporaryFiles(context.cacheDir,metadata(File(context.filesDir,"reader-epub-owners-v1")))
            .inventory(target).forEach(::add)
        val cache=File(context.cacheDir,"synthetic-backup-export/$target")
        if(cache.exists()) {demand(cache.isDirectory && cache.listFiles()?.isEmpty()==true,"RECOVERY_REQUIRED");dirs.put(cache.relativeTo(File(context.applicationInfo.dataDir)).path)}
        for(suffix in listOf("","-wal","-shm","-journal"))File(identity.database.path+suffix).let{if(it.exists())add(it)}
        val documents=storage.deletionDocuments(target,imports)
        documents.put("keep",JSONArray(imports.filter{!LibraryLifecycle.exclusiveMedia(it.token,it.uri,refs,sharedUris)}.map{it.uri}))
        val mediaBytes=imports.filter{it.stage=="COMPLETED" && LibraryLifecycle.exclusiveMedia(it.token,it.uri,refs,sharedUris)}.distinctBy{it.uri}.sumOf{it.size}
        return JSONObject().put("bytesRemoved",mediaBytes+(0 until files.length()).sumOf{files.getJSONObject(it).getLong("bytes")})
            .put("version",1).put("id",target).put("stage","DELETING").put("files",files).put("directories",dirs)
            .put("documents",documents).put("revision",checked.summary.getString("revision"))
    }
    @PluginMethod fun previewDeletion(call:PluginCall)=reply(call) {
        synchronized(LibraryActivationPolicy.monitor) { synchronized(storage.catalogActivityMonitor) {
            val target=id(call.getString("id").orEmpty());val plan=deletionPlan(target)
            JSONObject().put("id",target).put("revision",sha(SyntheticExportCatalog.canonical(plan).toByteArray()))
        } }
    }
    private fun syncDirectory(directory:File) {
        if(!directory.exists())return
        val fd=android.system.Os.open(directory.path,android.system.OsConstants.O_RDONLY,0)
        try {
            demand(android.system.OsConstants.S_ISDIR(android.system.Os.fstat(fd).st_mode),"OWNERSHIP_MISMATCH")
            android.system.Os.fsync(fd)
        } finally {android.system.Os.close(fd)}
    }
    private fun finishDeletion(plan:JSONObject) {
        val target=id(plan.getString("id"));LibraryLifecycle.protect(target,selection().getString("active"))
        demand(plan.optInt("version")==1 && plan.optString("stage")=="DELETING","RECOVERY_REQUIRED")
        storage.deleteCatalogDocuments(target,plan.getJSONObject("documents"))
        val base=File(context.applicationInfo.dataDir)
        val files=plan.getJSONArray("files")
        for(i in 0 until files.length()) {val f=files.getJSONObject(i);LibraryLifecycle.remove(base,f.getString("path"),f.getString("sha256"));syncDirectory(LibraryLifecycle.file(base,f.getString("path")).parentFile!!)}
        val database=context.getDatabasePath(IsolatedRestoreEnvironment.database(context,target)+"SQLite.db")
        demand(listOf("","-wal","-shm","-journal").none{File(database.path+it).exists()},"CLEANUP_FAILED")
        val dirs=plan.getJSONArray("directories")
        for(i in 0 until dirs.length()) {LibraryLifecycle.removeDirectory(base,dirs.getString(i));syncDirectory(LibraryLifecycle.file(base,dirs.getString(i)).parentFile!!)}
        // Selection never points at a retired target, including the shortcut to the previous catalog.
        val s=selection();if(s.optString("previous")==target) {s.remove("previous");s.put("generation",s.getLong("generation")+1);registry().write(key("selection"),s.toString().toByteArray())}
        // Minimal durable receipt remains outside the removed root; it prevents target ID reuse.
        plan.put("stage","DELETED");LibraryLifecycle.save(context,target,plan)
        storage.forgetDeletedCatalog(target,plan.getJSONObject("documents"))
    }
    private fun recoverDeletions() {
        val pending=registry().keys().mapNotNull{registry().read(it)?.let{raw->JSONObject(String(raw))}}
            .filter{it.optString("stage")=="DELETING"}
        if(pending.isNotEmpty()) {idle();for(plan in pending)finishDeletion(plan)}
        registry().keys().mapNotNull{registry().read(it)?.let{raw->JSONObject(String(raw))}}.filter{it.optString("stage")=="DELETED"}
            .forEach{storage.forgetDeletedCatalog(it.getString("id"),it.getJSONObject("documents"))}
    }
    @PluginMethod fun deleteLibrary(call:PluginCall)=reply(call) {
        CatalogPlaybackLifecycle.beforeSwitch()
        synchronized(LibraryActivationPolicy.monitor) { synchronized(storage.catalogActivityMonitor) {
            expected(call)
            val target=id(call.getString("id").orEmpty());val plan=deletionPlan(target)
            demand(sha(SyntheticExportCatalog.canonical(plan).toByteArray())==call.getString("revision"),"STALE_SELECTION")
            LibraryActivationPolicy.switching=true
            try {LibraryLifecycle.save(context,target,plan);finishDeletion(plan);LibraryActivationPolicy.switching=false} catch(e:Exception) {throw StorageFailure("LIBRARY_DELETE_INCOMPLETE")}
            JSONObject().put("deleted",true).put("bytesRemoved",plan.getLong("bytesRemoved"))
        } }
    }
    override fun handleOnDestroy() { io.shutdown();super.handleOnDestroy() }
}
