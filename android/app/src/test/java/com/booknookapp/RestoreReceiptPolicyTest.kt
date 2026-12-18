package com.booknookapp

import org.junit.Assert.*
import org.junit.Test

/** JVM policy only. Native SQLite/SAF lifecycle requires a separate device run. */
class RestoreReceiptPolicyTest {
    @Test fun acceptsSupportedVersionsWithTheSameReceiptProof() {
        for(version in listOf(null,1,2,3,4)) {
            RestoreReceiptPolicy.assertReconciled(1,1,"RECONCILED",version,version,true,true)
            assertEquals(version ?: 2,RestoreReceiptPolicy.sourceVersion(version))
        }
    }
    @Test fun refusesMissingMismatchedOrUnreconciledReceipts() {
        val invalid=listOf<()->Unit>(
            {RestoreReceiptPolicy.assertReconciled(0,1,"RECONCILED",1,1,true,true)},
            {RestoreReceiptPolicy.assertReconciled(1,0,"RECONCILED",1,1,true,true)},
            {RestoreReceiptPolicy.assertReconciled(1,1,"DOMAIN_COMMITTING",1,1,true,true)},
            {RestoreReceiptPolicy.assertReconciled(1,1,"RECONCILED",1,2,true,true)},
            {RestoreReceiptPolicy.assertReconciled(1,1,"RECONCILED",1,1,false,true)},
            {RestoreReceiptPolicy.assertReconciled(1,1,"RECONCILED",1,1,true,false)},
            {RestoreReceiptPolicy.assertReconciled(1,1,"RECONCILED",3,2,true,true)},
            {RestoreReceiptPolicy.assertReconciled(1,1,"RECONCILED",2,3,true,true)},
            {RestoreReceiptPolicy.assertReconciled(1,1,"RECONCILED",5,5,true,true)})
        for(check in invalid) {
            try{check();fail()}catch(e:StorageFailure){assertEquals("RECOVERY_REQUIRED",e.code)}
        }
    }
    @Test fun journaledV1NeverUsesTheHistoricalNoJournalExemption() {
        assertFalse(RestoreReceiptPolicy.historicalLegacy(null,null))
        assertTrue(RestoreReceiptPolicy.historicalLegacy(1,null))
        assertFalse(RestoreReceiptPolicy.historicalLegacy(1,"journaled"))
        assertFalse(RestoreReceiptPolicy.historicalLegacy(2,null))
    }
}
