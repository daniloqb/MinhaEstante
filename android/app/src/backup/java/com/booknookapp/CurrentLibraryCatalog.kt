package com.booknookapp

import android.content.Context
import android.graphics.BitmapFactory
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** Mutable domain authority: an already verified/activated native owner, its SQLite and its SAF root.
 * Restore evidence stays immutable. No UUID, path, tree or database supplied by JS establishes ownership.
 */
internal class CurrentLibraryCatalog(private val context: Context, val target: String,
    private val storage: DigitalLibraryStoragePlugin) {
    val identity = SyntheticExportCatalog.identity(context,target)
    val tree get() = storage.catalogTree(target)
    private fun demand(ok:Boolean,code:String="OWNERSHIP_MISMATCH") { if(!ok)throw StorageFailure(code) }
    private fun canonical(value:Any?)=SyntheticExportCatalog.canonical(value)
    private fun digest(value:Any?)=SyntheticExportCatalog.sha(canonical(value).toByteArray())
    private val files get()=SyntheticExportCatalog.metadata(identity.root)
    val origin:JSONObject = files.read(SyntheticExportCatalog.sha("activation-origin".toByteArray()))
        ?.let { JSONObject(String(it)) } ?: throw StorageFailure("ISOLATION_REQUIRED")
    init { validateOrigin() }
    fun validateOrigin() {
        val persisted=files.read(SyntheticExportCatalog.sha("activation-origin".toByteArray())) ?: throw StorageFailure("RECOVERY_REQUIRED")
        demand(canonical(JSONObject(String(persisted)))==canonical(origin),"RECOVERY_REQUIRED")
        demand(origin.optInt("version")==1 && origin.optInt("sourceVersion") in 1..3 && origin.optString("targetId")==target)
        val journal=SyntheticExportCatalog.metadata(File(identity.root,"journal"))
        val records=journal.keys().map { JSONObject(String(journal.read(it) ?: throw StorageFailure("RECOVERY_REQUIRED"))) }
        demand(origin.getString("journalDigest")==digest(JSONArray(records)),"RECOVERY_REQUIRED")
        if(origin.optString("restoreLifecycle")=="empty") demand(records.isEmpty(),"RECOVERY_REQUIRED")
    }
    fun snapshot()=SyntheticExportCatalog.nativeSnapshot(identity.database).also(::validateDomain)
    fun validateDomain(rows:Map<String,List<JSONObject>>) {
        validateOrigin()
        val books=rows.getValue("books")
        val uuids=books.map { it.optString("uuid") }
        demand(uuids.all { it.isNotBlank() } && uuids.toSet().size==uuids.size,"INTEGRITY_MISMATCH")
        // Every relationship must resolve inside THIS native-owned database.
        val ids=books.map { it.getLong("id") }.toSet()
        demand(rows.getValue("book_attachments").all { it.getLong("book_id") in ids })
    }
    fun book(id:Long,uuid:String) {
        try { SyntheticExportPolicy.currentBook(snapshot().getValue("books").associate { it.getLong("id") to it.getString("uuid") },id,uuid) }
        catch(e:BackupZipProof.Failure) { throw StorageFailure("INVALID_REFERENCE") }
    }
    fun imports()=storage.catalogJournal(target,identity.root)
    fun engine()=storage.catalogStorage(target,identity.root)
    fun record(reference:String):ImportRecord {
        val r=imports().all().singleOrNull { it.token==reference } ?: throw StorageFailure("INVALID_REFERENCE")
        demand(r.spec.tree==tree && (r.spec.catalogId.isEmpty() || r.spec.catalogId==target))
        return r
    }
    fun binding(a:JSONObject,books:List<JSONObject>,allowPending:Boolean=false):Pair<ImportRecord,SyntheticExportPolicy.Binding> {
        val r=record(a.getString("storage_reference"))
        demand((r.stage=="COMPLETED" || allowPending && r.stage=="LINKING") && r.link.isNotEmpty(),"RECOVERY_REQUIRED")
        val b=books.singleOrNull { it.getLong("id")==a.getLong("book_id") } ?: throw StorageFailure("OWNERSHIP_MISMATCH")
        val link=JSONObject(r.link)
        val expected=SyntheticExportPolicy.Binding(target,tree,b.getLong("id"),b.getString("uuid"),a.getString("id"),
            a.getString("storage_reference"),a.getString("type"),a.getString("format"),a.getLong("size_bytes"),a.getString("checksum"))
        val uuid=if(r.spec.catalogId==target) r.spec.bookUuid else {
            val originals=origin.getJSONArray("attachments")
            demand((0 until originals.length()).any { canonical(originals.getJSONObject(it))==canonical(a) })
            // Historical attachments are allowed only with their original sealed SQLite identity.
            val journal=SyntheticExportCatalog.metadata(File(identity.root,"journal"))
            val restore=JSONObject(String(journal.read(journal.keys().single())!!))
            val originalBooks=restore.getJSONObject("commit").getJSONObject("identities").getJSONObject("books")
            demand(originalBooks.optLong(b.getString("uuid"),-1)==b.getLong("id"))
            b.getString("uuid")
        }
        val actual=SyntheticExportPolicy.Binding(target,r.spec.tree,link.getLong("bookId"),uuid,link.getString("attachmentId"),
            r.token,r.spec.category,r.spec.format,r.size,r.hash)
        SyntheticExportPolicy.sameOwnership(expected,actual)
        demand(a.getString("storage_provider")=="saf_document" && (r.spec.catalogId.isEmpty() || link.getString("bookUuid")==uuid)
            && link.getString("type")==expected.type)
        if(r.spec.catalogId.isEmpty()) demand(link.getString("format")==expected.format)
        else SyntheticExportPolicy.currentLink(r.spec,link.getInt("version"),link.getString("intent"),
            link.getLong("bookId"),link.getString("bookUuid"),link.getString("type"))
        return r to expected
    }
    /** Before LINKING validate native book and durable import intent; before COMPLETED prove SQLite commit. */
    fun validateLink(r:ImportRecord,link:JSONObject,completed:Boolean) {
        demand(r.spec.catalogId==target && r.spec.tree==tree)
        SyntheticExportPolicy.currentLink(r.spec,link.getInt("version"),link.getString("intent"),
            link.getLong("bookId"),link.getString("bookUuid"),link.getString("type"))
        book(r.spec.bookId,r.spec.bookUuid)
        if(completed) {
            val rows=snapshot()
            val a=rows.getValue("book_attachments").singleOrNull { it.getString("id")==link.getString("attachmentId") }
                ?: throw StorageFailure("RECOVERY_REQUIRED")
            demand(a.getLong("book_id")==r.spec.bookId && a.getString("storage_reference")==r.token
                && a.getString("storage_provider")=="saf_document" && a.getString("type")==r.spec.category
                && a.getString("format")==r.spec.format && a.getLong("size_bytes")==r.size && a.getString("checksum")==r.hash,"RECOVERY_REQUIRED")
            engine().verify(r.token)
        }
    }
    fun validateCancellation(r:ImportRecord) {
        demand(r.spec.catalogId==target && r.spec.tree==tree)
        demand(snapshot().getValue("book_attachments").none {
            it.optString("storage_provider")=="saf_document" && it.optString("storage_reference")==r.token
        },"ATTACHMENT_CONFLICT")
    }
    fun cover(path:String):JSONObject {
        val allowed=origin.getJSONArray("covers").let { a -> (0 until a.length()).map { a.getString(it) }.toSet() }
        SyntheticExportPolicy.currentCover(target,path,allowed)
        val file=File(context.filesDir,path)
        demand(path.matches(Regex("covers/[a-zA-Z0-9_.-]+")) && file.isFile
            && file.canonicalFile==File(context.filesDir.canonicalFile,path),"MEDIA_UNAVAILABLE")
        val bounds=BitmapFactory.Options().also { it.inJustDecodeBounds=true };BitmapFactory.decodeFile(file.path,bounds)
        demand(bounds.outWidth>0 && bounds.outHeight>0 && bounds.outWidth.toLong()*bounds.outHeight<=4_000_000,"INTEGRITY_MISMATCH")
        val bitmap=BitmapFactory.decodeFile(file.path);demand(bitmap!=null,"INTEGRITY_MISMATCH");bitmap?.recycle()
        val hash=file.inputStream().use { IncrementalCopy.digest(it) }
        if(path in allowed)demand(origin.getJSONObject("coverHashes").getString(path)==hash.sha256,"INTEGRITY_MISMATCH")
        val format=when(bounds.outMimeType){"image/jpeg"->"jpg";"image/png"->"png";"image/webp"->"webp";else->throw StorageFailure("INVALID_FILE")}
        return JSONObject().put("format",format).put("size",hash.size).put("sha256",hash.sha256).put("coverReference",path)
    }
    fun coverState(books:List<JSONObject>)=JSONObject().also { result -> books.forEach { b ->
        if(!b.isNull("capa_local_path") && b.optString("capa_local_path").isNotEmpty())result.put(b.getString("uuid"),cover(b.getString("capa_local_path")))
    } }
}
