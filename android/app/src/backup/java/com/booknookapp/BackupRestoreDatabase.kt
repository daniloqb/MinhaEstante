package com.booknookapp

import android.content.Context
import android.database.sqlite.SQLiteDatabase

/** Initialization of a NEW isolated database only. Schema comes from the existing TS constants at build time. */
internal object BackupRestoreDatabase {
    fun name(target:String, isolatedDev:Boolean = false):String {
        if(!target.matches(Regex("[a-f0-9-]{36}")))throw StorageFailure("INVALID_REFERENCE")
        return (if(isolatedDev) "restore_dev_46_" else "restore_synthetic_43b1_")+target.replace("-","")
    }
    fun validate(db:SQLiteDatabase) {
        val columns=mutableListOf<List<String>>()
        db.rawQuery("PRAGMA table_info(restore_commit_receipts)",null).use {c->while(c.moveToNext())
            columns.add(listOf(c.getString(1),c.getString(2).uppercase(),c.getInt(3).toString(),c.getInt(5).toString()))}
        if(columns!=listOf(listOf("operation_id","TEXT","1","1"),listOf("receipt_json","TEXT","1","0")))throw StorageFailure("ATOMIC_MARKER_UNAVAILABLE")
    }
    private fun applySchema(context:Context,db:SQLiteDatabase,journey:Boolean=true) {
        val schema=context.assets.open(if(BackupAppPolicy.runtimeAssets(context.packageName)) "backup-runtime-schema.sql" else "restore-synthetic-schema.sql")
            .bufferedReader().use{it.readText()}
        schema.lineSequence().filter{!it.trimStart().startsWith("--")}.joinToString("\n").split(';').filter{it.isNotBlank()}.forEach{db.execSQL(it)}
        if(journey) {
            val migration=context.assets.open("journey-v3.sql").bufferedReader().use{it.readText()}
            migration.lineSequence().filter{!it.trimStart().startsWith("--")}.joinToString("\n").split(';').filter{it.isNotBlank()}.forEach{db.execSQL(it)}
            for(version in 1..3)db.execSQL("INSERT OR IGNORE INTO schema_migrations(version,applied_at) VALUES (?,?)",arrayOf<Any>(version,System.currentTimeMillis()))
        }
    }
    /** Compare required schema/constraints with the SAME generated DDL used for restore.
     * The reference is transient in-memory SQLite, never another on-disk catalog. */
    fun validateCompatible(context:Context,db:SQLiteDatabase,restored:Boolean=true) {
        fun pragma(database:SQLiteDatabase,sql:String):List<String> = database.rawQuery(sql,null).use { c ->
            val rows=mutableListOf<String>();while(c.moveToNext())rows.add((0 until c.columnCount).joinToString("|"){c.getString(it)?:"NULL"});rows
        }
        SQLiteDatabase.create(null).use { expected ->
            val journey=db.rawQuery("SELECT name FROM sqlite_master WHERE type='table' AND name='personal_entries'",null).use{it.moveToFirst()}
            if(db.version==3 && !journey)throw StorageFailure("SCHEMA_INCOMPATIBLE")
            applySchema(context,expected,journey)
            val omittedExists=db.rawQuery("SELECT name FROM sqlite_master WHERE type='table' AND name='backup_omitted_media'",null).use{it.moveToFirst()}
            val trackingExists=db.rawQuery("SELECT name FROM sqlite_master WHERE type='table' AND name='reading_tracking'",null).use{it.moveToFirst()}
            val tables=(if(journey)listOf("personal_entries","entry_books","entry_links") else emptyList())+(if(omittedExists)listOf("backup_omitted_media") else emptyList())+(if(trackingExists)listOf("reading_tracking") else emptyList())+listOf("books","book_attachments","reader_positions","reading_sessions","reading_progress","schema_migrations") + if(restored) listOf("restore_commit_receipts") else emptyList()
            for(table in tables) {
                for(kind in listOf("table_info","foreign_key_list")) {
                    fun normalized(rows:List<String>)=if(!restored && kind=="table_info") rows.map{it.substringAfter('|')}.sorted() else rows
                    if(normalized(pragma(db,"PRAGMA $kind($table)"))!=normalized(pragma(expected,"PRAGMA $kind($table)")))throw StorageFailure("SCHEMA_INCOMPATIBLE")
                }
                val indices=pragma(expected,"PRAGMA index_list($table)").map{it.split('|')[1]}
                for(index in indices) {
                    if(pragma(db,"PRAGMA index_info($index)")!=pragma(expected,"PRAGMA index_info($index)"))throw StorageFailure("SCHEMA_INCOMPATIBLE")
                    val actual=db.rawQuery("SELECT sql FROM sqlite_master WHERE type='index' AND name=?",arrayOf(index)).use { c -> if(c.moveToFirst())c.getString(0) else "missing" }
                    val wanted=expected.rawQuery("SELECT sql FROM sqlite_master WHERE type='index' AND name=?",arrayOf(index)).use { c -> c.moveToFirst();c.getString(0) }
                    if(actual!=wanted)throw StorageFailure("SCHEMA_INCOMPATIBLE")
                }
            }
        }
    }
    /** Only for a catalog born under a durable empty-creation intent. Crash before the schema
     * transaction can leave an empty SQLite file; an existing user table is never repaired. */
    @Synchronized fun prepareEmptyCreation(context:Context,target:String) {
        val path=context.getDatabasePath(IsolatedRestoreEnvironment.database(context,target)+"SQLite.db")
        if(path.canonicalFile!=java.io.File(java.io.File(context.applicationInfo.dataDir).canonicalFile,"databases/${path.name}"))throw StorageFailure("OWNERSHIP_MISMATCH")
        if(!path.exists()) {prepare(context,target,true);return}
        SQLiteDatabase.openDatabase(path.path,null,SQLiteDatabase.OPEN_READWRITE).use {db->
            val tables=db.rawQuery("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",null).use{it.moveToFirst()}
            if(tables) {validate(db);validateCompatible(context,db);return}
            db.setForeignKeyConstraintsEnabled(true);db.beginTransaction()
            try{applySchema(context,db);db.version=3;validate(db);db.setTransactionSuccessful()}finally{db.endTransaction()}
        }
    }
    @Synchronized fun prepare(context:Context,target:String,newTarget:Boolean) {
        IsolatedRestoreEnvironment.assert(context)
        val path=context.getDatabasePath(IsolatedRestoreEnvironment.database(context,target)+"SQLite.db")
        if(newTarget && path.exists() || !newTarget && !path.exists())throw StorageFailure("ISOLATION_REQUIRED")
        if(newTarget) {
            context.openOrCreateDatabase(path.name,Context.MODE_PRIVATE,null).use {db->
                db.setForeignKeyConstraintsEnabled(true)
                db.beginTransaction()
                try {
                    applySchema(context,db)
                    db.version=3
                    validate(db);db.setTransactionSuccessful()
                }finally{db.endTransaction()}
            }
        } else SQLiteDatabase.openDatabase(path.path,null,SQLiteDatabase.OPEN_READONLY).use(::validate)
    }
}
