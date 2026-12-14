package com.booknookapp

/** Decisions only. No timers, storage cleanup, destination writes or bibliographic mutations. */
internal object BackupExportRecoveryPolicy {
    private val protectedTargets = setOf("56bd960e-fee2-4d32-81ea-f75410ea9820", "ee241fe4-f056-4d35-9dff-95ea735b3038")
    fun protected(target: String) = target in protectedTargets
    data class Facts(val stage: String, val destination: Boolean, val entries: Boolean, val receipt: Boolean,
        val previousContext: Boolean, val active: Boolean, val sourceCurrent: Boolean, val protected: Boolean,
        val audited: Boolean = false, val verifiedNow: Boolean = false,
        val administrative: Boolean = false, val canReconcile: Boolean = true)
    data class Decision(val reason: String, val actions: List<String> = emptyList())
    fun pending(f: Facts) = when (f.stage) {
        "completed" -> false
        "abandoned" -> !f.audited
        "closed-unconfirmed" -> !f.audited
        "failed", "cancelled" -> f.destination || f.entries || f.receipt
        else -> true
    }
    fun decide(f: Facts): Decision = when {
        f.active -> Decision("ACTIVE_OPERATION")
        f.protected -> Decision("HISTORICAL_READ_ONLY")
        !f.sourceCurrent -> Decision("SOURCE_REVIEW_REQUIRED")
        !pending(f) -> Decision("RESOLVED")
        f.stage == "selecting" && !f.destination && !f.entries && !f.receipt && f.previousContext -> Decision("SELECTION_ABANDONED", listOf("close"))
        f.destination && f.receipt -> Decision(if (f.verifiedNow) {if(f.canReconcile) "VERIFIED_NOW" else "VERIFIED_OUTPUT_ONLY"} else "VERIFICATION_REQUIRED",
            if (f.verifiedNow && f.canReconcile) listOf("verify", "reconcile") else listOf("verify"))
        f.administrative && f.destination && !f.receipt && f.stage in setOf("failed","cancelled") -> Decision("ENDED_UNCONFIRMED",listOf("inspect","retire"))
        f.administrative && f.destination -> Decision("NEEDS_REVIEW",listOf("inspect"))
        else -> Decision("NEEDS_REVIEW")
    }
}
