package com.booknookapp

import org.junit.Assert.*
import org.junit.Test

class BackupExportTimingTest {
    private fun failure(code: String, work: () -> Unit) {try {work();fail("Expected rejection")}catch(e:BackupZipProof.Failure){assertEquals(code,e.code)}}
    @Test fun selectionCanExceedFiveMinutesWithoutConsumingTheTransferBudget() {
        val time=BackupExportTiming();time.selecting("new",100)
        val human=100+6*60*1000L
        time.selected("new",human);time.check("new",human+BackupExportTiming.TRANSFER_MS-1)
        failure("SESSION_EXPIRED"){time.check("new",human+BackupExportTiming.TRANSFER_MS)}
    }
    @Test fun selectionHasAFiniteDeadlineAndCannotReviveExpiredAuthorization() {
        val time=BackupExportTiming();time.selecting("new",100)
        failure("SESSION_EXPIRED"){time.selected("new",100+BackupExportTiming.SELECTION_MS)}
        failure("SESSION_EXPIRED"){time.check("new",100+BackupExportTiming.SELECTION_MS+1)}
    }
    @Test fun destinationCannotResetAnActiveTransferOrSwitchOperationIdentity() {
        val time=BackupExportTiming();time.selecting("a",0);time.selected("a",1)
        failure("CONFLICT"){time.selected("a",2)}
        failure("CONFLICT"){time.check("b",2)}
        failure("SESSION_EXPIRED"){time.check("a",1+BackupExportTiming.TRANSFER_MS)}
    }
}
