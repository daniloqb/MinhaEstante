package com.booknookapp

/** One native start barrier shared with export ownership and restore target leases. */
internal object LibraryActivationPolicy {
    val monitor = Any()
    @Volatile var switching = false
    // Isolated restore installs the complete generated v2 DDL directly. Unlike the
    // migrated original, those owned targets legitimately have an empty history table.
    fun schemaVersion(restored: Boolean, version: Int) = version==2 || !restored && version==0
    fun schemaHistory(restored: Boolean, versions: Set<Int>) = versions==setOf(1,2) || restored && versions.isEmpty()
    fun selection(active: String, expected: String, generation: Long, expectedGeneration: Long, confirmed: Boolean) {
        if (!confirmed) throw StorageFailure("EXPLICIT_INTENT_REQUIRED")
        if (active != expected || generation != expectedGeneration) throw StorageFailure("STALE_SELECTION")
    }
    fun idle(exportBusy: Boolean, leases: Boolean, importBusy: Boolean) {
        if (exportBusy || leases || importBusy) throw StorageFailure("OPERATION_CONFLICT")
    }
}
