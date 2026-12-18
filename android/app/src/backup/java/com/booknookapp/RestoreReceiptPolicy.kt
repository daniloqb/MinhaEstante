package com.booknookapp

/** Same durable lifecycle for v1 and v2; historical v2 records omit sourceVersion. */
internal object RestoreReceiptPolicy {
    fun sourceVersion(value: Int?): Int = (value ?: 2).also {
        if(it !in 1..4)throw StorageFailure("RECOVERY_REQUIRED")
    }
    fun assertReconciled(recordCount:Int, commitCount:Int, state:String, version:Int?, receiptVersion:Int?,
        sameOperation:Boolean, sameReceipt:Boolean) {
        if(recordCount!=1 || commitCount!=1 || state!="RECONCILED" || !sameOperation || !sameReceipt
            || sourceVersion(version)!=sourceVersion(receiptVersion))throw StorageFailure("RECOVERY_REQUIRED")
    }
    fun historicalLegacy(version:Int?, lifecycle:String?) = version==1 && lifecycle!="journaled"
}
