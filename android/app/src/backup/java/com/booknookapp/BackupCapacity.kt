package com.booknookapp

import android.content.Context
import android.os.StatFs

/** Bounded by the existing streaming inspector, not the JavaScript heap or a provider promise. */
internal object BackupCapacity {
    const val TOTAL = 101L * 1024 * 1024
    const val ZIP = 104L * 1024 * 1024
    const val ENTRIES = 1024
    const val JOURNAL = 4 * 1024 * 1024
    const val SNAPSHOT = 8 * 1024 * 1024
    const val RESERVE = 16L * 1024 * 1024
    fun privateSpace(context: Context, remaining: Long = 0) {
        if(remaining < 0 || StatFs(context.filesDir.path).availableBytes < remaining + RESERVE)
            throw StorageFailure("INSUFFICIENT_SPACE")
    }
    fun failure(error: Exception): String? {
        var cause: Throwable? = error
        while(cause != null) {
            if(cause is StorageFailure) return cause.code
            if(cause is android.system.ErrnoException && cause.errno == android.system.OsConstants.ENOSPC) return "INSUFFICIENT_SPACE"
            cause = cause.cause
        }
        return null
    }
}
