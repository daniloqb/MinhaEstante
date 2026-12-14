package com.booknookapp

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.util.UUID

/** Real Android SQLite inside com.booknookapp.restoretest. It never opens the DEV or production database. */
@RunWith(AndroidJUnit4::class)
class BackupRestoreDatabaseInstrumentedTest {
    private val context get() = ApplicationProvider.getApplicationContext<android.content.Context>()
    @Test fun preparesExactSchemaReopensAndRollsBackReceiptWithDomain() {
        assertEquals("com.booknookapp.restoretest",context.packageName)
        val target=UUID.randomUUID().toString()
        BackupRestoreDatabase.prepare(context,target,true)
        BackupRestoreDatabase.prepare(context,target,false)
        val name=BackupRestoreDatabase.name(target)+"SQLite.db"
        context.openOrCreateDatabase(name,android.content.Context.MODE_PRIVATE,null).use {db->
            BackupRestoreDatabase.validate(db)
            db.beginTransaction()
            try {
                db.execSQL("INSERT INTO books (uuid,titulo,data_cadastro,data_atualizacao) VALUES ('instrumented','Synthetic',1,2)")
                db.execSQL("INSERT INTO restore_commit_receipts (operation_id,receipt_json) VALUES ('restore-instrumented','{}')")
                // Deliberately no setTransactionSuccessful.
            } finally { db.endTransaction() }
            assertEquals(0,db.rawQuery("SELECT COUNT(*) FROM books",null).use{it.moveToFirst();it.getInt(0)})
            assertEquals(0,db.rawQuery("SELECT COUNT(*) FROM restore_commit_receipts",null).use{it.moveToFirst();it.getInt(0)})
        }
    }
    @Test fun malformedExistingReceiptSchemaIsRejectedWithoutRepair() {
        assertEquals("com.booknookapp.restoretest",context.packageName)
        val target=UUID.randomUUID().toString()
        val name=BackupRestoreDatabase.name(target)+"SQLite.db"
        context.openOrCreateDatabase(name,android.content.Context.MODE_PRIVATE,null).use {db->
            db.execSQL("CREATE TABLE restore_commit_receipts (operation_id INTEGER PRIMARY KEY, receipt_json TEXT)")
        }
        try { BackupRestoreDatabase.prepare(context,target,false);fail() }
        catch(error:StorageFailure){assertEquals("ATOMIC_MARKER_UNAVAILABLE",error.code)}
        context.openOrCreateDatabase(name,android.content.Context.MODE_PRIVATE,null).use {db->
            val columns=db.rawQuery("PRAGMA table_info(restore_commit_receipts)",null).use{c->mutableListOf<String>().also{while(c.moveToNext())it.add(c.getString(2))}}
            assertEquals(listOf("INTEGER","TEXT"),columns)
        }
    }
}
