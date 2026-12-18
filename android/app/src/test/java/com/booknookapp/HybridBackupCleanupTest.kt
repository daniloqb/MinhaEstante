package com.booknookapp

import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.file.Files

/** Proof prerequisites only. Actual document deletion must also be exercised against SAF. */
class HybridBackupCleanupTest {
    @Test fun removesOnlyTheAcknowledgedOperationsPrivateStagingAndCanRepeatAfterAnInterruption(){
        val root=Files.createTempDirectory("hybrid-cleanup-synthetic-").toFile()
        try {
            val cache=File(root,"cache");val base=File(cache,"export")
            val id="backup-10000000-0000-4000-8000-000000000001";val dir=File(base,id);dir.mkdirs()
            File(dir,"stage-${"a".repeat(64)}.bin").writeText("synthetic staging")
            val previous=File(base,"backup-20000000-0000-4000-8000-000000000002");previous.mkdirs();File(previous,"retained").writeText("preserved")
            val completed=File(root,"completed-backup");completed.mkdir();File(completed,"dados.zip").writeText("preserved completed output")
            repeat(2){HybridBackupCleanup.temporary(cache,base,id)}
            assertFalse(dir.exists());assertEquals("preserved",File(previous,"retained").readText())
            assertEquals("preserved completed output",File(completed,"dados.zip").readText())
            dir.mkdirs();val known=File(dir,"stage-${"b".repeat(64)}.bin");known.writeText("owned")
            File(dir,"unknown").writeText("protected")
            try{HybridBackupCleanup.temporary(cache,base,id);fail("removed unknown files")}
            catch(e:StorageFailure){assertEquals("OWNERSHIP_MISMATCH",e.code)}
            assertTrue(known.exists());assertTrue(File(dir,"unknown").exists())
            try{HybridBackupCleanup.temporary(cache,root,id);fail("accepted a non-cache parent")}
            catch(e:StorageFailure){assertEquals("OWNERSHIP_MISMATCH",e.code)}
        }finally{root.deleteRecursively()}
    }
    @Test fun protectsForeignChildrenAndReplacedIdentitiesWhileAllowingAlreadyRemovedOwnedFiles() {
        val owned=mapOf("dados.zip" to "owned-data","ebooks" to "owned-directory")
        HybridBackupCleanup.inventory(owned,mapOf("dados.zip" to "owned-data"))
        for(observed in listOf(owned+("personal.txt" to "foreign"),mapOf("dados.zip" to "replaced-data"))) {
            try{HybridBackupCleanup.inventory(owned,observed);fail("foreign document accepted")}
            catch(e:StorageFailure){assertEquals("OWNERSHIP_MISMATCH",e.code)}
        }
    }
    @Test fun refusesAnUnacknowledgedCreationActiveWriterCompletedBackupOrHistoricalFormat() {
        for(facts in listOf(listOf(3,true,false,false),listOf(3,false,true,false),listOf(3,false,false,true),listOf(2,false,false,false))) {
            try{HybridBackupCleanup.requireProof(facts[0] as Int,facts[1] as Boolean,facts[2] as Boolean,facts[3] as Boolean);fail("unsafe cleanup")}
            catch(e:StorageFailure){assertEquals("RECOVERY_REQUIRED",e.code)}
        }
        HybridBackupCleanup.requireProof(3,false,false,false)
    }
}
