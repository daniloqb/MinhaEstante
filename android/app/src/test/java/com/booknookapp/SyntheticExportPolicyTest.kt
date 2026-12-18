package com.booknookapp

import org.junit.Assert.*
import org.junit.Test
import java.util.UUID
import java.io.File
import java.nio.file.Files

class SyntheticExportPolicyTest {
    private fun failure(code: String, block: () -> Unit) {try {block();fail("Expected rejection")}
        catch(e: BackupZipProof.Failure) {assertEquals(code,e.code)}}
    @Test fun currentImportIntentUsesNativeFormatAndRejectsForeignIdentityOrUnsupportedIntent() {
        val spec=ImportSpec("new-operation","source","tree-B","book.pdf","application/pdf",100,"pdf","ebook","B",3,"new-book-B")
        for(intent in listOf("attach","replace")) SyntheticExportPolicy.currentLink(spec,1,intent,3,"new-book-B","ebook")
        failure("OWNERSHIP_MISMATCH"){SyntheticExportPolicy.currentLink(spec,1,"attach",3,"foreign-book","ebook")}
        failure("OWNERSHIP_MISMATCH"){SyntheticExportPolicy.currentLink(spec,1,"attach",4,"new-book-B","ebook")}
        failure("OWNERSHIP_MISMATCH"){SyntheticExportPolicy.currentLink(spec,1,"attach",3,"new-book-B","audiobook")}
        failure("OWNERSHIP_MISMATCH"){SyntheticExportPolicy.currentLink(spec,2,"attach",3,"new-book-B","ebook")}
        failure("OWNERSHIP_MISMATCH"){SyntheticExportPolicy.currentLink(spec,1,"restore",3,"new-book-B","ebook")}
        failure("OWNERSHIP_MISMATCH"){SyntheticExportPolicy.currentLink(spec.copy(catalogId=""),1,"attach",3,"new-book-B","ebook")}
        val expected=SyntheticExportPolicy.Binding("B","tree-B",3,"new-book-B","attachment","token","ebook","epub",100,"a".repeat(64))
        failure("OWNERSHIP_MISMATCH"){SyntheticExportPolicy.sameOwnership(expected,expected.copy(format=spec.format))}
    }
    @Test fun currentBooksIncludeNativePersistedNewIdentityAndExcludeForeignOrDeletedIds() {
        val current=mapOf(1L to "restored-book",3L to "new-book-created-in-B")
        SyntheticExportPolicy.currentBook(current,3,"new-book-created-in-B")
        failure("OWNERSHIP_MISMATCH"){SyntheticExportPolicy.currentBook(current,3,"book-from-C")}
        failure("OWNERSHIP_MISMATCH"){SyntheticExportPolicy.currentBook(current,2,"deleted-book")}
        failure("OWNERSHIP_MISMATCH"){SyntheticExportPolicy.currentBook(current,9,"new-book-created-in-B")}
    }
    @Test fun newCoverMustUseTheCatalogNamespaceOrHistoricalSealedReference() {
        SyntheticExportPolicy.currentCover("B","covers/library-B-cover_3_123.png",emptySet())
        SyntheticExportPolicy.currentCover("B","covers/restore-proof.png",setOf("covers/restore-proof.png"))
        failure("OWNERSHIP_MISMATCH"){SyntheticExportPolicy.currentCover("B","covers/library-C-cover_3_123.png",emptySet())}
        failure("OWNERSHIP_MISMATCH"){SyntheticExportPolicy.currentCover("B","covers/library-B-cover_../foreign.png",emptySet())}
    }
    @Test fun originalDevGateDoesNotEnableProductionOrRestoretest() {
        assertTrue(SyntheticExportPolicy.originalDevEnabled(true,"com.booknookapp.dev"))
        for (pkg in listOf("com.booknookapp","com.booknookapp.restoretest","other")) assertFalse(SyntheticExportPolicy.originalDevEnabled(true,pkg))
        assertFalse(SyntheticExportPolicy.originalDevEnabled(false,"com.booknookapp.dev"))
    }
    @Test fun exactSyntheticProofRequired() {
        val p=SyntheticExportPolicy.PACKAGE
        SyntheticExportPolicy.gate(true,p,p,p,true,p,true)
        for (pkg in listOf("com.booknookapp","com.booknookapp.dev")) failure("ISOLATION_REQUIRED") {SyntheticExportPolicy.gate(true,pkg,p,p,true,p,true)}
        failure("ISOLATION_REQUIRED") {SyntheticExportPolicy.gate(false,p,p,p,true,p,true)}
        failure("ISOLATION_REQUIRED") {SyntheticExportPolicy.gate(true,p,"com.booknookapp.dev",p,true,p,true)}
        failure("ISOLATION_REQUIRED") {SyntheticExportPolicy.gate(true,p,p,"wrong",true,p,true)}
        failure("ISOLATION_REQUIRED") {SyntheticExportPolicy.gate(true,p,p,p,false,p,true)}
        failure("ISOLATION_REQUIRED") {SyntheticExportPolicy.gate(true,p,p,p,true,"com.booknookapp",true)}
        failure("ISOLATION_REQUIRED") {SyntheticExportPolicy.gate(true,p,p,p,true,p,false)}
    }
    @Test fun targetCannotBePathOrMalformedIdentity() {
        val id=UUID.randomUUID().toString();assertEquals(id,SyntheticExportPolicy.target(id))
        for (bad in listOf("../$id","content://synthetic", "-".repeat(36),"1-1-1-1-1",id.uppercase()))
            failure("INVALID_REFERENCE") {SyntheticExportPolicy.target(bad)}
    }
    @Test fun ownershipIncludesTargetTreeBookAttachmentAndBytes() {
        val a=SyntheticExportPolicy.Binding("catalog-a","tree-a",101,"uuid-a","attachment-a","reference-a","ebook","pdf",100,"a".repeat(64))
        SyntheticExportPolicy.sameOwnership(a,a.copy())
        val wrong=listOf(a.copy(target="catalog-b"),a.copy(tree="tree-b"),a.copy(bookId=202),a.copy(bookUuid="uuid-b"),a.copy(attachmentId="attachment-b"),
            a.copy(reference="reference-b"),a.copy(type="audiobook"),a.copy(format="epub"),a.copy(size=101),a.copy(sha256="b".repeat(64)))
        for (b in wrong) failure("OWNERSHIP_MISMATCH") {SyntheticExportPolicy.sameOwnership(a,b)}
    }
    @Test fun expiredSessionAndTargetSwitchAreRejected() {
        SyntheticExportPolicy.session("a","token-a",100,"a","token-a",99)
        failure("SESSION_EXPIRED") {SyntheticExportPolicy.session("a","token-a",100,"a","token-a",100)}
        failure("INVALID_SESSION") {SyntheticExportPolicy.session("a","token-a",100,"b","token-a",1)}
        failure("INVALID_SESSION") {SyntheticExportPolicy.session("a","token-a",100,"a","restore-authorization",1)}
    }
    @Test fun changedSnapshotCannotBeConfirmed() {
        SyntheticExportPolicy.revision("snapshot-a","snapshot-a")
        failure("CONFLICT") {SyntheticExportPolicy.revision("snapshot-a","snapshot-b")}
    }
    @Test fun mismatchedDatabaseOrOwnerNeverOpensAsAnotherTarget() {
        SyntheticExportPolicy.owner("a","PREPARED","a","db-a","db-a")
        failure("ISOLATION_REQUIRED") {SyntheticExportPolicy.owner("a","PREPARING","a","db-a","db-a")}
        failure("ISOLATION_REQUIRED") {SyntheticExportPolicy.owner("a","PREPARED","b","db-a","db-a")}
        failure("ISOLATION_REQUIRED") {SyntheticExportPolicy.owner("a","PREPARED","a","db-a","db-b")}
    }
    @Test fun ambiguousExportIsNotResumedOrSilentlyAccepted() {
        SyntheticExportPolicy.exportJournal(listOf("completed","cancelled","failed"))
        for(stage in listOf("selecting","writing","closed-unverified","verified-awaiting-snapshot","unexpected"))
            failure("RECOVERY_REQUIRED") {SyntheticExportPolicy.exportJournal(listOf("completed",stage))}
    }
    @Test fun targetLeaseExcludesRestoreAndExportUntilExactOwnerReleases() {
        val id=UUID.randomUUID().toString()
        try {
            assertNull(SyntheticTargetLeases.holders.putIfAbsent(id,"restore"))
            assertEquals("restore",SyntheticTargetLeases.holders.putIfAbsent(id,"export"))
            assertFalse(SyntheticTargetLeases.holders.remove(id,"export"))
            assertTrue(SyntheticTargetLeases.holders.remove(id,"restore"))
            assertNull(SyntheticTargetLeases.holders.putIfAbsent(id,"export"))
        } finally {SyntheticTargetLeases.holders.remove(id)}
    }
    @Test fun expiryOnlyAllowsAuthenticatedCleanupOfTheSameTarget() {
        SyntheticExportPolicy.session("a","export-a",100,"a","export-a",200,cleanup=true)
        failure("SESSION_EXPIRED") {SyntheticExportPolicy.session("a","export-a",100,"a","export-a",200)}
        failure("INVALID_SESSION") {SyntheticExportPolicy.session("a","export-a",100,"b","export-a",200,cleanup=true)}
        failure("INVALID_SESSION") {SyntheticExportPolicy.session("a","export-a",100,"a","restore-a",200,cleanup=true)}
    }
    @Test fun completedJournalOfAnotherTargetIsNotAuthority() {
        val operation="backup-${UUID.randomUUID()}"
        SyntheticExportPolicy.journalOwner("a","a",operation,"a".repeat(64))
        failure("OWNERSHIP_MISMATCH") {SyntheticExportPolicy.journalOwner("b","a",operation,"a".repeat(64))}
        failure("RECOVERY_REQUIRED") {SyntheticExportPolicy.journalOwner("a","a","restore-${UUID.randomUUID()}","a".repeat(64))}
        failure("RECOVERY_REQUIRED") {SyntheticExportPolicy.journalOwner("a","a",operation,"")}
    }
    @Test fun outputCannotBeWrittenAgainAfterClosingOrFailure() {
        listOf("destination-selected","preparing").forEach {SyntheticExportPolicy.writable(it)}
        for(stage in listOf("selecting","writing","finalizing","closed-unverified","verifying","verified-awaiting-snapshot","completed","cancelled","failed"))
            failure("CONFLICT") {SyntheticExportPolicy.writable(stage)}
    }
    @Test fun metadataLinksCannotRedirectAnOwnerOrJournalToAnotherCatalog() {
        val root=Files.createTempDirectory("synthetic-export-metadata-").toFile()
        try {
            val a=File(root,"catalog-a").also {it.mkdir()};val b=File(root,"catalog-b").also {it.mkdir()}
            val owned=File(b,"journal.op").also {it.writeText("synthetic-b")}
            Files.createSymbolicLink(File(a,"journal.op").toPath(),owned.toPath())
            failure("ISOLATION_REQUIRED") {SyntheticExportPolicy.metadataDirectory(a)}
            val redirect=File(root,"redirect")
            Files.createSymbolicLink(redirect.toPath(),b.toPath())
            failure("ISOLATION_REQUIRED") {SyntheticExportPolicy.metadataDirectory(redirect)}
            assertEquals("synthetic-b",owned.readText())
        } finally {root.deleteRecursively()}
    }
    @Test fun metadataCheckAcceptsTheAndroidTrustedParentAlias() {
        val root=Files.createTempDirectory("synthetic-export-alias-").toFile()
        try {
            val actual=File(root,"actual").also {it.mkdir()};File(actual,"journal").mkdir()
            val alias=File(root,"trusted-alias");Files.createSymbolicLink(alias.toPath(),actual.toPath())
            SyntheticExportPolicy.metadataDirectory(File(alias,"journal"))
        } finally {root.deleteRecursively()}
    }
}
