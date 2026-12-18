package com.booknookapp

/** DEV operation authorization, bounded separately for human selection and actual I/O. */
internal class BackupExportTiming {
    companion object {
        const val SELECTION_MS = 20L * 60 * 1000
        const val TRANSFER_MS = 10L * 60 * 1000
    }
    private var operation: String? = null
    private var deadline = 0L
    private var transferring = false
    fun selecting(id: String, now: Long) { operation=id; deadline=now+SELECTION_MS; transferring=false }
    fun selected(id: String, now: Long) {
        check(id,now)
        if (transferring) throw BackupZipProof.Failure("CONFLICT")
        transferring=true; deadline=now+TRANSFER_MS
    }
    fun check(id: String, now: Long) {
        if(operation!=id) throw BackupZipProof.Failure("CONFLICT")
        if(now>=deadline) throw BackupZipProof.Failure("SESSION_EXPIRED")
    }
}
