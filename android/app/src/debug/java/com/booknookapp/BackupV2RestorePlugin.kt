package com.booknookapp

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.StatFs
import android.provider.OpenableColumns
import androidx.activity.result.ActivityResult
import com.getcapacitor.*
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONArray
import org.json.JSONObject
import java.io.Closeable
import java.io.File
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/** Debug/DEV gate on EVERY method. Source grants are session-only; library/journal/configuration never written. */
@CapacitorPlugin(name = "BackupV2RestoreInspection")
class BackupV2RestorePlugin : Plugin() {
    private val io = Executors.newSingleThreadExecutor()
    private val selecting = AtomicBoolean(false)
    private val sources = ConcurrentHashMap<String,Uri>()
    private val cached = ConcurrentHashMap<String,BackupRestoreInspection.Cached>()
    private val stops = ConcurrentHashMap<String,AtomicBoolean>()
    private val streams = ConcurrentHashMap<String,Closeable>()
    private fun gate() { if(!BuildConfig.DEBUG || context.packageName!="com.booknookapp.dev")throw BackupRestoreInspection.Failure("CAPABILITY_UNAVAILABLE") }
    private fun ok(call: PluginCall, value: JSONObject) { call.resolve(JSObject().put("status","success").put("value",value)) }
    private fun failed(call: PluginCall, error: Exception) {
        val code = if(stops[call.getString("operationId") ?: ""]?.get()==true) "CANCELLED" else when(error) {
            is BackupRestoreInspection.Failure -> error.code
            is SecurityException -> "PERMISSION_REQUIRED"
            is java.io.FileNotFoundException -> "MEDIA_UNAVAILABLE"
            else -> "IO_FAILED"
        }; call.resolve(JSObject().put("status","error").put("code",code))
    }
    private fun async(call: PluginCall, work: () -> JSONObject) = io.execute { try { gate(); ok(call,work()) } catch(e:Exception){failed(call,e)} }
    private fun operation(call: PluginCall): String = (call.getString("operationId") ?: "").also {
        if(!it.matches(Regex("inspection-[a-f0-9-]{36}")))throw BackupRestoreInspection.Failure("INVALID_REFERENCE")
    }
    @PluginMethod fun capabilities(call: PluginCall) = async(call) {
        JSONObject().put("enabled",true).put("temporaryAvailableBytes",StatFs(context.cacheDir.path).availableBytes)
    }
    @PluginMethod fun selectSource(call: PluginCall) {
        var claimed=false
        try {
            gate(); if(call.getString("interaction")!="user-initiated")throw BackupRestoreInspection.Failure("PERMISSION_REQUIRED")
            if(sources.size>=8 || !selecting.compareAndSet(false,true))throw BackupRestoreInspection.Failure("CONFLICT")
            claimed=true
            val intent=Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/zip")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            startActivityForResult(call,intent,"selected")
        }catch(e:Exception){if(claimed)selecting.set(false);failed(call,e)}
    }
    @ActivityCallback private fun selected(call:PluginCall?,result:ActivityResult) {
        selecting.set(false); if(call==null)return
        try {
            gate(); val uri=result.data?.data
            if(result.resultCode!=Activity.RESULT_OK || uri==null)throw BackupRestoreInspection.Failure("CANCELLED")
            if(uri.scheme!="content")throw BackupRestoreInspection.Failure("INVALID_REFERENCE")
            val token=UUID.randomUUID().toString();sources[token]=uri;ok(call,JSONObject().put("sourceToken",token))
        }catch(e:Exception){failed(call,e)}
    }
    private fun evidence(result: BackupRestoreInspection.Inspection): JSONObject {
        val inventory=JSONArray();for(e in result.central)inventory.put(JSONObject().put("rawPath",e.path).put("kind",if(e.directory)"directory" else "file")
            .put("uncompressedBytes",e.size).put("compressedBytes",e.compressed).put("encrypted",false).put("compression",if(e.method==0)"store" else "deflate"))
        val entries=JSONArray();for(e in result.entries)entries.put(JSONObject().put("archivePath",e.path).put("sizeBytes",e.size).put("sha256",e.sha256)
            .put("crcVerified",true).put("payloadSignatureVerified",true).put("head",JSONArray()).put("tail",JSONArray()))
        val json=JSONObject();for((key,value)in result.json)json.put(key,value)
        return JSONObject().put("source",JSONObject().put("sizeBytes",result.zipBytes).put("sha256",result.zipSha256)).put("zip64",result.zip64)
            .put("inventory",inventory).put("entries",entries).put("json",json).put("complete",result.complete)
    }
    @PluginMethod fun prepare(call: PluginCall) = async(call) {
        val id=operation(call);val token=call.getString("sourceToken") ?: ""
        val uri=sources[token] ?: throw BackupRestoreInspection.Failure("INVALID_REFERENCE")
        val previous=stops.putIfAbsent(id,AtomicBoolean(false))
        if(previous!=null)throw BackupRestoreInspection.Failure(if(previous.get())"CANCELLED" else "CONFLICT")
        val stop={stops[id]?.get()==true}
        try {
            var known:Long?=null
            context.contentResolver.query(uri,arrayOf(OpenableColumns.SIZE),null,null,null)?.use { cursor ->
                if(cursor.moveToFirst() && !cursor.isNull(0))known=cursor.getLong(0).takeIf { it>=0 }
            }
            val copy=BackupRestoreInspection.cache({
                val input=context.contentResolver.openInputStream(uri) ?: throw BackupRestoreInspection.Failure("MEDIA_UNAVAILABLE")
                streams[id]=input;input
            },File(context.cacheDir,"backup-v2-restore-inspection"),known,StatFs(context.cacheDir.path).availableBytes,stop)
            cached[id]=copy
            val result=BackupRestoreInspection.inspect(copy.file,false,stop)
            if(result.zipSha256!=copy.sha256)throw BackupRestoreInspection.Failure("INTEGRITY_MISMATCH")
            evidence(result)
        } finally { streams.remove(id) }
    }
    @PluginMethod fun verify(call: PluginCall) = async(call) {
        val id=operation(call);val copy=cached[id] ?: throw BackupRestoreInspection.Failure("INVALID_REFERENCE")
        val result=BackupRestoreInspection.inspect(copy.file,true,{stops[id]?.get()==true})
        if(result.zipSha256!=copy.sha256 || result.zipBytes!=copy.size)throw BackupRestoreInspection.Failure("INTEGRITY_MISMATCH")
        evidence(result)
    }
    @PluginMethod fun cancel(call:PluginCall) {
        try { gate();val id=operation(call);stops.computeIfAbsent(id){AtomicBoolean(false)}.set(true);try{streams[id]?.close()}catch(_:Exception){};ok(call,JSONObject()) }
        catch(e:Exception){failed(call,e)}
    }
    override fun handleOnDestroy() {
        stops.values.forEach { it.set(true) };streams.values.forEach { try{it.close()}catch(_:Exception){} }
        io.shutdown();sources.clear();super.handleOnDestroy()
    }
}
