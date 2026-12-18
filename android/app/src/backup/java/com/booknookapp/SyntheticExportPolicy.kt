package com.booknookapp

import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.io.File

/** No Android dependencies: the security decisions are exercised by JVM tests. */
internal object SyntheticExportPolicy {
    const val PACKAGE = "com.booknookapp.restoretest"
    fun originalDevEnabled(debug: Boolean, packageName: String) = debug && packageName == "com.booknookapp.dev"
    fun require(ok: Boolean, code: String = "ISOLATION_REQUIRED") { if (!ok) throw BackupZipProof.Failure(code) }
    fun target(value: String): String {
        require(runCatching { UUID.fromString(value).toString() == value }.getOrDefault(false), "INVALID_REFERENCE")
        return value
    }
    fun gate(debug: Boolean, packageName: String, applicationId: String, markerId: String, synthetic: Boolean,
             dataDirName: String, filesParentMatches: Boolean) {
        require(BackupAppPolicy.enabled(true,debug,packageName,applicationId,markerId,false,synthetic,dataDirName,filesParentMatches))
    }
    data class Binding(val target: String, val tree: String, val bookId: Long, val bookUuid: String,
        val attachmentId: String, val reference: String, val type: String, val format: String, val size: Long, val sha256: String)
    /** Membership is supplied by the owned SQLite snapshot, never an interface inventory or old manifest. */
    fun currentBook(nativeBooks: Map<Long,String>, id: Long, uuid: String) {
        require(id>0 && uuid.isNotBlank() && nativeBooks[id]==uuid,"OWNERSHIP_MISMATCH")
    }
    fun currentCover(target:String,path:String,original:Set<String>) {
        require(path in original || path.matches(Regex("covers/library-$target-cover_[a-zA-Z0-9_.-]+")),"OWNERSHIP_MISMATCH")
    }
    fun sameOwnership(expected: Binding, observed: Binding) { require(expected == observed, "OWNERSHIP_MISMATCH") }
    /** AttachmentLinkIntent carries identity/intent, not format. The native import
     * spec and committed SQLite attachment supply and independently prove format.
     */
    fun currentLink(spec: ImportSpec, version: Int, intent: String, bookId: Long, bookUuid: String, type: String) {
        require(version == 1 && intent in setOf("attach", "replace") && spec.catalogId.isNotEmpty()
            && bookId > 0 && spec.bookId == bookId && bookUuid.isNotEmpty() && spec.bookUuid == bookUuid
            && spec.category == type, "OWNERSHIP_MISMATCH")
    }
    fun session(expectedTarget: String, expectedToken: String, expiresAt: Long, target: String, token: String, now: Long,
                cleanup: Boolean = false) {
        require(expectedTarget == target && expectedToken == token, "INVALID_SESSION")
        require(cleanup || now < expiresAt, "SESSION_EXPIRED")
    }
    fun revision(expected: String, actual: String) { require(expected == actual, "CONFLICT") }
    fun owner(target: String, state: String, recordedTarget: String, expectedDatabase: String, recordedDatabase: String) {
        require(state=="PREPARED" && target==recordedTarget && expectedDatabase==recordedDatabase)
    }
    fun exportJournal(stages: List<String>) {require(stages.all { it in setOf("completed","cancelled","failed") },"RECOVERY_REQUIRED")}
    fun journalOwner(target: String, recordedTarget: String, operationId: String, revision: String) {
        require(target == recordedTarget, "OWNERSHIP_MISMATCH")
        require(operationId.matches(Regex("backup-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}"))
            && revision.matches(Regex("[a-f0-9]{64}")), "RECOVERY_REQUIRED")
    }
    fun writable(stage: String) { require(stage in setOf("destination-selected", "preparing"), "CONFLICT") }
    /** Check links before AtomicFile is allowed to read an owner/journal from this directory. */
    fun metadataDirectory(directory: File) {
        val parent = directory.parentFile ?: throw BackupZipProof.Failure("ISOLATION_REQUIRED")
        require(directory.canonicalFile == File(parent.canonicalFile,directory.name))
        directory.listFiles().orEmpty().forEach { file ->
            require(file.canonicalFile == File(directory.canonicalFile,file.name))
        }
    }
}

/** The existing restore lease map is shared, so export cannot overlap staging/recovery for this target. */
internal object SyntheticTargetLeases { val holders = object : ConcurrentHashMap<String, String>() {
    override fun putIfAbsent(key: String, value: String): String? = synchronized(LibraryActivationPolicy.monitor) {
        if (LibraryActivationPolicy.switching) throw StorageFailure("OPERATION_CONFLICT")
        super.putIfAbsent(key,value)
    }
} }
