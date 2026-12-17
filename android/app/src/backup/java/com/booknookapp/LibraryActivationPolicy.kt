package com.booknookapp

/** One native start barrier shared with export ownership and restore target leases. */
internal object LibraryActivationPolicy {
    val monitor = Any()
    @Volatile var switching = false
    // Old isolated v2 catalogs can have empty history. V3 is migrated only on activation.
    fun schemaVersion(restored: Boolean, version: Int) = version in setOf(2,3) || !restored && version==0
    fun schemaHistory(restored: Boolean, versions: Set<Int>) = versions==setOf(1,2) || versions==setOf(1,2,3) || restored && (versions.isEmpty() || versions==setOf(3))
    fun selection(active: String, expected: String, generation: Long, expectedGeneration: Long, confirmed: Boolean) {
        if (!confirmed) throw StorageFailure("EXPLICIT_INTENT_REQUIRED")
        if (active != expected || generation != expectedGeneration) throw StorageFailure("STALE_SELECTION")
    }
    fun idle(exportBusy: Boolean, leases: Boolean, importBusy: Boolean) {
        if (exportBusy || leases || importBusy) throw StorageFailure("OPERATION_CONFLICT")
    }
}
