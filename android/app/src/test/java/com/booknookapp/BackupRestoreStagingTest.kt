package com.booknookapp

import org.junit.Test
import org.junit.Assert.*
import java.io.*
import java.nio.file.Files
import java.util.zip.ZipFile

/** Real JVM streams/files; destination backend is a filesystem double, NOT Android SAF. */
class BackupRestoreStagingTest {
    @Test fun representativeArchiveStreamsThroughNativeWriterAndInspector() {
        val path=System.getenv("BACKUP_HOMOLOGATION_FIXTURE")
        org.junit.Assume.assumeTrue("Requires the single synthetic 5.0B fixture",path!=null)
        require(path=="/tmp/minhaestante50b-automated/B-current-v2.zip")
        val source=File(path!!)
        val inspected=BackupRestoreInspection.inspect(source)
        assertTrue(source.length()>20L*1024*1024)
        assertTrue(inspected.central.size>16)
        assertTrue(inspected.central.size<=BackupCapacity.ENTRIES)
        val output=File(source.parentFile,"native-roundtrip-v2.zip")
        ZipFile(source).use { zip ->
            var largest=0
            val sources=zip.entries().toList().map { entry -> BackupZipProof.Source(entry.name) {
                object:FilterInputStream(zip.getInputStream(entry)) {
                    override fun read(b:ByteArray,off:Int,len:Int):Int {largest=maxOf(largest,len);return `in`.read(b,off,len)}
                }
            } }
            val result=BackupZipProof.write(sources,output.outputStream())
            assertTrue(largest<=65536);assertTrue(result.inputBytes<=BackupCapacity.TOTAL)
        }
        assertEquals(inspected.entries.sortedBy{it.path},BackupRestoreInspection.inspect(output).entries.sortedBy{it.path})
        val root=Files.createTempDirectory("homologation-staging-synthetic-").toFile()
        try {
            val cache=BackupRestoreInspection.cache({output.inputStream()},File(root,"cache"),output.length(),Long.MAX_VALUE)
            val journal=ImportJournal(Metadata(File(root,"journal")));val backend=Backend(File(root,"managed"))
            val staging=BackupRestoreStaging(journal,backend)
            val media=inspected.entries.filter{it.path.startsWith("media/")}
            for(e in media) {
                val format=e.path.substringAfterLast('.')
                val row=staging.stage(cache,java.util.UUID.randomUUID().toString(),"isolated-tree",
                    BackupRestoreStaging.Entry(e.path,e.size,e.sha256,format,if(format=="mp3")"audiobook" else "ebook"),{true})
                assertEquals("FILE_READY",row.stage);assertEquals(e.sha256,row.hash)
                assertEquals(e.sha256,DigitalStorageEngine(journal,backend).verify(row.token).sha256)
            }
            val covers=BackupRestoreCovers(root)
            for(e in inspected.entries.filter{it.path.startsWith("covers/")}) {
                val id=java.util.UUID.randomUUID().toString();val format=e.path.substringAfterLast('.')
                covers.stage(cache,id,e.path,format,e.size,e.sha256,{true},{false});covers.verify(id,format,e.size,e.sha256)
            }
            assertEquals(media.size,backend.creates);assertTrue(backend.largest<=65536)
            assertTrue(media.sumOf{it.size}>8L*1024*1024)
        } finally {root.deleteRecursively()}
    }

    private class Metadata(private val root:File):MetadataFiles {
        override fun read(key:String)=File(root,key).takeIf{it.exists()}?.readBytes()
        override fun keys()=root.listFiles()?.map{it.name}?:emptyList()
        override fun write(key:String,bytes:ByteArray){root.mkdirs();FileOutputStream(File(root,key)).use{it.write(bytes);it.fd.sync()}}
    }
    private class Backend(private val root:File):DigitalStorageBackend {
        var creates=0;var largest=0;var badReadback=false;var failWrite=false
        override fun assertTree(tree:String,write:Boolean){}
        override fun source(spec:ImportSpec):InputStream=throw AssertionError("ZIP source must override this")
        override fun parent(tree:String,category:String):String{root.mkdirs();return root.path}
        override fun create(tree:String,parent:String,filename:String,mime:String):String{creates++;return File(parent,filename).also{assertTrue(it.createNewFile())}.path}
        override fun read(tree:String,uri:String):InputStream=if(badReadback)ByteArrayInputStream("wrong".toByteArray())else File(uri).inputStream()
        override fun write(tree:String,uri:String):OutputStream=object:FilterOutputStream(File(uri).outputStream()) {
            override fun write(b:ByteArray,off:Int,len:Int){largest=maxOf(largest,len);if(failWrite)throw IOException("synthetic");out.write(b,off,len)}
        }
        override fun delete(tree:String,uri:String)=throw AssertionError("Deletion forbidden")
    }
    private fun run(work:(BackupRestoreInspection.Cached,BackupRestoreStaging.Entry,ImportJournal,Backend)->Unit) {
        val root=Files.createTempDirectory("restore-staging-synthetic-").toFile()
        try {
            val zip=File(root,"source.zip")
            val pdf="%PDF-1.4\n"+"synthetic\n".repeat(20000)+"%%EOF"
            BackupZipProof.write(listOf(BackupZipProof.Source("manifest.json"){ByteArrayInputStream("{}".toByteArray())},
                BackupZipProof.Source("media/ebooks/synthetic.pdf"){ByteArrayInputStream(pdf.toByteArray())}),zip.outputStream(),true)
            val cached=BackupRestoreInspection.cache({zip.inputStream()},File(root,"cache"),zip.length(),Long.MAX_VALUE)
            val observed=BackupRestoreInspection.inspect(cached.file).entries.first{it.path.endsWith(".pdf")}
            work(cached,BackupRestoreStaging.Entry(observed.path,observed.size,observed.sha256,"pdf","ebook"),ImportJournal(Metadata(File(root,"journal"))),Backend(File(root,"managed")))
        }finally{root.deleteRecursively()}
    }
    @Test fun copiesZipFileEntryThroughExistingEngineAndReverifiesOnRetry()=run{cache,entry,journal,backend->
        val staging=BackupRestoreStaging(journal,backend)
        val result=staging.stage(cache,"synthetic-operation","tree",entry,{true})
        assertEquals("FILE_READY",result.stage);assertEquals(entry.sha256,result.hash);assertEquals(entry.size,result.size)
        assertEquals(1,backend.creates);assertTrue(backend.largest<=65536)
        assertEquals(result.token,staging.stage(cache,"synthetic-operation","tree",entry,{true}).token);assertEquals(1,backend.creates)
    }
    @Test fun rejectsMissingDurableIntentBeforePhysicalCreation()=run{cache,entry,journal,backend->
        try{BackupRestoreStaging(journal,backend).stage(cache,"synthetic-operation","tree",entry,{false});fail()}catch(e:StorageFailure){assertEquals("RECOVERY_REQUIRED",e.code)}
        assertEquals(0,backend.creates)
    }
    @Test fun rejectsChangedSourceOrWrongManifestHashBeforeCreatingMedia()=run{cache,entry,journal,backend->
        try{BackupRestoreStaging(journal,backend).stage(cache,"synthetic-operation","tree",entry.copy(sha256="a".repeat(64)),{true});fail()}catch(e:StorageFailure){assertEquals("INTEGRITY_MISMATCH",e.code)}
        assertEquals(0,backend.creates)
    }
    @Test fun readbackMismatchRetainsOwnedStagingAndJournalWithoutLink()=run{cache,entry,journal,backend->
        backend.badReadback=true
        try{BackupRestoreStaging(journal,backend).stage(cache,"synthetic-operation","tree",entry,{true});fail()}catch(e:StorageFailure){assertEquals("INTEGRITY_MISMATCH",e.code)}
        val record=journal.read("synthetic-operation")!!;assertEquals("RECOVERY_REQUIRED",record.stage);assertTrue(record.link.isEmpty());assertTrue(File(record.uri).exists())
    }
    @Test fun writeFailureDoesNotDeletePartialOwnedFile()=run{cache,entry,journal,backend->
        backend.failWrite=true
        try{BackupRestoreStaging(journal,backend).stage(cache,"synthetic-operation","tree",entry,{true});fail()}catch(_:IOException){}
        val record=journal.read("synthetic-operation")!!;assertEquals("RECOVERY_REQUIRED",record.stage);assertTrue(File(record.uri).exists())
    }
    @Test fun cancellationBeforeCopyCreatesNoMedia()=run{cache,entry,journal,backend->
        try{BackupRestoreStaging(journal,backend).stage(cache,"synthetic-operation","tree",entry,{true},{true});fail()}catch(e:BackupRestoreInspection.Failure){assertEquals("CANCELLED",e.code)}
        assertEquals(0,backend.creates)
    }
    @Test fun streamsEpubPdfAndMp3FromTheWebZipWithIndependentOwnershipReceipts() {
        val fixtureRoot=System.getenv("BACKUP_RESTORE_FIXTURE_ROOT")
        org.junit.Assume.assumeTrue("Requires explicit synthetic fixtures",fixtureRoot!=null)
        val fixture=File(fixtureRoot!!)
        require(fixture.canonicalPath.matches(Regex("/tmp/minhaestante-4-3a-[a-z0-9-]+"))&&File(fixture,"synthetic-restore-root.json").isFile)
        val root=Files.createTempDirectory("restore-staging-web-synthetic-").toFile()
        try {
            val file=File(fixture,"web-small.zip")
            val cache=BackupRestoreInspection.cache({file.inputStream()},File(root,"cache"),file.length(),Long.MAX_VALUE)
            val metadata=ImportJournal(Metadata(File(root,"journal")))
            val backend=Backend(File(root,"managed"))
            val staging=BackupRestoreStaging(metadata,backend)
            val entries=BackupRestoreInspection.inspect(cache.file).entries.filter{it.path.startsWith("media/")}
            assertEquals(3,entries.size)
            for(e in entries) {
                val format=e.path.substringAfterLast('.')
                val row=staging.stage(cache,"web-$format","tree",BackupRestoreStaging.Entry(e.path,e.size,e.sha256,format,if(format=="mp3")"audiobook" else "ebook"),{true})
                assertEquals("FILE_READY",row.stage);assertEquals(e.sha256,row.hash);assertTrue(row.link.isEmpty())
            }
            assertEquals(3,backend.creates);assertTrue(backend.largest<=65536)
        }finally{root.deleteRecursively()}
    }
}
