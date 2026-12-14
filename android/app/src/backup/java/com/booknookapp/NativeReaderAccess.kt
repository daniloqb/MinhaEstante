package com.booknookapp

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import com.getcapacitor.Bridge
import com.getcapacitor.PluginCall
import org.json.JSONObject

/** Same native authority for PDF and EPUB. The requested format is a native constant, never a JS path/URI. */
internal object NativeReaderAccess {
    data class Opened(val document:DigitalLibraryStoragePlugin.ReaderDocument,val title:String,val size:Long,val sha256:String)
    fun open(context:Context,bridge:Bridge,call:PluginCall,format:String):Opened {
        check(format=="pdf" || format=="epub")
        val storage=bridge.getPlugin("DigitalLibraryStorage").instance as DigitalLibraryStoragePlugin
                var title=""
                var size=0L;var sha256=""
                val document=storage.openReaderDocument(call) {catalog,engine->
                    val database=if(catalog==null)context.getDatabasePath("minha_estante_dbSQLite.db")
                        else SyntheticExportCatalog.identity(context,catalog).database
                    val bookId=call.getInt("bookId") ?: error("book")
                    val uuid=call.getString("bookUuid") ?: error("book")
                    val attachmentId=call.getString("attachmentId") ?: error("attachment")
                    check(bookId>0 && uuid.isNotBlank() && attachmentId.isNotBlank())
                    SQLiteDatabase.openDatabase(database.path,null,SQLiteDatabase.OPEN_READONLY).use {db->
                        db.rawQuery("""SELECT a.*,b.titulo AS reader_title
                            FROM book_attachments a JOIN books b ON b.id=a.book_id
                            WHERE a.id=? AND b.id=? AND b.uuid=? AND a.type='ebook'
                            AND a.format=? AND a.storage_provider='saf_document'""",
                            arrayOf(attachmentId,bookId.toString(),uuid,format)).use {c->
                            check(c.moveToFirst())
                            val attachment=JSONObject()
                            for(j in 0 until c.columnCount-1)attachment.put(c.getColumnName(j),when(c.getType(j)) {
                                android.database.Cursor.FIELD_TYPE_NULL -> JSONObject.NULL
                                android.database.Cursor.FIELD_TYPE_INTEGER -> c.getLong(j)
                                else -> c.getString(j)
                            })
                            val token=attachment.getString("storage_reference");val record=engine.metadata(token)
                            check(record.stage=="COMPLETED" && record.spec.format==format && record.spec.category=="ebook"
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
                            record
                        }
                    }
                }
        return Opened(document,title,size,sha256)
    }
}
