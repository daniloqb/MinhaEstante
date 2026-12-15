package com.booknookapp

import android.content.*
import android.os.*
import androidx.media3.common.util.UnstableApi
import com.getcapacitor.*
import com.getcapacitor.annotation.CapacitorPlugin
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

@UnstableApi
@CapacitorPlugin(name="Audiobook")
class AudiobookPlugin:Plugin() {
    private val observer:(JSObject)->Unit={notifyListeners("audioState",it)}
    override fun load() {super.load();AudiobookService.observers.add(observer)}
    private fun gate() {check(AudioPolicy.enabled(BuildConfig.AUDIOBOOK_ENABLED,context.packageName));BackupAppEnvironment.assert(context)}
    @PluginMethod fun available(call:PluginCall) {call.resolve(JSObject().put("enabled",runCatching{gate();true}.getOrDefault(false)))}
    @PluginMethod fun open(call:PluginCall) {
        try {gate();check(call.getString("interaction")=="user-initiated");check(!call.data.has("uri") && !call.data.has("path") && !call.data.has("storageReference"))}
        catch(_:Exception){call.reject("UNAVAILABLE");return}
        synchronized(AudiobookService::class.java) {if(AudiobookService.opening){call.reject("BUSY");return};AudiobookService.opening=true}
        // Different from checkpoint worker: the stop barrier must be allowed to drain that worker.
        Thread(work@{
            var opened:NativeReaderAccess.Opened?=null
            try {
                val existing=AudiobookService.current
                val catalog=call.getString("catalogId")?:"original"
                val bookId=call.getInt("bookId")?.toLong()?:0L
                val uuid=call.getString("bookUuid").orEmpty();val attachmentId=call.getString("attachmentId").orEmpty()
                if(existing!=null && existing.matches(catalog,bookId,uuid,attachmentId)) {
                    existing.validateResume()
                    AudiobookService.main.post {
                        if(AudiobookService.current===existing && existing.matches(catalog,bookId,uuid,attachmentId))call.resolve(existing.state())
                        else call.reject("UNAVAILABLE")
                    }
                    return@work
                }
                AudiobookService.stopAndWait()
                opened=NativeReaderAccess.open(context,bridge,call,"audio")
                android.system.Os.lseek(opened.document.descriptor.fileDescriptor,0,android.system.OsConstants.SEEK_SET)
                val initial=AudioCheckpointStore(context,opened).load()
                val ready=CountDownLatch(1);var failure:Throwable?=null;val cancelled=AtomicBoolean()
                val access=opened
                AudiobookService.main.post {
                    val intent=Intent(context,AudiobookService::class.java).setAction(androidx.media3.session.MediaSessionService.SERVICE_INTERFACE)
                    val deadline=SystemClock.elapsedRealtime()+25_000
                    val attach=object:Runnable {
                        override fun run() {
                            if(cancelled.get())return
                            val service=AudiobookService.current
                            if(service==null && SystemClock.elapsedRealtime()<deadline){AudiobookService.main.postDelayed(this,25);return}
                            try {check(service!=null);service.load(access,initial);call.resolve(service.state())}
                            catch(e:Exception){failure=e;service?.finish{}}
                            finally {ready.countDown()}
                        }
                    }
                    try {context.startService(intent);AudiobookService.main.post(attach)}
                    catch(e:Exception){failure=e;ready.countDown()}
                }
                if(!ready.await(30,TimeUnit.SECONDS)){cancelled.set(true);AudiobookService.main.post{AudiobookService.current?.finish{}};throw IllegalStateException("OPEN_TIMEOUT")}
                if(failure!=null)throw IllegalStateException("OPEN_FAILED")
                opened=null // Service now owns the descriptor/lease.
            } catch(_:Exception) {runCatching{opened?.document?.close()};call.reject("UNAVAILABLE")}
            finally {AudiobookService.opening=false}
        },"audiobook-open").start()
    }
    @PluginMethod fun status(call:PluginCall) {AudiobookService.main.post {call.resolve(AudiobookService.current?.state()?:AudiobookService.lastState)}}
    @PluginMethod fun control(call:PluginCall) {
        try{gate()}catch(_:Exception){call.reject("UNAVAILABLE");return}
        AudiobookService.main.post {
            val service=AudiobookService.current
            if(service==null){call.reject("UNAVAILABLE");return@post}
            val state=service.state()
            if(call.getString("catalogId")!=state.optString("catalogId") || call.getString("attachmentId")!=state.optString("attachmentId")) {call.reject("CATALOG_CHANGED");return@post}
            try {
                val action=call.getString("action")?:error("INVALID_COMMAND")
                if(action=="stop")service.finish{e->if(e==null)call.resolve(JSObject().put("active",false))else call.reject("SAVE_FAILED")}
                else if(action=="checkpoint")service.flush{e->if(e==null)call.resolve(service.state())else call.reject("SAVE_FAILED")}
                else {service.command(action,if(call.data.has("value"))call.data.getDouble("value") else null);call.resolve(service.state())}
            } catch(_:Exception){call.reject("UNAVAILABLE")}
        }
    }
    override fun handleOnDestroy() {AudiobookService.observers.remove(observer);super.handleOnDestroy()}
}
