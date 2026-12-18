package com.booknookapp

import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.File
import java.io.Closeable
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/** Real JVM streams/ZIP codec, no Android provider, SQLite plugin or personal fixture. */
class HybridBackupStreamsTest {
    @Test fun inspectionCancellationClosesABlockedInputBeforeReleasingItsRegistryEntry(){
        val registry=ConcurrentHashMap<String,Closeable>();val entered=CountDownLatch(1);val closed=CountDownLatch(1)
        val input=object:InputStream(){
            override fun read():Int{entered.countDown();if(!closed.await(5,TimeUnit.SECONDS))throw java.io.IOException("not closed");return -1}
            override fun close(){closed.countDown()}
        }
        val stream=HybridBackupStreams.tracked(input,"inspection-synthetic",registry)
        val read=java.util.concurrent.FutureTask<Int>{stream.read()};val worker=Thread(read);worker.start()
        try {
            assertTrue(entered.await(5,TimeUnit.SECONDS));assertTrue(registry.isNotEmpty())
            registry.getValue("inspection-synthetic").close()
            assertEquals(-1,read.get(5,TimeUnit.SECONDS));assertTrue(registry.isEmpty())
            repeat(2){HybridBackupStreams.tracked(ByteArrayInputStream(byteArrayOf(1)),"inspection-synthetic",registry).use{assertEquals(1,it.read())}}
            assertTrue(registry.isEmpty())
        }finally{closed.countDown();worker.join(5000)}
    }
    @Test fun uncertainCloseDoesNotAcknowledgeReleaseOrReplaceTheActiveInput(){
        val registry=ConcurrentHashMap<String,Closeable>()
        var closeCalls=0
        val first=HybridBackupStreams.tracked(object:ByteArrayInputStream(byteArrayOf(1)){
            // Some provider streams mark themselves closed before a failing close returns.
            override fun close(){if(++closeCalls==1)throw java.io.IOException("synthetic close failure")}
        },"inspection-synthetic",registry)
        try{first.close();fail("accepted failed close")}catch(_:java.io.IOException){}
        assertSame(first,registry["inspection-synthetic"])
        try{first.close();fail("acknowledged an uncertain earlier close")}catch(_:Exception){}
        assertSame(first,registry["inspection-synthetic"]);assertEquals(1,closeCalls)
        var otherClosed=false
        try{HybridBackupStreams.tracked(object:ByteArrayInputStream(byteArrayOf(2)){override fun close(){otherClosed=true}},"inspection-synthetic",registry);fail("replaced active stream")}
        catch(e:StorageFailure){assertEquals("OPERATION_CONFLICT",e.code)}
        assertTrue(otherClosed);assertSame(first,registry["inspection-synthetic"])
    }
    @Test fun transferAndReadbackAreBoundedAndRejectMutationOrCancellation(){
        val bytes=ByteArray(170001){(it%251).toByte()};val out=ByteArrayOutputStream()
        val digest=HybridBackupStreams.copy(ByteArrayInputStream(bytes),out,bytes.size.toLong())
        assertArrayEquals(bytes,out.toByteArray())
        assertEquals(digest,HybridBackupStreams.copy(ByteArrayInputStream(out.toByteArray()),null,bytes.size.toLong(),digest.sha256))
        for(input in listOf(bytes.copyOf(bytes.size-1),bytes+byteArrayOf(1),bytes.copyOf().also{it[0]=99})){
            try{HybridBackupStreams.copy(ByteArrayInputStream(input),null,bytes.size.toLong(),digest.sha256);fail("accepted changed bytes")}catch(e:StorageFailure){assertEquals("INTEGRITY_MISMATCH",e.code)}
        }
        try{HybridBackupStreams.copy(ByteArrayInputStream(bytes),out,bytes.size.toLong(),stop={true});fail("accepted cancellation")}catch(e:StorageFailure){assertEquals("OPERATION_CANCELLED",e.code)}
        assertFalse(HybridBackupStreams.path("../other"));assertFalse(HybridBackupStreams.path("arquivos/ebooks/%2e%2e.pdf"));assertFalse(HybridBackupStreams.path("/absolute"))
    }
    @Test fun externalStreamCanExceedPreviousGlobalCeilingWithoutAllocatingTheFile(){
        var remaining=102L*1024*1024;val size=remaining;var largest=0
        val input=object:InputStream(){override fun read():Int=error("bulk reads required")
            override fun read(b:ByteArray,off:Int,len:Int):Int{largest=maxOf(largest,len);if(remaining==0L)return -1
                val n=minOf(remaining,len.toLong()).toInt();java.util.Arrays.fill(b,off,off+n,7.toByte());remaining-=n;return n}}
        val digest=HybridBackupStreams.copy(input,null,size)
        assertEquals(size,digest.size);assertTrue(largest<=65536);assertEquals(64,digest.sha256.length)
        assertEquals(8L*1024*1024*1024,HybridBackupStreams.ENTRY)
    }
    @Test fun existingNativeZipInspectorReadsOnlyStructuredDataAndCoversWithoutRewritingTheNewVersion(){
        val file=File.createTempFile("hybrid-synthetic-",".zip")
        try{
            ZipOutputStream(file.outputStream()).use{z->for((name,text) in mapOf("manifest.json" to "{\"format\":\"minhaestante-backup\",\"formatVersion\":3}","books.json" to "[]","reading.json" to "{\"tracking\":[]}")){
                z.putNextEntry(ZipEntry(name));z.write(text.toByteArray());z.closeEntry()}}
            val observed=BackupRestoreInspection.inspect(file,true)
            assertTrue(observed.complete);assertEquals(3,observed.entries.size);assertTrue(observed.json.getValue("manifest.json").contains("\"formatVersion\":3"))
            assertEquals(file.length(),observed.zipBytes)
        }finally{file.delete()}
    }
}
