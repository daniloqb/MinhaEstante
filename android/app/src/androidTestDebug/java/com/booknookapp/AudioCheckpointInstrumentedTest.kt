package com.booknookapp

import android.content.Context
import android.content.ContextWrapper
import android.database.sqlite.SQLiteDatabase
import android.os.ParcelFileDescriptor
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSpec
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.file.Files

/** Native SQLite/descriptor checks using only an exclusive synthetic directory.
 * Not executed by desktop/JVM tests. Does not access the app's selected/personal database. */
@UnstableApi
class AudioCheckpointInstrumentedTest {
    private fun fixture(work:(AudioCheckpointStore,SQLiteDatabase,NativeReaderAccess.Opened)->Unit) {
        val target=InstrumentationRegistry.getInstrumentation().targetContext
        val root=Files.createTempDirectory(target.cacheDir.toPath(),"audio-checkpoint-owned-").toFile()
        val context=object:ContextWrapper(target) {
            override fun getFilesDir()=File(root,"files").also{it.mkdirs()}
            override fun getDatabasePath(name:String)=File(root,name)
        }
        val path=context.getDatabasePath("minha_estante_dbSQLite.db")
        val bytes=File(root,"synthetic.bin").also{it.writeBytes(ByteArray(100){i->i.toByte()})}
        val document=DigitalLibraryStoragePlugin.ReaderDocument(ParcelFileDescriptor.open(bytes,ParcelFileDescriptor.MODE_READ_ONLY)){}
        val opened=NativeReaderAccess.Opened(document,"Synthetic",100,"a".repeat(64),
            NativeReaderAccess.Identity("original",1,"synthetic-book","synthetic-audio","synthetic-token",1,"mp3","a".repeat(64)),path,"",null)
        try {
            SQLiteDatabase.openOrCreateDatabase(path,null).use{db->
                val asset=if(BackupAppPolicy.runtimeAssets(target.packageName))"backup-runtime-schema.sql" else "restore-synthetic-schema.sql"
                val ddl=target.assets.open(asset).bufferedReader().use{it.readText()}
                ddl.lineSequence().filter{!it.trimStart().startsWith("--")}.joinToString("\n").split(';').filter{it.isNotBlank()}.forEach{db.execSQL(it)}
                db.execSQL("INSERT INTO books (id,uuid,titulo,data_cadastro,data_atualizacao) VALUES (1,'synthetic-book','Synthetic',1,1)")
                db.execSQL("""INSERT INTO book_attachments (id,book_id,type,format,filename,size_bytes,storage_provider,storage_reference,checksum,created_at,updated_at)
                    VALUES ('synthetic-audio',1,'audiobook','mp3','synthetic.mp3',100,'saf_document','synthetic-token',?,1,1)""",arrayOf("a".repeat(64)))
                work(AudioCheckpointStore(context,opened),db,opened)
            }
        }finally{document.close();root.deleteRecursively()}
    }
    @Test fun checkpointsUseExistingSchemaAndRollbackTogetherOnRealAndroidSQLite()=fixture {store,db,_->
        assertEquals(0L,store.load());store.save(90_500,120_000,null);assertEquals(90_500L,store.load())
        assertEquals(0,db.rawQuery("SELECT count(*) FROM reading_sessions",null).use{it.moveToFirst();it.getInt(0)})
        db.execSQL("INSERT INTO reading_tracking (id,book_id,format,attachment_id,created_at,updated_at) VALUES ('synthetic-tracking',1,'audio','synthetic-audio',1,1)")
        store.save(95_000,120_000,null)
        assertEquals(95.0,db.rawQuery("SELECT current_value FROM reading_tracking",null).use{it.moveToFirst();it.getDouble(0)},0.001)
        db.execSQL("CREATE TRIGGER synthetic_audio_failure BEFORE UPDATE ON reading_tracking BEGIN SELECT RAISE(ABORT,'synthetic'); END")
        try{store.save(100_000,120_000,null);fail("Expected rollback")}catch(_:android.database.SQLException){}
        assertEquals(95_000L,store.load())
        db.execSQL("DROP TRIGGER synthetic_audio_failure")
        db.execSQL("UPDATE book_attachments SET updated_at=2 WHERE id='synthetic-audio'")
        try{store.save(110_000,120_000,null);fail("Expected stale revision refusal")}catch(_:IllegalStateException){}
        assertEquals("95.0",db.rawQuery("SELECT location FROM reader_positions",null).use{it.moveToFirst();it.getString(0)})
    }
    @Test fun extractorCloseAndSeekNeverCloseTheRootManagedDescriptor()=fixture {_,_,opened->
        val first=OwnedAudioDataSource(opened.document.descriptor,100)
        first.open(DataSpec.Builder().setUri("owned-audio://local/attachment").setPosition(10).setLength(20).build())
        val bytes=ByteArray(20);assertEquals(20,first.read(bytes,0,20));assertEquals(10,bytes[0].toInt());first.close()
        assertTrue(opened.document.descriptor.fileDescriptor.valid())
        val second=OwnedAudioDataSource(opened.document.descriptor,100)
        second.open(DataSpec.Builder().setUri("owned-audio://local/attachment").setPosition(5).setLength(1).build())
        assertEquals(1,second.read(bytes,0,1));assertEquals(5,bytes[0].toInt());second.close()
        assertTrue(opened.document.descriptor.fileDescriptor.valid())
    }
}
