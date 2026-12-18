package com.booknookapp

import org.junit.Test
import org.junit.Assert.*
import java.io.File
import java.io.ByteArrayInputStream
import java.nio.file.Files
import java.util.UUID

/** JVM filesystem tests, not Android ContentResolver or Directory.Data proof. */
class BackupRestoreCoversTest {
    private fun run(path:String="covers/synthetic.png",work:(File,BackupRestoreInspection.Cached,BackupRestoreInspection.Observation)->Unit) {
        val root=Files.createTempDirectory("restore-cover-synthetic-").toFile()
        try {
            val bytes=byteArrayOf(-119,80,78,71,13,10,26,10)+ByteArray(1024){(it%251).toByte()}
            val zip=File(root,"fixture.zip")
            BackupZipProof.write(listOf(BackupZipProof.Source("manifest.json"){ByteArrayInputStream("{}".toByteArray())},
                BackupZipProof.Source(path){ByteArrayInputStream(bytes)}),zip.outputStream(),true)
            val cache=BackupRestoreInspection.cache({zip.inputStream()},File(root,"cache"),zip.length(),Long.MAX_VALUE)
            val entry=BackupRestoreInspection.inspect(cache.file).entries.single{it.path.startsWith("covers/")}
            work(root,cache,entry)
        }finally{root.deleteRecursively()}
    }
    @Test fun writesNewCoverInExistingLocationAndVerifiesAfterReopening()=run{root,cache,e->
        val id=UUID.randomUUID().toString();val covers=BackupRestoreCovers(root)
        assertEquals("covers/restore-$id.png",covers.stage(cache,id,e.path,"png",e.size,e.sha256,{true},{false}))
        BackupRestoreCovers(root).verify(id,"png",e.size,e.sha256)
    }
    @Test fun acceptsDottedLegacyNamesButAlwaysCreatesANewOwnedCover()=run("covers/legacy.cover.png"){root,cache,e->
        val id=UUID.randomUUID().toString()
        val path=BackupRestoreCovers(root).stage(cache,id,e.path,"png",e.size,e.sha256,{true},{false})
        assertEquals("covers/restore-$id.png",path)
        BackupRestoreCovers(root).verify(id,"png",e.size,e.sha256)
    }
    @Test fun refusesOverwriteAndRetainsExistingBytes()=run{root,cache,e->
        val id=UUID.randomUUID().toString();val covers=BackupRestoreCovers(root)
        val path=covers.stage(cache,id,e.path,"png",e.size,e.sha256,{true},{false});val before=File(root,path).readBytes()
        try{covers.stage(cache,id,e.path,"png",e.size,e.sha256,{true},{false});fail()}catch(error:StorageFailure){assertEquals("RECOVERY_REQUIRED",error.code)}
        assertArrayEquals(before,File(root,path).readBytes())
    }
    @Test fun rejectsMissingIntentBeforeCreatingCover()=run{root,cache,e->
        try{BackupRestoreCovers(root).stage(cache,UUID.randomUUID().toString(),e.path,"png",e.size,e.sha256,{false},{false});fail()}
        catch(error:StorageFailure){assertEquals("RECOVERY_REQUIRED",error.code)}
        assertFalse(File(root,"covers").exists())
    }
    @Test fun rejectsChangedHashWithoutPhysicalWrite()=run{root,cache,e->
        try{BackupRestoreCovers(root).stage(cache,UUID.randomUUID().toString(),e.path,"png",e.size,"a".repeat(64),{true},{false});fail()}
        catch(error:StorageFailure){assertEquals("INTEGRITY_MISMATCH",error.code)}
        assertFalse(File(root,"covers").exists())
    }
    @Test fun detectsChangedReadbackAndPreservesFile()=run{root,cache,e->
        val id=UUID.randomUUID().toString();val covers=BackupRestoreCovers(root)
        val path=covers.stage(cache,id,e.path,"png",e.size,e.sha256,{true},{false});File(root,path).appendText("changed")
        try{covers.verify(id,"png",e.size,e.sha256);fail()}catch(error:StorageFailure){assertEquals("INTEGRITY_MISMATCH",error.code)}
        assertTrue(File(root,path).exists())
    }
    @Test fun refusesSymlinkUnderCoversRoot()=run{root,cache,e->
        val other=File(root,"other").also{it.mkdir()};Files.createSymbolicLink(File(root,"covers").toPath(),other.toPath())
        try{BackupRestoreCovers(root).stage(cache,UUID.randomUUID().toString(),e.path,"png",e.size,e.sha256,{true},{false});fail()}
        catch(error:StorageFailure){assertEquals("RECOVERY_REQUIRED",error.code)}
        assertEquals(0,other.list()!!.size)
    }
}
