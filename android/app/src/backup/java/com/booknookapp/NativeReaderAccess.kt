package com.booknookapp

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import com.getcapacitor.Bridge
import com.getcapacitor.PluginCall
import org.json.JSONObject

/** Same native authority for PDF and EPUB. The requested format is a native constant, never a JS path/URI. */
internal object NativeReaderAccess {
    data class Identity(val catalogId:String,val bookId:Long,val bookUuid:String,val attachmentId:String,val reference:String,val revision:Long,val format:String,val sha256:String)
    data class Opened(val document:DigitalLibraryStoragePlugin.ReaderDocument,val title:String,val size:Long,val sha256:String,
        val identity:Identity,val database:java.io.File,val author:String,val cover:String?)
    fun open(context:Context,bridge:Bridge,call:PluginCall,format:String):Opened {
        check(format in setOf("pdf","epub","audio"))
        val storage=bridge.getPlugin("DigitalLibraryStorage").instance as DigitalLibraryStoragePlugin
                var title=""
                var size=0L;var sha256="";var identity:Identity?=null;var file:java.io.File?=null;var author="";var cover:String?=null
                val document=storage.openReaderDocument(call) {catalog,engine->
                    val database=if(catalog==null)context.getDatabasePath("minha_estante_dbSQLite.db")
                        else SyntheticExportCatalog.identity(context,catalog).database
                    file=database
                    val bookId=call.getInt("bookId") ?: error("book")
                    val uuid=call.getString("bookUuid") ?: error("book")
                    val attachmentId=call.getString("attachmentId") ?: error("attachment")
                    check(bookId>0 && uuid.isNotBlank() && attachmentId.isNotBlank())
                    SQLiteDatabase.openDatabase(database.path,null,SQLiteDatabase.OPEN_READONLY).use {db->
                        val category=if(format=="audio")"audiobook" else "ebook"
                        val formats=if(format=="audio")"a.format IN ('mp3','m4a','m4b')" else "a.format=?"
                        db.rawQuery("""SELECT a.*,b.titulo AS reader_title,b.autores_json AS reader_author,b.capa_local_path AS reader_cover
                            FROM book_attachments a JOIN books b ON b.id=a.book_id
                            WHERE a.id=? AND b.id=? AND b.uuid=? AND a.type=?
                            AND $formats AND a.storage_provider='saf_document'""",
                            (listOf(attachmentId,bookId.toString(),uuid,category)+if(format=="audio")emptyList() else listOf(format)).toTypedArray()).use {c->
                            check(c.moveToFirst())
                            val attachment=JSONObject()
                            for(j in 0 until c.getColumnIndexOrThrow("reader_title"))attachment.put(c.getColumnName(j),when(c.getType(j)) {
                                android.database.Cursor.FIELD_TYPE_NULL -> JSONObject.NULL
                                android.database.Cursor.FIELD_TYPE_INTEGER -> c.getLong(j)
                                else -> c.getString(j)
                            })
                            val token=attachment.getString("storage_reference");val record=engine.metadata(token)
                            check(record.stage=="COMPLETED" && record.spec.format==attachment.getString("format") && record.spec.category==category
                                && record.hash==attachment.getString("checksum") && record.size==attachment.getLong("size_bytes"))
                            val link=JSONObject(record.link)
                            check(link.getString("attachmentId")==attachmentId && link.getLong("bookId")==bookId.toLong())
                            if(record.spec.catalogId.isNotEmpty())check(record.spec.catalogId==catalog && record.spec.bookId==bookId.toLong() && record.spec.bookUuid==uuid)
                            if(catalog!=null)CurrentLibraryCatalog(context,catalog,storage).binding(attachment,
                                listOf(JSONObject().put("id",bookId).put("uuid",uuid)))
                            else if(link.has("bookUuid"))check(link.getString("bookUuid")==uuid)
                            engine.verify(token)
                            size=record.size;sha256=record.hash
                            title=c.getString(c.getColumnIndexOrThrow("reader_title"))
                            author=runCatching {val a=org.json.JSONArray(c.getString(c.getColumnIndexOrThrow("reader_author")));(0 until a.length()).map{a.getString(it)}.joinToString(", ")}.getOrDefault("")
                            cover=c.getString(c.getColumnIndexOrThrow("reader_cover"))
                            identity=Identity(catalog?:"original",bookId.toLong(),uuid,attachmentId,token,attachment.getLong("updated_at"),attachment.getString("format"),sha256)
                            record
                        }
                    }
                }
        return Opened(document,title,size,sha256,identity!!,file!!,author,cover)
    }
}
