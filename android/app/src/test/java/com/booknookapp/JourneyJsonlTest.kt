package com.booknookapp

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeNotNull
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.File
import java.nio.file.Files
import java.util.concurrent.ConcurrentHashMap
import java.io.Closeable

/** Real JVM files/UTF-8/streams; not SAF or Android SQLite. Optional TS fixture exercises both languages. */
class JourneyJsonlTest {
    private fun fixture():File {val path=System.getProperty("journey.fixture");assumeNotNull(path);return File(path!!)}
    private fun rejected(code:String,work:()->Unit){try{work();fail("Expected rejection")}catch(e:StorageFailure){assertEquals(code,e.code)}}
    private fun entry(i:Int)=JSONObject().put("uuid","10000000-0000-4000-8000-${i.toString().padStart(12,'0')}")
        .put("type","free").put("body","Sintético $i ação 🌳\nSegunda linha").put("createdAt",1).put("updatedAt",2)
        .put("isFavorite",false).put("tags",org.json.JSONArray()).put("openQuestion",false).put("homeEligible",false)
        .put("sourceAttribution",JSONObject.NULL).put("readingAnchor",JSONObject.NULL)
    @Test fun readsTypeScriptPartitionsAndItsVersionFourCompletionWithoutLosingUnicodeOrNumericIdentity(){
        val root=fixture();val descriptor=JSONObject(File(root,"descriptor.json").readText())
        JourneyJsonl.verify(descriptor,{File(root,it).inputStream()})
        var count=0;for((kind,row) in JourneyJsonl.rows(descriptor,{File(root,it).inputStream()})){
            count++;if(kind=="entries")assertTrue(row.getString("body").contains("🌳"))
        };assertEquals(7,count);HybridBackupMarker.verify(JSONObject(File(root,"completion.json").readText()))
    }
    @Test fun writesPartitionsAndCompletionThatTypeScriptCanVerify(){
        val root=fixture();val source=JSONObject(File(root,"descriptor.json").readText());val output=Files.createTempDirectory(root.toPath(),"native-").toFile();File(root,"native-root.txt").writeText(output.name)
        val result=JourneyJsonl.write(JourneyJsonl.rows(source,{File(root,it).inputStream()}),output)
        JourneyJsonl.verify(result,{JourneyJsonl.file(output,it).inputStream()})
        assertEquals(source.getString("contentSha256"),result.getString("contentSha256"))
        File(root,"native-descriptor.json").writeText(result.toString())
        val marker=JSONObject(File(root,"completion.json").readText()).put("journey",result);marker.put("setSha256",HybridBackupMarker.digest(marker))
        File(root,"native-completion.json").writeText(marker.toString());HybridBackupMarker.verify(marker)
    }
    @Test fun thousandsOfEntriesHaveNoRowQuotaAndCorruptionNeverValidates(){
        val root=Files.createTempDirectory("journey-jvm-").toFile()
        try{
            val descriptor=JourneyJsonl.write((1..5000).asSequence().map{"entries" to entry(it)},root)
            assertEquals(5000L,descriptor.getLong("entries"));assertTrue(descriptor.getLong("totalBytes")>1024*1024)
            JourneyJsonl.verify(descriptor,{JourneyJsonl.file(root,it).inputStream()})
            val part=JourneyJsonl.file(root,JourneyJsonl.path("entries",1));part.appendText("modified\n")
            rejected("INTEGRITY_MISMATCH"){JourneyJsonl.verify(descriptor,{JourneyJsonl.file(root,it).inputStream()})}
        }finally{root.deleteRecursively()}
    }
    @Test fun emptyJourneyHasAnExplicitIndexAndCancellationDoesNotReturnACompletedDescriptor(){
        val root=Files.createTempDirectory("journey-empty-").toFile();val cancelled=Files.createTempDirectory("journey-cancel-").toFile()
        try{
            val empty=JourneyJsonl.write(emptySequence(),root);assertEquals(0L,empty.getLong("parts"));assertTrue(JourneyJsonl.file(root,JourneyJsonl.INDEX).isFile)
            JourneyJsonl.verify(empty,{JourneyJsonl.file(root,it).inputStream()})
            var checks=0;rejected("CANCELLED"){JourneyJsonl.write((1..100).asSequence().map{"entries" to entry(it)},cancelled,{if(++checks==10)throw StorageFailure("CANCELLED")})}
            assertFalse(File(cancelled,"backup-completo.json").exists())
        }finally{root.deleteRecursively();cancelled.deleteRecursively()}
    }
    @Test fun longReflectionsCanExceedThePartitionTargetAndOldMediaByteCeilingIsNotA_JourneyQuota(){
        val root=Files.createTempDirectory("journey-long-").toFile()
        try{
            val row=entry(1).put("body","Reflexão 🌳\n".repeat(120000));val descriptor=JourneyJsonl.write(sequenceOf("entries" to row),root)
            assertEquals(1L,descriptor.getLong("parts"));assertTrue(descriptor.getLong("totalBytes")>1024*1024)
            JourneyJsonl.verify(descriptor,{JourneyJsonl.file(root,it).inputStream()})
            rejected("INTEGRITY_MISMATCH"){JourneyJsonl.copy(ByteArrayInputStream(byteArrayOf(1)),null,HybridBackupStreams.ENTRY+1,"0".repeat(64))}
        }finally{root.deleteRecursively()}
    }
    @Test fun invalidRecordOrDuplicateIdentityDoesNotProduceACompleteSnapshot(){
        val invalid=Files.createTempDirectory("journey-invalid-").toFile();val duplicate=Files.createTempDirectory("journey-duplicate-").toFile()
        try{
            rejected("INVALID_REFERENCE"){JourneyJsonl.write(sequenceOf("entries" to entry(1).put("type","unknown")),invalid)}
            rejected("DUPLICATE_ENTRY"){JourneyJsonl.write(sequenceOf("entries" to entry(1),"entries" to entry(1)),duplicate)}
            assertFalse(File(invalid,"backup-completo.json").exists());assertFalse(File(duplicate,"backup-completo.json").exists())
        }finally{invalid.deleteRecursively();duplicate.deleteRecursively()}
    }
    @Test fun nestedIndexAndPartitionResourcesDrainTogetherAndFailedCloseNeverAcknowledgesRelease(){
        val registry=ConcurrentHashMap<String,Closeable>();val group=JourneyReadResources("synthetic",registry)
        val first=group.wrap(ByteArrayInputStream(byteArrayOf(1)));group.wrap(ByteArrayInputStream(byteArrayOf(2)));first.close();assertTrue(registry.isNotEmpty());group.close();assertTrue(registry.isEmpty())
        val failed=JourneyReadResources("failed",registry);var attempts=0
        failed.wrap(object:ByteArrayInputStream(byteArrayOf(1)){override fun close(){attempts++;if(attempts==1)throw java.io.IOException("Synthetic close failure")}})
        repeat(2){rejected("RECOVERY_REQUIRED"){failed.close()}};assertEquals(1,attempts);assertSame(failed,registry["failed"])
    }
}
