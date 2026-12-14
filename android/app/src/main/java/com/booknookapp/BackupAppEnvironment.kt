package com.booknookapp

import android.content.Context
import org.json.JSONObject
import java.io.File

/** Build capability plus the app's own physical sandbox. A JS argument never grants this authority. */
internal object BackupAppPolicy {
    const val HOMOLOGATION = "com.booknookapp.homolog"
    fun enabled(feature: Boolean, debug: Boolean, pkg: String, compiled: String, marker: String,
        isolated: Boolean, synthetic: Boolean, dataDirName: String, parentMatches: Boolean) =
        feature && pkg == compiled && marker == pkg && dataDirName == pkg && parentMatches && when(pkg) {
            HOMOLOGATION -> isolated && !synthetic
            "com.booknookapp.dev" -> debug && isolated && !synthetic
            "com.booknookapp.restoretest" -> debug && synthetic && !isolated
            else -> false
        }
}

internal object BackupAppEnvironment {
    fun ordinary(context: Context) = context.packageName in setOf("com.booknookapp.dev", BackupAppPolicy.HOMOLOGATION)
    fun assert(context: Context) {
        val homologation = context.packageName == BackupAppPolicy.HOMOLOGATION
        val marker = JSONObject(context.assets.open(if(homologation) "backup-runtime-build.json" else "restore-synthetic-build.json")
            .bufferedReader().use { it.readText() })
        if (!BackupAppPolicy.enabled(BuildConfig.BACKUP_ENABLED, BuildConfig.DEBUG, context.packageName, BuildConfig.APPLICATION_ID,
                marker.optString("applicationId"), if(homologation) marker.optBoolean("isolated") else marker.optBoolean("isolatedDev"),
                marker.optBoolean("synthetic"), File(context.applicationInfo.dataDir).name,
                context.filesDir.canonicalFile.parentFile == File(context.applicationInfo.dataDir).canonicalFile))
            throw StorageFailure("ISOLATION_REQUIRED")
    }
}
