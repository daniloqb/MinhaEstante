package com.booknookapp

import org.junit.Assert.*
import org.junit.Test

class IsolatedRestorePolicyTest {
    @Test fun restoreLifecycleUsesTheExistingAppLeaseAndOnlyItsOwnPendingRecovery() {
        assertEquals("OPERATION_CONFLICT",IsolatedRestorePolicy.acquisitionError(true,emptyList(),"b",null))
        val pending=listOf("a" to "op")
        assertEquals("RECOVERY_REQUIRED",IsolatedRestorePolicy.acquisitionError(false,pending,"b",null))
        assertEquals("RECOVERY_REQUIRED",IsolatedRestorePolicy.acquisitionError(false,pending,"a",null))
        assertNull(IsolatedRestorePolicy.acquisitionError(false,pending,"a","op"))
        assertNull(IsolatedRestorePolicy.acquisitionError(false,emptyList(),"b",null))
    }

    @Test fun devNeedsItsOwnMarkerAndExactPhysicalIdentity() {
        val p="com.booknookapp.dev"
        assertTrue(IsolatedRestorePolicy.enabled(true,p,p,p,true,false,p,true))
        assertFalse(IsolatedRestorePolicy.enabled(true,p,p,p,false,true,p,true))
        assertFalse(IsolatedRestorePolicy.enabled(true,p,p,p,true,false,p,false))
        assertFalse(IsolatedRestorePolicy.enabled(true,p,p,p,true,false,"com.booknookapp",true))
    }
    @Test fun releaseAndCrossPackageCompositionRemainRejected() {
        val p="com.booknookapp.dev"
        assertFalse(IsolatedRestorePolicy.enabled(false,p,p,p,true,false,p,true))
        assertFalse(IsolatedRestorePolicy.enabled(true,p,"com.booknookapp.restoretest",p,true,false,p,true))
        assertFalse(IsolatedRestorePolicy.enabled(true,"com.booknookapp","com.booknookapp","com.booknookapp",true,true,"com.booknookapp",true))
    }
    @Test fun restoretestKeepsItsSyntheticMarkerAndDatabaseNamespace() {
        val p="com.booknookapp.restoretest";val id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        assertTrue(IsolatedRestorePolicy.enabled(true,p,p,p,false,true,p,true))
        assertFalse(IsolatedRestorePolicy.enabled(true,p,p,p,true,false,p,true))
        assertNotEquals(BackupRestoreDatabase.name(id),BackupRestoreDatabase.name(id,true))
        assertNotEquals("minha_estante_db",BackupRestoreDatabase.name(id,true))
    }
}
