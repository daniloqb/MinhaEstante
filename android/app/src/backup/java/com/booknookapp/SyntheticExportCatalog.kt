package com.booknookapp

import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.InputStream
import java.io.FilterInputStream
import java.security.MessageDigest
import android.graphics.BitmapFactory

internal data class SyntheticCatalogIdentity(val targetId: String, val root: File, val database: File)

/** Native authority for one EXISTING target. No JS path/URI/SQL and no schema repair or domain write. */
internal class SyntheticExportCatalog(private val context: Context, val targetId: String,
    private val storage: DigitalLibraryStoragePlugin) {
    companion object {
        fun metadata(directory: File): AndroidMetadataFiles {
            SyntheticExportPolicy.metadataDirectory(directory)
            return AndroidMetadataFiles(directory, BackupCapacity.JOURNAL)
        }
        fun assertEnvironment(context: Context) {
            IsolatedRestoreEnvironment.assert(context)
        }
        fun nativeSnapshot(database: File): Map<String,List<JSONObject>> = SQLiteDatabase.openDatabase(database.path,null,SQLiteDatabase.OPEN_READONLY).use { db ->
            BackupRestoreDatabase.validate(db)
            db.beginTransactionNonExclusive()
            try {
                val result = linkedMapOf<String,List<JSONObject>>()
                var budget = 0
                val omittedExists=db.rawQuery("SELECT name FROM sqlite_master WHERE type='table' AND name='backup_omitted_media'",null).use{it.moveToFirst()}
                val trackingExists=db.rawQuery("SELECT name FROM sqlite_master WHERE type='table' AND name='reading_tracking'",null).use{it.moveToFirst()}
                val journeyExists=db.rawQuery("SELECT name FROM sqlite_master WHERE type='table' AND name='personal_entries'",null).use{it.moveToFirst()}
                val journeyTables=if(journeyExists)listOf("personal_entries","entry_books","entry_links") else emptyList()
                for (table in listOf("books","book_attachments","reader_positions","reading_sessions","reading_progress","restore_commit_receipts")+(if(trackingExists)listOf("reading_tracking") else emptyList())+(if(omittedExists)listOf("backup_omitted_media") else emptyList())) {
                    val rows = mutableListOf<JSONObject>()
                    val order = if (table == "restore_commit_receipts") "operation_id" else if(table in journeyTables) "uuid" else "id"
                    db.rawQuery("SELECT * FROM $table ORDER BY $order",null).use { c -> while (c.moveToNext()) {
                        val row = JSONObject()
                        for (j in 0 until c.columnCount) row.put(c.getColumnName(j),when(c.getType(j)) {
                            Cursor.FIELD_TYPE_NULL -> JSONObject.NULL
                            Cursor.FIELD_TYPE_INTEGER -> c.getLong(j)
                            Cursor.FIELD_TYPE_FLOAT -> c.getDouble(j)
                            Cursor.FIELD_TYPE_STRING -> c.getString(j)
                            else -> throw BackupZipProof.Failure("INVALID_REFERENCE")
                        })
                        budget += row.toString().toByteArray().size; SyntheticExportPolicy.require(budget <= BackupCapacity.SNAPSHOT, "LIMIT_EXCEEDED"); rows.add(row)
                    } }
                    if(table !in setOf("reading_tracking","backup_omitted_media")+journeyTables || rows.isNotEmpty())result[table] = rows
                }
                if(journeyExists){val j=JourneyBackup.summary(db);if(j.getLong("entries")+j.getLong("entryBooks")+j.getLong("entryLinks")>0)result["journey_fingerprint"]=listOf(j)}
                result
            } finally { db.endTransaction() }
        }

        fun identity(context: Context, target: String): SyntheticCatalogIdentity {
            SyntheticExportPolicy.target(target)
            LibraryLifecycle.assertAvailable(context,target)
            assertEnvironment(context)
            val parent = File(context.filesDir, IsolatedRestoreEnvironment.parent(context))
            val root = File(parent, target)
            SyntheticExportPolicy.require(parent.canonicalFile == File(context.filesDir.canonicalFile,parent.name) && root.isDirectory
                && root.canonicalFile == File(parent.canonicalFile,target))
            val owner = metadata(root).read(sha("owner".toByteArray()))?.let { JSONObject(String(it)) }
                ?: throw BackupZipProof.Failure("ISOLATION_REQUIRED")
            val dbName = IsolatedRestoreEnvironment.database(context,target)
            SyntheticExportPolicy.owner(target,owner.optString("state"),owner.optString("targetId"),dbName,owner.optString("databaseName"))
            val database = context.getDatabasePath(dbName+"SQLite.db")
            val databases = File(File(context.applicationInfo.dataDir).canonicalFile,"databases")
            SyntheticExportPolicy.require(database.isFile && database.canonicalFile == File(databases,database.name))
            return SyntheticCatalogIdentity(target,root,database)
        }
        fun sha(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        fun reconciledRestore(records:List<JSONObject>,commits:List<JSONObject>):JSONObject {
            if(records.size!=1 || commits.size!=1)throw StorageFailure("RECOVERY_REQUIRED")
            val r=records.single();val row=commits.single();val receipt=JSONObject(row.getString("receipt_json"))
            RestoreReceiptPolicy.assertReconciled(records.size,commits.size,r.optString("state"),r.optInt("sourceVersion",2),
                receipt.optInt("sourceVersion",2),row.getString("operation_id")==r.getString("operationId"),
                canonical(receipt)==canonical(r.getJSONObject("commit")))
            return r
        }
        fun canonical(value: Any?): String = when(value) {
            is JSONObject -> value.keys().asSequence().toList().sorted().joinToString(",", "{", "}") { JSONObject.quote(it)+":"+canonical(value.get(it)) }
            is JSONArray -> (0 until value.length()).joinToString(",", "[", "]") { canonical(value.get(it)) }
            null, JSONObject.NULL -> "null"
            is String -> JSONObject.quote(value)
            else -> value.toString()
        }
    }
    private fun demand(ok: Boolean, code: String = "ISOLATION_REQUIRED") = SyntheticExportPolicy.require(ok,code)
    val root: File
    val database: File
    val tree: String
    private val current: CurrentLibraryCatalog?
    private val restore: JSONObject
    private val books: List<JSONObject>
    private val attachments: List<JSONObject>
    private val receipts: List<JSONObject>
    private val ownedMedia: Map<String, Pair<ImportRecord, SyntheticExportPolicy.Binding>>
    private val ownedCovers: Map<String, JSONObject>
    val revision: String
    val restoreState get() = if(current?.origin?.optString("restoreLifecycle")=="empty") "EMPTY_CREATED" else if(RestoreReceiptPolicy.historicalLegacy(current?.origin?.optInt("sourceVersion"),current?.origin?.optString("restoreLifecycle"))) "LEGACY_COMPLETED" else "RECONCILED"
    val bookCount get() = books.size
    val attachmentCount get() = attachments.size
    fun categoryCount(type: String) = attachments.count { it.getString("type") == type }
    init {
        val identity = identity(context,targetId)
        root = identity.root; database = identity.database
        tree = storage.catalogTree(targetId)
        val rows = readSnapshot()
        books = rows.getValue("books"); attachments = rows.getValue("book_attachments")
        current=if(metadata(root).read(sha("activation-origin".toByteArray()))!=null) CurrentLibraryCatalog(context,targetId,storage) else null
        val journalDirectory = File(root,"journal")
        demand(journalDirectory.isDirectory && journalDirectory.canonicalFile == File(root.canonicalFile,"journal"),"RECOVERY_REQUIRED")
        val restoreFiles = metadata(journalDirectory)
        val operations = restoreFiles.keys().mapNotNull { restoreFiles.read(it)?.let { raw -> JSONObject(String(raw)) } }
        val commits = rows.getValue("restore_commit_receipts")
        if(current?.origin?.optString("restoreLifecycle")=="empty" || RestoreReceiptPolicy.historicalLegacy(current?.origin?.optInt("sourceVersion"),current?.origin?.optString("restoreLifecycle"))) {
            demand(operations.isEmpty() && commits.isEmpty(),"RECOVERY_REQUIRED")
            restore=JSONObject();receipts=emptyList()
        } else {
            restore = reconciledRestore(operations,commits)
            val intents = restore.getJSONArray("files"); val staged = restore.getJSONArray("receipts")
            demand(intents.length() == staged.length() && staged.length() <= BackupCapacity.ENTRIES, "RECOVERY_REQUIRED")
            receipts = (0 until staged.length()).map { staged.getJSONObject(it) }
            demand(receipts.map { it.getJSONObject("intent").getString("childId") }.toSet().size == receipts.size, "RECOVERY_REQUIRED")
            for (r in receipts) demand((0 until intents.length()).count { canonical(intents.getJSONObject(it)) == canonical(r.getJSONObject("intent")) } == 1, "RECOVERY_REQUIRED")
        }
        current?.validateDomain(rows)
        val identities = restore.optJSONObject("commit")?.getJSONObject("identities") ?: JSONObject()
        if(current==null) demand(books.all { identities.getJSONObject("books").optLong(it.getString("uuid"), -1) == it.getLong("id") }, "OWNERSHIP_MISMATCH")
        ownedCovers = receipts.filter { it.getJSONObject("intent").getString("kind") == "cover" }.associateBy { it.getString("coverReference") }
        val media = mutableMapOf<String, Pair<ImportRecord, SyntheticExportPolicy.Binding>>()
        if(current!=null) {
            demand(current.imports().all().none { it.stage=="LINKING" },"RECOVERY_REQUIRED")
            for(a in attachments)media[a.getString("id")]=current.binding(a,books)
        } else for (r in receipts.filter { it.getJSONObject("intent").getString("kind") == "media" }) {
            val i = r.getJSONObject("intent"); val id = identities.getJSONObject("attachments").getString(i.getString("attachmentId"))
            val a = attachments.singleOrNull { it.getString("id") == id } ?: throw BackupZipProof.Failure("OWNERSHIP_MISMATCH")
            val b = books.singleOrNull { it.getLong("id") == a.getLong("book_id") } ?: throw BackupZipProof.Failure("OWNERSHIP_MISMATCH")
            val record = storage.restoreImportJournal().read(i.getString("childId")) ?: throw BackupZipProof.Failure("OWNERSHIP_MISMATCH")
            demand(record.stage == "COMPLETED" && record.link.isNotEmpty(), "RECOVERY_REQUIRED")
            val link = JSONObject(record.link)
            val expected = SyntheticExportPolicy.Binding(targetId,tree,a.getLong("book_id"),b.getString("uuid"),id,
                a.getString("storage_reference"),a.getString("type"),a.getString("format"),a.getLong("size_bytes"),a.getString("checksum"))
            val observed = SyntheticExportPolicy.Binding(targetId,record.spec.tree,link.getLong("bookId"),i.getString("bookUuid"),link.getString("attachmentId"),
                record.token,record.spec.category,record.spec.format,record.size,record.hash)
            SyntheticExportPolicy.sameOwnership(expected,observed)
            demand(a.getString("storage_provider") == "saf_document" && i.getLong("sizeBytes") == record.size && i.getString("sha256") == record.hash
                && link.getString("type") == expected.type && link.getString("format") == expected.format, "OWNERSHIP_MISMATCH")
            demand(r.getJSONObject("stored").getJSONObject("file").getString("storageReference") == record.token, "OWNERSHIP_MISMATCH")
            media[id] = record to expected
        }
        demand(media.size == attachments.size, "OWNERSHIP_MISMATCH")
        ownedMedia = media
        if(current==null) for (b in books) {
            if (!b.isNull("capa_local_path") && b.optString("capa_local_path").isNotEmpty()) {
                val r = ownedCovers[b.getString("capa_local_path")] ?: throw BackupZipProof.Failure("OWNERSHIP_MISMATCH")
                val i = r.getJSONObject("intent")
                demand(b.getString("capa_local_path") == r.getString("coverReference")
                    && r.getString("coverReference") == "covers/restore-${i.getString("childId")}.${i.getString("format")}", "OWNERSHIP_MISMATCH")
            }
        }
        revision = fingerprint(rows)
    }
    /** All tables in a SHORT read-only SQLite transaction; closed before any SAF stream is opened. */
    private fun readSnapshot(): Map<String,List<JSONObject>> {
        identity(context,targetId) // Recheck paths BEFORE reopening any SQLite file.
        return nativeSnapshot(database)
    }
    private fun fingerprint(rows: Map<String,List<JSONObject>>): String {
        // Include the physical SAF binding as well as the opaque token. A token alone
        // must not conceal a changed tree/root between authorization and confirmation.
        val snapshot = JSONObject().put("targetId",targetId).put("storage",JSONObject(storage.restoreExportBinding(targetId)))
            .put("dataDir",File(context.applicationInfo.dataDir).canonicalPath).put("database",database.canonicalPath)
            .put("domain",JSONObject(rows.mapValues { JSONArray(it.value) }))
        current?.validateDomain(rows)
        current?.let { snapshot.put("origin",it.origin).put("currentCovers",it.coverState(rows.getValue("books"))) }
        val own = metadata(root).read(sha("owner".toByteArray())) ?: throw BackupZipProof.Failure("ISOLATION_REQUIRED")
        snapshot.put("owner",JSONObject(String(own)))
        val journal = metadata(File(root,"journal"))
        snapshot.put("restore",JSONArray(journal.keys().sorted().map { JSONObject(String(journal.read(it) ?: throw BackupZipProof.Failure("RECOVERY_REQUIRED"))) }))
        snapshot.put("imports",JSONArray(ownedMedia.values.map { (record,_) ->
            val actual = (current?.imports() ?: storage.restoreImportJournal()).read(record.spec.operationId) ?: throw BackupZipProof.Failure("OWNERSHIP_MISMATCH")
            JSONObject().put("id",actual.spec.operationId).put("tree",actual.spec.tree).put("token",actual.token).put("stage",actual.stage)
                .put("uri",actual.uri).put("parent",actual.parent).put("size",actual.size).put("hash",actual.hash).put("link",actual.link)
                .put("catalog",actual.spec.catalogId).put("bookId",actual.spec.bookId).put("bookUuid",actual.spec.bookUuid)
                .put("type",actual.spec.category).put("format",actual.spec.format)
        }.sortedBy { it.getString("id") }))
        return sha(canonical(snapshot).toByteArray())
    }
    fun revalidate() { SyntheticExportPolicy.revision(revision,fingerprint(readSnapshot())) }
    fun bookUuids() = books.map { it.getString("uuid") }.toSet()
    /** Source audit uses the same ownership resolver and incremental SHA helper; no catalog/journal mutation. */
    fun observations(check: () -> Unit): JSONArray {
        val result=JSONArray()
        for ((_,pair) in ownedMedia) {
            check();val b=pair.second
            val descriptor=JSONObject().put("bookId",b.bookId).put("bookUuid",b.bookUuid).put("attachmentId",b.attachmentId)
                .put("storageReference",b.reference).put("type",b.type).put("format",b.format).put("sizeBytes",b.size).put("sha256",b.sha256)
            var count=0L
            val digest=media(descriptor).use { raw -> IncrementalCopy.digest(object:FilterInputStream(raw) {
                override fun read(bytes:ByteArray,off:Int,len:Int):Int {check();val n=`in`.read(bytes,off,minOf(len.toLong(),b.size-count+1).toInt())
                    if(n>0)count+=n;demand(count<=b.size,"INTEGRITY_MISMATCH");return n}
            }) }
            demand(digest.size==b.size && digest.sha256==b.sha256,"INTEGRITY_MISMATCH")
            result.put(JSONObject().put("bookUuid",b.bookUuid).put("kind","media").put("type",b.type).put("format",b.format)
                .put("sizeBytes",digest.size).put("sha256",digest.sha256).put("readback","verified"))
        }
        for (book in books) {
            check();val uuid=book.getString("uuid");val meta=cover(uuid) ?: continue
            val file=File(context.filesDir,books.single { it.getString("uuid")==uuid }.getString("capa_local_path"))
            val bounds=BitmapFactory.Options().also {it.inJustDecodeBounds=true};BitmapFactory.decodeFile(file.path,bounds)
            var decoded=false
            if(bounds.outWidth>0 && bounds.outHeight>0 && bounds.outWidth.toLong()*bounds.outHeight<=4_000_000) {
                val bitmap=BitmapFactory.decodeFile(file.path);decoded=bitmap!=null;bitmap?.recycle()
            }
            result.put(JSONObject().put("bookUuid",uuid).put("kind","cover").put("format",meta.getString("format"))
                .put("sizeBytes",meta.getLong("size")).put("sha256",meta.getString("sha256")).put("readback","verified").put("decoded",decoded))
        }
        revalidate();return result
    }
    fun cover(bookUuid: String): JSONObject? {
        val b = books.singleOrNull { it.getString("uuid") == bookUuid } ?: throw BackupZipProof.Failure("OWNERSHIP_MISMATCH")
        if (b.isNull("capa_local_path") || b.getString("capa_local_path").isEmpty()) return null
        current?.let {
            val meta=it.cover(b.getString("capa_local_path"));meta.remove("coverReference")
            return meta.put("kind","native-cover").put("bookUuid",bookUuid)
        }
        val r = ownedCovers[b.getString("capa_local_path")] ?: throw BackupZipProof.Failure("OWNERSHIP_MISMATCH")
        val i = r.getJSONObject("intent")
        BackupRestoreCovers(context.filesDir).verify(i.getString("childId"),i.getString("format"),i.getLong("sizeBytes"),i.getString("sha256"))
        return JSONObject().put("kind","native-cover").put("bookUuid",bookUuid).put("format",if(i.getString("format")=="jpeg") "jpg" else i.getString("format"))
            .put("size",i.getLong("sizeBytes")).put("sha256",i.getString("sha256"))
    }
    fun media(source: JSONObject): InputStream {
        val (record,binding) = ownedMedia[source.optString("attachmentId")] ?: throw BackupZipProof.Failure("OWNERSHIP_MISMATCH")
        val supplied = binding.copy(bookId=source.getLong("bookId"),bookUuid=source.getString("bookUuid"),attachmentId=source.getString("attachmentId"),
            reference=source.getString("storageReference"),type=source.getString("type"),format=source.getString("format"),size=source.getLong("sizeBytes"),sha256=source.getString("sha256"))
        SyntheticExportPolicy.sameOwnership(binding,supplied)
        val found = storage.restoreBackend().findCreated(record)
        demand(found.size == 1 && found[0] == record.uri, "OWNERSHIP_MISMATCH")
        return storage.restoreBackend().read(tree,record.uri)
    }
    fun coverStream(source: JSONObject): InputStream {
        val uuid = source.getString("coverBookUuid"); val metadata = cover(uuid) ?: throw BackupZipProof.Failure("MEDIA_UNAVAILABLE")
        demand(source.getString("archivePath") == "covers/$uuid.${metadata.getString("format")}" && source.getLong("sizeBytes") == metadata.getLong("size")
            && source.getString("sha256") == metadata.getString("sha256"), "OWNERSHIP_MISMATCH")
        return File(context.filesDir,books.single { it.getString("uuid")==uuid }.getString("capa_local_path")).inputStream()
    }
}
