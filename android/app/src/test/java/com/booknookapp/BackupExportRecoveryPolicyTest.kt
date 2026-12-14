package com.booknookapp

import org.junit.Assert.*
import org.junit.Test

class BackupExportRecoveryPolicyTest {
    private val abandoned = BackupExportRecoveryPolicy.Facts("selecting",false,false,false,true,false,true,false)
    private fun actions(f: BackupExportRecoveryPolicy.Facts) = BackupExportRecoveryPolicy.decide(f).actions
    @Test fun onlyAnEndedContextWithNoDestinationEntriesOrReceiptCanClose() {
        assertEquals(listOf("close"),actions(abandoned))
        for(f in listOf(abandoned.copy(previousContext=false),abandoned.copy(destination=true),abandoned.copy(entries=true),abandoned.copy(receipt=true)))
            assertFalse(actions(f).contains("close"))
    }
    @Test fun activityOrLeaseBlocksEveryMutationEvenWithAValidReceipt() {
        assertTrue(actions(abandoned.copy(active=true)).isEmpty())
        assertTrue(actions(abandoned.copy(active=true,destination=true,receipt=true,verifiedNow=true)).isEmpty())
    }
    @Test fun aKnownZipRequiresFreshVerificationBeforeReconciliation() {
        val known = abandoned.copy(stage="verified-awaiting-snapshot",destination=true,entries=true,receipt=true)
        assertEquals(listOf("verify"),actions(known))
        assertEquals(listOf("verify","reconcile"),actions(known.copy(verifiedNow=true)))
        assertFalse(actions(known).contains("close"))
    }
    @Test fun partialOrUnconfirmedOutputsRemainBlockedIncludingCancelledAndFailed() {
        for(stage in listOf("selecting","destination-selected","writing","closed-unverified","failed","cancelled")) {
            val f = abandoned.copy(stage=stage,destination=true)
            assertTrue(BackupExportRecoveryPolicy.pending(f)); assertTrue(actions(f).isEmpty())
        }
    }
    @Test fun repeatedDurableDecisionsOfferNoFurtherMutationAndUnblockIndependentExports() {
        val closed = abandoned.copy(stage="abandoned",audited=true)
        assertFalse(BackupExportRecoveryPolicy.pending(closed)); assertTrue(actions(closed).isEmpty())
        assertTrue(BackupExportRecoveryPolicy.pending(closed.copy(audited=false)))
        val completed = closed.copy(stage="completed",destination=true,receipt=true)
        assertFalse(BackupExportRecoveryPolicy.pending(completed));assertTrue(actions(completed).isEmpty())
    }
    @Test fun aChangedSourceCannotBeReconciledOrClosed() {
        assertTrue(actions(abandoned.copy(sourceCurrent=false)).isEmpty())
        assertTrue(actions(abandoned.copy(sourceCurrent=false,destination=true,receipt=true,verifiedNow=true)).isEmpty())
        val operation="backup-12345678-1234-1234-1234-123456789abc"
        try {SyntheticExportPolicy.journalOwner("b","a",operation,"a".repeat(64));fail("Foreign catalog accepted")}
        catch(e:BackupZipProof.Failure) {assertEquals("OWNERSHIP_MISMATCH",e.code)}
    }
    @Test fun historicalAAndDCannotBeChangedEvenWhenClosureWouldOtherwiseBeSafe() {
        for(target in listOf("56bd960e-fee2-4d32-81ea-f75410ea9820","ee241fe4-f056-4d35-9dff-95ea735b3038")) {
            assertTrue(BackupExportRecoveryPolicy.protected(target))
            assertTrue(actions(abandoned.copy(protected=BackupExportRecoveryPolicy.protected(target))).isEmpty())
        }
    }
    @Test fun administrativeClosureRequiresTerminalUnconfirmedOutputAndNativeQuiescence() {
        val ended=abandoned.copy(stage="failed",destination=true,previousContext=false,administrative=true)
        assertEquals(listOf("inspect","retire"),actions(ended))
        assertTrue(BackupExportRecoveryPolicy.pending(ended))
        for(f in listOf(ended.copy(active=true),ended.copy(protected=true),ended.copy(sourceCurrent=false)))assertTrue(actions(f).isEmpty())
        for(stage in listOf("selecting","writing","closed-unverified","unknown"))assertFalse(actions(ended.copy(stage=stage)).contains("retire"))
        assertFalse(actions(ended.copy(receipt=true)).contains("retire"))
        assertFalse(actions(ended.copy(administrative=false)).contains("retire"))
    }
    @Test fun administrativeClosureDoesNotDeclareACompletedBackupAndNeedsDurableAudit() {
        val retired=abandoned.copy(stage="closed-unconfirmed",destination=true,administrative=true,audited=true)
        assertFalse(BackupExportRecoveryPolicy.pending(retired));assertTrue(actions(retired).isEmpty())
        assertTrue(BackupExportRecoveryPolicy.pending(retired.copy(audited=false)))
    }
    @Test fun outputProofWithoutSourceProofNeverOffersReconciliation() {
        val output=abandoned.copy(stage="failed",destination=true,receipt=true,verifiedNow=true,canReconcile=false)
        assertEquals(listOf("verify"),actions(output))
        assertEquals("VERIFIED_OUTPUT_ONLY",BackupExportRecoveryPolicy.decide(output).reason)
    }
}
