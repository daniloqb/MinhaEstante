package com.booknookapp

import org.junit.Assert.*
import org.junit.Test

class BackupAppPolicyTest {
    @Test fun homologationUsesCapabilityAndPhysicalIdentityWithoutDebug() {
        val p=BackupAppPolicy.HOMOLOGATION
        assertTrue(BackupAppPolicy.enabled(true,false,p,p,p,true,false,p,true))
        assertFalse(BackupAppPolicy.enabled(false,false,p,p,p,true,false,p,true))
        assertFalse(BackupAppPolicy.enabled(true,false,p,"com.booknookapp",p,true,false,p,true))
        assertFalse(BackupAppPolicy.enabled(true,false,p,p,p,true,false,"com.booknookapp",true))
        assertFalse(BackupAppPolicy.enabled(true,false,p,p,p,true,false,p,false))
        assertFalse(BackupAppPolicy.enabled(true,false,p,p,p,false,true,p,true))
    }
    @Test fun primaryRequiresReleaseCapabilityAndItsOwnPhysicalIdentity() {
        val p=BackupAppPolicy.PRIMARY
        assertTrue(BackupAppPolicy.enabled(true,false,p,p,p,true,false,p,true))
        assertFalse(BackupAppPolicy.enabled(false,false,p,p,p,true,false,p,true))
        assertFalse(BackupAppPolicy.enabled(true,true,p,p,p,true,false,p,true))
        assertFalse(BackupAppPolicy.enabled(true,false,p,p,BackupAppPolicy.HOMOLOGATION,true,false,p,true))
        assertFalse(BackupAppPolicy.enabled(true,false,p,p,p,false,true,p,true))
        assertFalse(BackupAppPolicy.enabled(true,false,p,p,p,true,false,BackupAppPolicy.HOMOLOGATION,true))
        assertFalse(BackupAppPolicy.enabled(true,false,p,p,p,true,false,p,false))
        assertTrue(BackupAppPolicy.runtimeAssets(p))
        assertTrue(BackupAppPolicy.runtimeAssets(BackupAppPolicy.HOMOLOGATION))
        assertFalse(BackupAppPolicy.runtimeAssets("com.booknookapp.restoretest"))
    }
}
