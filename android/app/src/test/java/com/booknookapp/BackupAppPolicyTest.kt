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
        assertFalse(BackupAppPolicy.enabled(true,false,"com.booknookapp","com.booknookapp","com.booknookapp",true,false,"com.booknookapp",true))
    }
}
