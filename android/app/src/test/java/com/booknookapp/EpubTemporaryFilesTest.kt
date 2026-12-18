package com.booknookapp

import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.nio.file.Files

class EpubTemporaryFilesTest {
    private val first="11111111-1111-4111-8111-111111111111"
    private val second="22222222-2222-4222-8222-222222222222"
    private class Owners:MetadataFiles {
        val rows=mutableMapOf<String,ByteArray>()
        var fail=false
        override fun read(key:String)=rows[key]
        override fun write(key:String,bytes:ByteArray){if(fail)error("synthetic metadata failure");rows[key]=bytes}
        override fun keys()=rows.keys.toList()
    }
    private fun fixture(work:(File,Owners)->Unit) {
        val cache=Files.createTempDirectory("epub-owned-test").toFile()
        try{work(cache,Owners())}finally{cache.deleteRecursively()}
    }
    private fun refuses(work:()->Unit){try{work();fail("Expected refusal")}catch(_:Exception){}}
    @Test fun interruptedPartialCopyIsRecoveredBeforeQuotaAndLegacyCopiesArePreserved()=fixture {cache,owners->
        val legacy=File(cache,"reader-epub-old-random.epub").also{it.writeText("legacy without proof")}
        val foreign=File(cache,"backup-completo.json").also{it.writeText("external fixture")}
        val abandoned=EpubTemporaryFiles(cache,owners,mutableSetOf()).create(first,64).also{it.writeText("partial copy")}
        // A new process has no live reader. Repeat deaths must not exhaust the three-copy budget.
        repeat(4){EpubTemporaryFiles(cache,owners,mutableSetOf()).create(first,64).writeText("partial copy")}
        val reopened=EpubTemporaryFiles(cache,owners,mutableSetOf())
        val current=reopened.create(second,64)
        assertFalse(abandoned.exists());assertTrue(current.exists())
        assertEquals("legacy without proof",legacy.readText());assertEquals("external fixture",foreign.readText())
        reopened.release(current)
    }
    @Test fun liveReaderSurvivesAnotherActivityAndCannotBeDeleted()=fixture {cache,owners->
        val reader=EpubTemporaryFiles(cache,owners)
        val live=reader.create(first,64).also{it.writeText("reading")}
        val another=EpubTemporaryFiles(cache,owners)
        val other=another.create(second,64)
        assertEquals("reading",live.readText())
        refuses{another.inventory(first)};refuses{another.create(first,64)}
        assertEquals("reading",live.readText())
        reader.release(live);another.release(other)
    }
    @Test fun deletionInventoryUsesExistingHashCheckedIdempotentRemovalOnlyForItsCatalog()=fixture {cache,owners->
        val abandoned=EpubTemporaryFiles(cache,owners,mutableSetOf()).create(first,64).also{it.writeText("partial")}
        val legacy=File(cache,"reader-epub-unknown.epub").also{it.writeText("preserve")}
        val recovered=EpubTemporaryFiles(cache,owners,mutableSetOf())
        assertTrue(recovered.inventory(second).isEmpty())
        val selected=recovered.inventory(first).single();assertEquals(abandoned,selected)
        val hash=SyntheticExportCatalog.sha(selected.readBytes())
        LibraryLifecycle.remove(cache,selected.name,hash);LibraryLifecycle.remove(cache,selected.name,hash)
        assertTrue(recovered.inventory(first).isEmpty());assertEquals("preserve",legacy.readText())
    }
    @Test fun refusesUnknownPathsFailedOwnershipAndTamperedProofs()=fixture {cache,owners->
        val service=EpubTemporaryFiles(cache,owners,mutableSetOf())
        refuses{service.create("../outside",64)}
        owners.fail=true;refuses{service.create(first,64)};assertTrue(cache.listFiles()!!.isEmpty())
        owners.fail=false
        val unknown=File(cache,"reader-epub-$first.epub").also{it.writeText("unregistered")}
        refuses{service.create(first,64)};assertEquals("unregistered",unknown.readText());assertTrue(owners.rows.isEmpty())
        unknown.delete()
        val owned=service.create(first,64)
        owners.rows[owners.rows.keys.single()]="1\n$first\n../outside".toByteArray()
        refuses{EpubTemporaryFiles(cache,owners,mutableSetOf()).inventory(first)}
        assertTrue(owned.exists());service.release(owned)
    }
    @Test fun refusesSymlinkInOwnedCacheWithoutTouchingDestination()=fixture {cache,owners->
        val owned=EpubTemporaryFiles(cache,owners,mutableSetOf()).create(first,64)
        val outside=Files.createTempFile("epub-foreign-test",".epub").toFile()
        try {
            outside.writeText("foreign bytes");owned.delete();Files.createSymbolicLink(owned.toPath(),outside.toPath())
            refuses{EpubTemporaryFiles(cache,owners,mutableSetOf()).create(second,64)}
            refuses{EpubTemporaryFiles(cache,owners,mutableSetOf()).inventory(first)}
            assertEquals("foreign bytes",outside.readText())
        }finally{owned.delete();outside.delete()}
    }
    @Test fun legacyQuotaExhaustionIsReportedWithoutClaimingOrRemovingUnknownCopies()=fixture {cache,owners->
        val legacy=(1..3).map{File(cache,"reader-epub-legacy-$it.epub").also{f->f.writeText("legacy $it")}}
        refuses{EpubTemporaryFiles(cache,owners,mutableSetOf()).create(first,64)}
        legacy.forEachIndexed {i,file->assertEquals("legacy ${i+1}",file.readText())}
        assertTrue(owners.rows.isEmpty())
    }
}
