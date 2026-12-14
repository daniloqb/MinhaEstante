package com.booknookapp

import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.*
import java.nio.file.Files
import java.security.MessageDigest
import java.util.zip.ZipFile

/** Real JVM files/ZipFile, NOT Android SAF or native SQLite evidence. All fixtures are synthetic. */
class BackupRestoreInspectionTest {
    private fun disk(work:(File)->Unit) {val root=Files.createTempDirectory("restore-inspection-jvm-synthetic-").toFile();try{work(root)}finally{root.deleteRecursively()}}
    private fun zip(root:File,stored:Boolean=true):File {
        val values=listOf("manifest.json" to "{\"backupVersion\":2}","books.json" to "[]","reading.json" to "{}","media/ebooks/synthetic.pdf" to "%PDF-1.4\nSynthetic\n%%EOF")
        return File(root,"synthetic.zip").also{file->BackupZipProof.write(values.map{(name,value)->BackupZipProof.Source(name){ByteArrayInputStream(value.toByteArray())}},file.outputStream(),stored)}
    }
    private fun failure(code:String,work:()->Unit) {try{work();fail("Expected $code")}catch(e:BackupRestoreInspection.Failure){assertEquals(code,e.code)}}
    private fun u16(r:RandomAccessFile):Int {val a=r.readUnsignedByte();return a+(r.readUnsignedByte() shl 8)}
    private fun u32(r:RandomAccessFile):Long {var n=0L;repeat(4){n=n or(r.readUnsignedByte().toLong() shl(it*8))};return n}
    private fun put16(r:RandomAccessFile,value:Int){repeat(2){r.writeByte(value ushr(it*8))}}
    private fun put32(r:RandomAccessFile,value:Long){repeat(4){r.writeByte((value ushr(it*8)).toInt())}}
    private fun central(file:File,work:(RandomAccessFile,Long)->Unit){RandomAccessFile(file,"rw").use{r->r.seek(r.length()-6);val p=u32(r);work(r,p)}}
    @Test fun readsStoredWithCrcShaAndBoundedJson()=disk{root->val f=zip(root);val before=f.readBytes();val result=BackupRestoreInspection.inspect(f)
        assertEquals(4,result.entries.size);assertTrue(result.complete);assertEquals("[]",result.json["books.json"]);assertArrayEquals(before,f.readBytes())}
    @Test fun readsDeflateDescriptors()=disk{root->assertEquals(4,BackupRestoreInspection.inspect(zip(root,false)).entries.size)}
    @Test fun preliminaryDoesNotReadMedia()=disk{root->val result=BackupRestoreInspection.inspect(zip(root),false);assertFalse(result.complete);assertEquals(3,result.entries.size)}
    @Test fun rejectsTruncation()=disk{root->val f=zip(root);RandomAccessFile(f,"rw").use{it.setLength(it.length()-12)};failure("ARCHIVE_INVALID"){BackupRestoreInspection.inspect(f)}}
    @Test fun rejectsBadCentralOffset()=disk{root->val f=zip(root);RandomAccessFile(f,"rw").use{it.seek(it.length()-6);put32(it,1)};failure("ARCHIVE_INVALID"){BackupRestoreInspection.inspect(f)}}
    @Test fun rejectsRawTraversal()=disk{root->val f=zip(root);central(f){r,p->r.seek(p+46);r.write("../ifest.json".toByteArray())};failure("INVALID_PATH"){BackupRestoreInspection.inspect(f)}}
    @Test fun rejectsUnicodeNames()=disk{root->val f=zip(root);central(f){r,p->r.seek(p+46);r.writeByte(0xff)};failure("INVALID_PATH"){BackupRestoreInspection.inspect(f)}}
    @Test fun rejectsRawSymlinkDespiteOtherExtras()=disk{root->val f=zip(root);central(f){r,p->r.seek(p+38);put32(r,0xa000L shl 16)};failure("UNSUPPORTED_ENTRY"){BackupRestoreInspection.inspect(f)}}
    @Test fun rejectsSpecialDevice()=disk{root->val f=zip(root);central(f){r,p->r.seek(p+38);put32(r,0x6000L shl 16)};failure("UNSUPPORTED_ENTRY"){BackupRestoreInspection.inspect(f)}}
    @Test fun rejectsEncryption()=disk{root->val f=zip(root);central(f){r,p->r.seek(p+8);put16(r,1)};failure("UNSUPPORTED_ENTRY"){BackupRestoreInspection.inspect(f)}}
    @Test fun rejectsUnknownCompression()=disk{root->val f=zip(root);central(f){r,p->r.seek(p+10);put16(r,99)};failure("UNSUPPORTED_ENTRY"){BackupRestoreInspection.inspect(f)}}
    @Test fun rejectsLocalCentralDisagreement()=disk{root->val f=zip(root);RandomAccessFile(f,"rw").use{r->r.seek(30);r.writeByte(88)};failure("ARCHIVE_INVALID"){BackupRestoreInspection.inspect(f)}}
    @Test fun rejectsCrcMismatch()=disk{root->val f=zip(root);RandomAccessFile(f,"rw").use{r->r.seek(26);val n=u16(r);val x=u16(r);r.seek(30L+n+x);r.writeByte(65)}
        failure("INTEGRITY_MISMATCH"){BackupRestoreInspection.inspect(f)}}
    @Test fun rejectsCountLimitBeforeAllocation()=disk{root->val f=zip(root);RandomAccessFile(f,"rw").use{r->r.seek(r.length()-14);put16(r,4097);put16(r,4097)}
        failure("LIMIT_EXCEEDED"){BackupRestoreInspection.inspect(f)}}
    @Test fun rejectsOversizedJsonBeforeInflation()=disk{root->val f=File(root,"big.zip");val bytes=ByteArray(BackupRestoreInspection.MAX_JSON+1){65}
        BackupZipProof.write(listOf(BackupZipProof.Source("manifest.json"){ByteArrayInputStream(bytes)}),f.outputStream(),true)
        failure("LIMIT_EXCEEDED"){BackupRestoreInspection.inspect(f)}}
    @Test fun cancelsWithoutChangingSource()=disk{root->val f=zip(root);val before=f.readBytes();failure("CANCELLED"){BackupRestoreInspection.inspect(f,true,{true})};assertArrayEquals(before,f.readBytes())}
    @Test fun cacheIsBoundedIncrementalOwnedAndDoesNotAlterSource()=disk{root->
        val source=ByteArray(2*1024*1024){(it%251).toByte()};var largest=0;val stream=object:ByteArrayInputStream(source){override fun read(b:ByteArray,off:Int,len:Int):Int{largest=maxOf(largest,len);return super.read(b,off,len)}}
        val result=BackupRestoreInspection.cache({stream},File(root,"cache"),source.size.toLong(),10L*1024*1024)
        assertEquals(source.size.toLong(),result.size);assertTrue(largest<=65536);assertEquals(result.file.parentFile.name,File(result.file.parentFile,"owner.txt").readText())
        assertArrayEquals(source,result.file.readBytes());assertEquals(MessageDigest.getInstance("SHA-256").digest(source).joinToString(""){"%02x".format(it)},result.sha256)
    }
    @Test fun insufficientCacheSpaceDoesNotOpenSource()=disk{root->var opened=false;failure("INSUFFICIENT_SPACE"){BackupRestoreInspection.cache({opened=true;ByteArrayInputStream(byteArrayOf(1))},File(root,"cache"),1,0)};assertFalse(opened);assertFalse(File(root,"cache").exists())}
    @Test fun cacheRejectsOversizedKnownSourceBeforeOpen()=disk{root->var opened=false;failure("LIMIT_EXCEEDED"){BackupRestoreInspection.cache({opened=true;ByteArrayInputStream(byteArrayOf(1))},File(root,"cache"),BackupRestoreInspection.MAX_ZIP+1,Long.MAX_VALUE)};assertFalse(opened)}
    @Test fun cacheRejectsGrowthBeyondDeclaredSize()=disk{root->failure("LIMIT_EXCEEDED"){BackupRestoreInspection.cache({ByteArrayInputStream(byteArrayOf(1,2))},File(root,"cache"),1,Long.MAX_VALUE)}}
    @Test fun cacheRetainsOnlyOwnedPartialOnCancellation()=disk{root->var reads=0;val stream=object:ByteArrayInputStream(ByteArray(1024*1024)){override fun read(b:ByteArray,o:Int,n:Int):Int{reads++;return super.read(b,o,n)}}
        failure("CANCELLED"){BackupRestoreInspection.cache({stream},File(root,"cache"),1024*1024L,Long.MAX_VALUE,{reads>=2})}
        val op=File(root,"cache").listFiles()!!.single();assertTrue(File(op,"owner.txt").isFile);assertTrue(File(op,"source.zip").length()<1024*1024)
    }
    @Test fun unknownCacheContentsAreProtected()=disk{root->val cache=File(root,"cache");cache.mkdir();File(cache,"unknown").writeText("protected");failure("RECOVERY_REQUIRED"){BackupRestoreInspection.cache({ByteArrayInputStream(byteArrayOf(1))},cache,1,Long.MAX_VALUE)};assertEquals("protected",File(cache,"unknown").readText())}
    @Test fun acceptsTrustedParentAliasOnRepeatedInspectionWithoutAllowingRootLinks()=disk{root->
        val actual=File(root,"actual");actual.mkdir();val alias=File(root,"alias");Files.createSymbolicLink(alias.toPath(),actual.toPath())
        val cache=File(alias,"cache");repeat(2){BackupRestoreInspection.cache({ByteArrayInputStream(byteArrayOf(1))},cache,1,Long.MAX_VALUE)}
        val wrong=File(root,"wrong");Files.createSymbolicLink(wrong.toPath(),File(actual,"cache").toPath())
        failure("RECOVERY_REQUIRED"){BackupRestoreInspection.cache({ByteArrayInputStream(byteArrayOf(1))},wrong,1,Long.MAX_VALUE)}
    }
    @Test fun protectsOwnerMarkerSymlinksBeforeReadingThem()=disk{root->
        val cache=File(root,"cache");val op=File(cache,"inspection-10000000-0000-4000-8000-000000000001");op.mkdirs()
        val unrelated=File(root,"unrelated");unrelated.writeText(op.name);Files.createSymbolicLink(File(op,"owner.txt").toPath(),unrelated.toPath())
        failure("RECOVERY_REQUIRED"){BackupRestoreInspection.cache({ByteArrayInputStream(byteArrayOf(1))},cache,1,Long.MAX_VALUE)}
        assertEquals(op.name,unrelated.readText())
    }
    @Test fun roundTripsFreshWebClassicZip64AndStreamingFixtures() {
        val path=System.getenv("BACKUP_RESTORE_FIXTURE_ROOT");assumeTrue("Requires explicit synthetic fixture root",path!=null)
        val root=File(path!!);require(root.canonicalPath.matches(Regex("/tmp/minhaestante-4-3a-[a-z0-9-]+")) && File(root,"synthetic-restore-root.json").isFile)
        val reports=mutableListOf<String>()
        for(name in listOf("web-small.zip","web-zip64.zip","web-streaming.zip")) {
            val result=BackupRestoreInspection.inspect(File(root,name));assertEquals(7,result.entries.size);assertTrue(result.complete)
            if(name=="web-zip64.zip")assertTrue(result.zip64)
            reports.add("""{"name":"$name","entries":[${result.entries.joinToString(","){"""{"archivePath":"${it.path}","sizeBytes":${it.size},"sha256":"${it.sha256}"}"""}}]}""")
        }
        // Emit the same synthetic payloads through the existing Kotlin writer for independent Web readback.
        ZipFile(File(root,"web-small.zip")).use { zip ->
            val sources=zip.entries().toList().filter { !it.isDirectory }.map { entry ->
                BackupZipProof.Source(entry.name) { zip.getInputStream(entry) }
            }
            for(stored in listOf(true,false)) {
                val output=File(root,if(stored)"kotlin-store.zip" else "kotlin-deflate.zip")
                BackupZipProof.write(sources,output.outputStream(),stored)
                assertEquals(7,BackupRestoreInspection.inspect(output).entries.size)
            }
        }
        val exportPath=System.getenv("BACKUP_EXPORT_ARTIFACT_ROOT")
        if(exportPath!=null) {
            val exports=File(exportPath)
            require(exports.canonicalPath.matches(Regex("/tmp/minhaestante-4-2b-[a-z0-9-]+")) && File(exports,"synthetic-export-root.json").isFile)
            val archives=exports.listFiles()!!.filter { it.name.matches(Regex("backup-[a-f0-9-]{36}\\.zip")) }
            assertTrue("Fresh integrated Web exports required",archives.isNotEmpty())
            for(archive in archives) {
                val result=BackupRestoreInspection.inspect(archive)
                assertTrue(result.complete);assertTrue(result.json.keys.containsAll(listOf("manifest.json","books.json","reading.json")))
                reports.add("""{"name":"${archive.name}","entries":[${result.entries.joinToString(","){"""{"archivePath":"${it.path}","sizeBytes":${it.size},"sha256":"${it.sha256}"}"""}}]}""")
            }
        }
        File(root,"kotlin-restore-read.json").writeText(reports.joinToString(",","[","]"))
    }
}
