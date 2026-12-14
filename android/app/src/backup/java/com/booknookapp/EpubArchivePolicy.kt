package com.booknookapp

internal object EpubArchivePolicy {
    const val ZIP_LIMIT=64L*1024*1024
    const val ENTRY_LIMIT=16L*1024*1024
    const val TOTAL_LIMIT=128L*1024*1024
    fun path(name:String):Boolean = name.isNotEmpty() && name.length<=1024 && !name.startsWith('/') &&
        !name.contains('\\') && !name.contains('%') && !name.contains(':') && name.none { it.code<32 || it.code==127 } &&
        name.split('/').let { parts->parts.size<=16 && parts.all { it.isNotEmpty() && it!="." && it!=".." } }
    fun entry(size:Long,compressed:Long)=size in 0..ENTRY_LIMIT && compressed>=0 && size<=200L*maxOf(1,compressed)
}
