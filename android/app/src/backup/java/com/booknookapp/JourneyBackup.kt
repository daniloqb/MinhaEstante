package com.booknookapp

import android.database.sqlite.SQLiteDatabase
import org.json.JSONObject
import org.json.JSONArray
import java.io.File

/** Existing catalog is authoritative. No migration, user row write or persistent mirror. */
internal object JourneyBackup {
    private fun text(db:SQLiteDatabase,uuid:String,column:String,check:()->Unit):String? {
        JourneyJsonl.demand(column in setOf("body","tags_json","source_attribution_json","reading_anchor_json"),"INVALID_REFERENCE")
        db.rawQuery("SELECT instr($column,char(0)) FROM personal_entries WHERE uuid=?",arrayOf(uuid)).use{c->JourneyJsonl.demand(c.moveToFirst()&&(c.isNull(0)||c.getLong(0)==0L),"INVALID_REFERENCE")}
        val result=StringBuilder();var offset=1L
        while(true){check()
            val value=db.rawQuery("SELECT substr($column, ?, 32768) FROM personal_entries WHERE uuid = ?",arrayOf(offset.toString(),uuid)).use{c->
                JourneyJsonl.demand(c.moveToFirst(),"INVALID_REFERENCE");if(c.isNull(0))null else c.getString(0)
            }?:return null
            if(value.isEmpty())return result.toString();result.append(value);val count=value.codePointCount(0,value.length);if(count<32768)return result.toString();offset+=count
        }
    }
    fun rows(db:SQLiteDatabase,check:()->Unit={}):Sequence<Pair<String,JSONObject>> = sequence {
        if(!db.rawQuery("SELECT name FROM sqlite_master WHERE type='table' AND name='personal_entries'",null).use{it.moveToFirst()})return@sequence
        for((table,kind) in listOf("personal_entries" to "entries","entry_books" to "entryBooks","entry_links" to "entryLinks")){
            val columns=if(kind=="entries")"uuid,type,created_at,updated_at,is_favorite,open_question,home_eligible" else "*"
            db.rawQuery("SELECT $columns FROM $table ORDER BY uuid",null).use {c->while(c.moveToNext()){
                fun s(key:String)=c.getString(c.getColumnIndexOrThrow(key))
                fun n(key:String)=c.getLong(c.getColumnIndexOrThrow(key))
                fun content(key:String)=text(db,s("uuid"),key,check)
                fun json(key:String):Any=content(key)?.let{JSONObject(it)}?:JSONObject.NULL
                val r=JSONObject().put("uuid",s("uuid"))
                when(kind){
                    "entries"->r.put("type",s("type")).put("body",content("body")).put("createdAt",n("created_at")).put("updatedAt",n("updated_at"))
                        .put("isFavorite",n("is_favorite")==1L).put("tags",JSONArray(content("tags_json"))).put("openQuestion",n("open_question")==1L).put("homeEligible",n("home_eligible")==1L)
                        .put("sourceAttribution",json("source_attribution_json")).put("readingAnchor",json("reading_anchor_json"))
                    "entryBooks"->r.put("entryUuid",s("entry_uuid")).put("bookUuid",s("book_uuid")).put("isPrimary",n("is_primary")==1L).put("createdAt",n("created_at"))
                    else->r.put("sourceUuid",s("source_uuid")).put("targetUuid",s("target_uuid")).put("relation",s("relation")).put("createdAt",n("created_at"))
                }
                yield(kind to r)
            }}
        }
    }
    fun summary(db:SQLiteDatabase,check:()->Unit={}):JSONObject {val f=JourneyJsonl.Fingerprint();for((k,r) in rows(db,check)){check();f.add(k,r)};return f.finish()}
    fun snapshot(database:File,root:File,check:()->Unit):JSONObject = SQLiteDatabase.openDatabase(database.path,null,SQLiteDatabase.OPEN_READONLY).use {db->
        db.beginTransactionNonExclusive()
        try{JourneyJsonl.write(rows(db,check),root,check)}finally{db.endTransaction()}
    }
    fun fingerprint(database:File,check:()->Unit):JSONObject = SQLiteDatabase.openDatabase(database.path,null,SQLiteDatabase.OPEN_READONLY).use{db->
        db.beginTransactionNonExclusive();try{summary(db,check)}finally{db.endTransaction()}
    }
}
