package com.booknookapp

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import org.json.JSONObject
import java.io.File
import java.util.UUID

/** Service-owned adapter for the EXISTING positions/tracking schema. No domain/session is created by playback. */
internal class AudioCheckpointStore(private val context:Context,private val opened:NativeReaderAccess.Opened) {
    private val identity=opened.identity
    private fun assertSelection() {
        val root=File(context.filesDir,"library-selection-dev-v1")
        val key=SyntheticExportCatalog.sha("selection".toByteArray())
        val selected=SyntheticExportCatalog.metadata(root).read(key)?.let{JSONObject(String(it)).getString("active")}?:"original"
        check(selected==identity.catalogId){"CATALOG_CHANGED"}
        if(selected!="original")check(SyntheticExportCatalog.identity(context,selected).database.canonicalFile==opened.database.canonicalFile)
        else check(opened.database.canonicalFile==context.getDatabasePath("minha_estante_dbSQLite.db").canonicalFile)
    }
    private fun binding(db:SQLiteDatabase) {
        assertSelection()
        db.rawQuery("""SELECT a.storage_reference,a.updated_at,a.format,a.checksum FROM book_attachments a
            JOIN books b ON b.id=a.book_id WHERE a.id=? AND b.id=? AND b.uuid=? AND a.type='audiobook' AND a.storage_provider='saf_document'""",
            arrayOf(identity.attachmentId,identity.bookId.toString(),identity.bookUuid)).use{c->
            check(c.moveToFirst() && c.getString(0)==identity.reference && c.getLong(1)==identity.revision
                && c.getString(2)==identity.format && c.getString(3)==identity.sha256){"ATTACHMENT_CHANGED"}
        }
    }
    fun load():Long {
        SQLiteDatabase.openDatabase(opened.database.path,null,SQLiteDatabase.OPEN_READONLY).use{db->
            binding(db)
            return db.rawQuery("SELECT location FROM reader_positions WHERE attachment_id=? AND location_type='audio_seconds'",arrayOf(identity.attachmentId)).use{c->
                val value=if(c.moveToFirst())c.getString(0).toDoubleOrNull() else null
                if(value!=null && value.isFinite() && value>=0 && value<=Long.MAX_VALUE/1000.0)(value*1000).toLong() else 0L
            }
        }
    }
    fun save(ms:Long,duration:Long?,chapter:String?):Long {
        val current=AudioPolicy.position(ms,duration)/1000.0
        val total=duration?.takeIf{it>0}?.div(1000.0)
        val now=System.currentTimeMillis()
        SQLiteDatabase.openDatabase(opened.database.path,null,SQLiteDatabase.OPEN_READWRITE).use{db->
            db.setForeignKeyConstraintsEnabled(true)
            db.rawQuery("PRAGMA busy_timeout=5000",null).use{it.moveToFirst()}
            db.beginTransactionNonExclusive()
            try {
                binding(db)
                db.execSQL(AudioCheckpointSql.INSERT_POSITION,arrayOf(UUID.randomUUID().toString(),identity.attachmentId,current.toString(),now))
                db.execSQL(AudioCheckpointSql.UPDATE_POSITION,arrayOf(current.toString(),now,identity.attachmentId))
                val tracking=db.rawQuery("SELECT name FROM sqlite_master WHERE type='table' AND name='reading_tracking'",null).use{it.moveToFirst()}
                if(tracking)db.execSQL(AudioCheckpointSql.UPDATE_TRACKING,arrayOf(current,total,chapter,now,identity.bookId,identity.attachmentId))
                // Serialize with native library activation; a late callback never commits to a changed selection.
                synchronized(LibraryActivationPolicy.monitor) {assertSelection();db.setTransactionSuccessful()}
            } finally {db.endTransaction()}
        }
        return now
    }
}
