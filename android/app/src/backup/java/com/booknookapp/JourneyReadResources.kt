package com.booknookapp

import java.io.Closeable
import java.io.FilterInputStream
import java.io.InputStream
import java.util.concurrent.ConcurrentHashMap

/** One cancellation owner can contain the index stream and current partition simultaneously. */
internal class JourneyReadResources(private val id:String,private val registry:ConcurrentHashMap<String,Closeable>):Closeable {
    @Volatile private var closing=false
    private val streams=ConcurrentHashMap.newKeySet<Closeable>()
    init {if(registry.putIfAbsent(id,this)!=null)throw StorageFailure("OPERATION_CONFLICT")}
    fun wrap(input:InputStream):InputStream {
        if(closing){input.close();throw StorageFailure("CANCELLED")}
        val tracked=object:FilterInputStream(input){private var closed=false;private var failed=false
            @Synchronized override fun close(){if(failed)throw StorageFailure("RECOVERY_REQUIRED");if(closed)return
                try{super.close()}catch(e:Exception){failed=true;throw e};closed=true;streams.remove(this)}
        };streams.add(tracked);return tracked
    }
    override fun close(){closing=true;var failed=false;for(stream in streams)try{stream.close()}catch(_:Exception){failed=true}
        if(failed||streams.isNotEmpty())throw StorageFailure("RECOVERY_REQUIRED")
        registry.remove(id,this)
    }
}
