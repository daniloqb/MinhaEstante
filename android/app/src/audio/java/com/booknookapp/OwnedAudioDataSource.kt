package com.booknookapp

import android.net.Uri
import android.os.ParcelFileDescriptor
import android.system.Os
import android.system.OsConstants
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.BaseDataSource
import androidx.media3.datasource.DataSpec
import java.io.EOFException
import java.io.IOException

/** Every extractor open/seek owns a duplicate, never the catalog lease's root descriptor.
 * No network fallback, whole-file copy, path or URI supplied by the interface. */
@UnstableApi
internal class OwnedAudioDataSource(private val root:ParcelFileDescriptor,private val size:Long):BaseDataSource(false) {
    private var input:ParcelFileDescriptor.AutoCloseInputStream?=null
    private var remaining=0L
    private var uri:Uri?=null
    private var opened=false
    override fun open(spec:DataSpec):Long {
        transferInitializing(spec)
        if(spec.position<0 || spec.position>size)throw EOFException("AUDIO_POSITION_OUT_OF_RANGE")
        val duplicate=ParcelFileDescriptor.dup(root.fileDescriptor)
        try {
            Os.lseek(duplicate.fileDescriptor,spec.position,OsConstants.SEEK_SET)
            input=ParcelFileDescriptor.AutoCloseInputStream(duplicate)
            remaining=if(spec.length==C.LENGTH_UNSET.toLong())size-spec.position else minOf(size-spec.position,spec.length)
            uri=spec.uri;opened=true;transferStarted(spec)
            return remaining
        }catch(e:Exception){duplicate.close();throw IOException("AUDIO_ACCESS_FAILED",e)}
    }
    override fun read(buffer:ByteArray,offset:Int,length:Int):Int {
        if(length==0)return 0
        if(remaining==0L)return C.RESULT_END_OF_INPUT
        val count=input?.read(buffer,offset,minOf(length.toLong(),remaining).toInt())?:throw IOException("AUDIO_CLOSED")
        if(count<0)throw EOFException("AUDIO_TRUNCATED")
        remaining-=count;bytesTransferred(count);return count
    }
    override fun getUri():Uri?=uri
    override fun close() {try{input?.close()}finally{input=null;uri=null;if(opened){opened=false;transferEnded()}}}
}
