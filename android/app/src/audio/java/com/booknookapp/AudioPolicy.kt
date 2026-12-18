package com.booknookapp

/** Pure rules; engine state and confirmed database state are deliberately separate. */
internal object AudioPolicy {
    val speeds=setOf(.75f,1f,1.25f,1.5f,1.75f,2f)
    const val CHECKPOINT_MS=10_000L
    fun enabled(capability:Boolean,pkg:String)=capability && pkg in setOf("com.booknookapp","com.booknookapp.dev","com.booknookapp.homolog")
    fun position(ms:Long,duration:Long?)=ms.coerceAtLeast(0).let{if(duration!=null && duration>0)it.coerceAtMost(duration) else it}
    fun skip(ms:Long,delta:Long,duration:Long?)=position(ms+delta.coerceIn(-15_000,15_000),duration)
    fun sleep(minutes:Int)=minutes in setOf(0,15,30,45,60)
}

/** Existing schema only. Separate INSERT/UPDATE supports SQLite on API 24 (no UPSERT requirement). */
internal object AudioCheckpointSql {
    const val INSERT_POSITION="""INSERT OR IGNORE INTO reader_positions (id,attachment_id,location_type,location,updated_at) VALUES (?,?,'audio_seconds',?,?);"""
    const val UPDATE_POSITION="""UPDATE reader_positions SET location_type='audio_seconds',location=?,updated_at=? WHERE attachment_id=?;"""
    const val UPDATE_TRACKING="""UPDATE reading_tracking SET current_value=?,total_value=?,chapter=?,updated_at=? WHERE book_id=? AND attachment_id=? AND format='audio';"""
}
