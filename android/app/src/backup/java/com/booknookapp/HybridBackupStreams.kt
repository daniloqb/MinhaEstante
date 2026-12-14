package com.booknookapp

import java.io.InputStream
import java.io.OutputStream
import java.io.Closeable
import java.io.FilterInputStream
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

/** Shared bounded external transfer/readback. No paths, database, journal or SAF authority. */
internal object HybridBackupStreams {
    const val ENTRY=8L*1024*1024*1024
    const val TOTAL=64L*1024*1024*1024
    const val BUFFER=65536
    data class Digest(val size:Long,val sha256:String)
    /** Use the inspection plugin's existing cancellation registry; never leave a closed stream blocking cleanup. */
    fun tracked(input:InputStream,id:String,registry:ConcurrentHashMap<String,Closeable>):InputStream {
        val stream=object:FilterInputStream(input){
            private var closed=false
            private var closeFailed=false
            @Synchronized override fun close(){
                if(closeFailed)throw StorageFailure("RECOVERY_REQUIRED")
                if(closed)return
                try{super.close()}catch(e:Exception){closeFailed=true;throw e}
                closed=true;registry.remove(id,this)
            }
        }
        if(registry.putIfAbsent(id,stream)!=null){input.close();throw StorageFailure("OPERATION_CONFLICT")}
        return stream
    }
    fun copy(input:InputStream,output:OutputStream?,expected:Long,hash:String?=null,stop:()->Boolean={false},progress:(Long)->Unit={}):Digest {
        if(expected !in 1..ENTRY)throw StorageFailure("LIMIT_EXCEEDED")
        val started=System.nanoTime();val sha=MessageDigest.getInstance("SHA-256");val buffer=ByteArray(BUFFER);var count=0L
        while(true){if(System.nanoTime()-started>24L*60*60*1_000_000_000)throw StorageFailure("LIMIT_EXCEEDED");if(stop())throw StorageFailure("OPERATION_CANCELLED")
            val n=input.read(buffer,0,minOf(buffer.size.toLong(),expected-count+1).toInt());if(n<0)break;if(n==0)continue
            count+=n;if(count>expected)throw StorageFailure("INTEGRITY_MISMATCH")
            sha.update(buffer,0,n);output?.write(buffer,0,n);progress(count)
        }
        val digest=sha.digest().joinToString(""){"%02x".format(it)}
        if(count!=expected || hash!=null&&digest!=hash)throw StorageFailure("INTEGRITY_MISMATCH")
        return Digest(count,digest)
    }
    fun path(value:String)=value.length<=256 && value.matches(Regex("[a-zA-Z0-9_./-]+")) && !value.contains("..")
        && value.split('/').size<=3 && value.split('/').none{it.isEmpty()||it=="."}
}
