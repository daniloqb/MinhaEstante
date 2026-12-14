package com.booknookapp

import android.content.Context

internal object IsolatedRestorePolicy {
    fun acquisitionError(active:Boolean,pending:List<Pair<String,String>>,target:String,recovery:String?):String? =
        if(active) "OPERATION_CONFLICT" else if(pending.isNotEmpty() && pending.none{(id,op)->id==target && op==recovery}) "RECOVERY_REQUIRED" else null

    fun enabled(debug:Boolean,pkg:String,compiled:String,marker:String,isolatedDev:Boolean,synthetic:Boolean,dataDirName:String,parentMatches:Boolean) =
        BackupAppPolicy.enabled(true,debug,pkg,compiled,marker,isolatedDev,synthetic,dataDirName,parentMatches)
}

/** Explicit second composition of the existing executor, never an active-library destination. */
internal object IsolatedRestoreEnvironment {
    fun ordinary(context: Context) = BackupAppEnvironment.ordinary(context)
    fun parent(context: Context) = if (ordinary(context)) "restore-dev-v1" else "restore-synthetic-v1"
    fun database(context: Context, target: String) = BackupRestoreDatabase.name(target, ordinary(context))
    fun assert(context: Context) {
        BackupAppEnvironment.assert(context)
    }
}
