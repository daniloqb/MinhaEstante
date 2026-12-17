package com.booknookapp

import org.junit.After
import org.junit.Assert.*
import org.junit.Test

class LibraryActivationPolicyTest {
    @After fun reset() { LibraryActivationPolicy.switching=false;SyntheticTargetLeases.holders.clear() }
    private fun rejected(code: String, work: () -> Unit) {
        try {work();fail("Expected rejection")} catch(e:StorageFailure) {assertEquals(code,e.code)}
    }
    @Test fun acceptsLegacyOriginalVersionOnlyWithItsSeparateMigrationAndSchemaChecks() {
        assertTrue(LibraryActivationPolicy.schemaVersion(false,0))
        assertTrue(LibraryActivationPolicy.schemaVersion(false,2))
        assertTrue(LibraryActivationPolicy.schemaVersion(false,3))
        assertTrue(LibraryActivationPolicy.schemaVersion(true,3))
        assertFalse(LibraryActivationPolicy.schemaVersion(true,4))
        assertFalse(LibraryActivationPolicy.schemaVersion(true,0))
        assertTrue(LibraryActivationPolicy.schemaVersion(true,2))
    }
    @Test fun acceptsDirectOwnedV2SchemaWithoutInventingMigrationRecords() {
        assertTrue(LibraryActivationPolicy.schemaHistory(true,emptySet()))
        assertTrue(LibraryActivationPolicy.schemaHistory(true,setOf(1,2)))
        assertFalse(LibraryActivationPolicy.schemaHistory(false,emptySet()))
        assertFalse(LibraryActivationPolicy.schemaHistory(true,setOf(1)))
        assertTrue(LibraryActivationPolicy.schemaHistory(true,setOf(1,2,3)))
        assertTrue(LibraryActivationPolicy.schemaHistory(true,setOf(3)))
        assertFalse(LibraryActivationPolicy.schemaHistory(false,setOf(3)))
        assertFalse(LibraryActivationPolicy.schemaHistory(true,setOf(1,2,3,4)))
    }
    @Test fun requiresConfirmationAndCurrentSelection() {
        rejected("EXPLICIT_INTENT_REQUIRED") { LibraryActivationPolicy.selection("original","original",0,0,false) }
        rejected("STALE_SELECTION") { LibraryActivationPolicy.selection("original","restored",0,0,true) }
        rejected("STALE_SELECTION") { LibraryActivationPolicy.selection("original","original",1,0,true) }
        LibraryActivationPolicy.selection("original","original",1,1,true)
    }
    @Test fun rejectsEveryIncompatibleOwner() {
        rejected("OPERATION_CONFLICT") { LibraryActivationPolicy.idle(true,false,false) }
        rejected("OPERATION_CONFLICT") { LibraryActivationPolicy.idle(false,true,false) }
        rejected("OPERATION_CONFLICT") { LibraryActivationPolicy.idle(false,false,true) }
        LibraryActivationPolicy.idle(false,false,false)
    }
    @Test fun durableHandoverBlocksNewExportAndRestoreLeases() {
        val owner=BackupExportOwnership();LibraryActivationPolicy.switching=true
        assertFalse(owner.acquire("late-export"))
        rejected("OPERATION_CONFLICT") { SyntheticTargetLeases.holders.putIfAbsent("target","late-restore") }
        assertTrue(SyntheticTargetLeases.holders.isEmpty());assertNull(owner.get())
        LibraryActivationPolicy.switching=false
        assertTrue(owner.acquire("new-process-export"));assertNull(SyntheticTargetLeases.holders.putIfAbsent("target","new-process-restore"))
        assertTrue(owner.release("new-process-export"))
    }
}
