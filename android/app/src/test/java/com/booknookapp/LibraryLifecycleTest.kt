package com.booknookapp

import org.junit.Assert.*
import org.junit.Test
import java.nio.file.Files
import java.io.File

class LibraryLifecycleTest {
    private fun reject(code:String,work:()->Unit) {try{work();fail("Expected refusal")}catch(e:StorageFailure){assertEquals(code,e.code)}}
    @Test fun protectsActiveAndOriginalIndependently() {
        reject("LIBRARY_PROTECTED"){LibraryLifecycle.protect("original","other")}
        reject("LIBRARY_ACTIVE"){LibraryLifecycle.protect("target","target")}
        LibraryLifecycle.protect("target","other")
    }
    @Test fun removesOnlyExactInventoryAndReplayAfterInterruptionIsIdempotent() {
        val base=Files.createTempDirectory("library-delete").toFile()
        try {
            val owned=File(base,"owned").also{it.mkdir()};val first=File(owned,"first").also{it.writeText("synthetic one")}
            val second=File(owned,"second").also{it.writeText("synthetic two")};val foreign=File(base,"shared").also{it.writeText("referenced elsewhere")}
            val hashes=listOf(first,second).associate{it.name to SyntheticExportCatalog.sha(it.readBytes())}
            LibraryLifecycle.remove(base,"owned/first",hashes.getValue("first"))
            // A process can die here. The durable native inventory is replayed, including the absent first file.
            LibraryLifecycle.remove(base,"owned/first",hashes.getValue("first"));LibraryLifecycle.remove(base,"owned/second",hashes.getValue("second"))
            LibraryLifecycle.removeDirectory(base,"owned");LibraryLifecycle.removeDirectory(base,"owned")
            assertFalse(owned.exists());assertEquals("referenced elsewhere",foreign.readText())
        }finally{base.deleteRecursively()}
    }
    @Test fun preservesCrossCatalogReferencesIncludingAliasesToTheSameDocument() {
        val base=Files.createTempDirectory("library-shared").toFile()
        try {
            val exclusive=File(base,"exclusive").also{it.writeText("exclusive")}
            val shared=File(base,"shared").also{it.writeText("shared")}
            for(path in LibraryLifecycle.exclusive(setOf(exclusive.name,shared.name),setOf(shared.name)))
                LibraryLifecycle.remove(base,path,SyntheticExportCatalog.sha(File(base,path).readBytes()))
            assertFalse(exclusive.exists());assertEquals("shared",shared.readText())
            assertFalse(LibraryLifecycle.exclusiveMedia("different-token","same-uri",emptySet(),setOf("same-uri")))
            assertFalse(LibraryLifecycle.exclusiveMedia("same-token","different-uri",setOf("same-token"),emptySet()))
            assertTrue(LibraryLifecycle.exclusiveMedia("exclusive-token","exclusive-uri",emptySet(),emptySet()))
        }finally{base.deleteRecursively()}
    }
    @Test fun refusesChangedBytesUnknownChildrenAndTraversal() {
        val base=Files.createTempDirectory("library-delete-refusal").toFile()
        try {
            File(base,"target").mkdir();val file=File(base,"target/book").also{it.writeText("changed")}
            reject("RECOVERY_REQUIRED"){LibraryLifecycle.remove(base,"target/book",SyntheticExportCatalog.sha("expected".toByteArray()))}
            reject("CLEANUP_FAILED"){LibraryLifecycle.removeDirectory(base,"target")}
            reject("OWNERSHIP_MISMATCH"){LibraryLifecycle.file(base,"../outside")}
            assertTrue(file.exists())
        }finally{base.deleteRecursively()}
    }
    @Test fun refusesSymlinkEvenForPreviouslyAuthorizedPath() {
        val base=Files.createTempDirectory("library-delete-symlink").toFile();val outside=Files.createTempFile("library-foreign",".bin").toFile()
        try {
            outside.writeText("foreign");Files.createSymbolicLink(File(base,"link").toPath(),outside.toPath())
            reject("OWNERSHIP_MISMATCH"){LibraryLifecycle.remove(base,"link",SyntheticExportCatalog.sha(outside.readBytes()))}
            assertEquals("foreign",outside.readText())
        }finally{File(base,"link").delete();base.deleteRecursively();outside.delete()}
    }
}
