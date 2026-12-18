package com.booknookapp

import android.app.PendingIntent
import android.content.Intent
import android.os.*
import android.net.Uri
import androidx.media3.common.*
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.*
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.ProgressiveMediaSource
import androidx.media3.extractor.metadata.Chapter
import androidx.media3.session.*
import com.google.common.util.concurrent.Futures
import com.getcapacitor.JSObject
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.*

/** One process-wide native session. No Activity, JS timer or remote URI is needed to keep playing/saving. */
@UnstableApi
class AudiobookService:MediaSessionService() {
    companion object {
        @Volatile internal var current:AudiobookService?=null
        internal var lastState=JSObject().put("active",false)
        internal val worker=Executors.newSingleThreadExecutor {r->Thread(r,"audiobook-checkpoint").also{it.isDaemon=true}}
        internal val main=Handler(Looper.getMainLooper())
        internal val observers=CopyOnWriteArraySet<(JSObject)->Unit>()
        @Volatile internal var opening=false
        internal fun stopAndWait() {
            val service=current?:return
            check(Looper.myLooper()!=Looper.getMainLooper())
            val latch=CountDownLatch(1);var failure:Throwable?=null
            main.post {service.finish {error->failure=error;latch.countDown()}}
            if(!latch.await(20,TimeUnit.SECONDS) || !service.destroyed.await(5,TimeUnit.SECONDS) || failure!=null)throw StorageFailure("OPERATION_CONFLICT")
        }
    }
    private lateinit var player:ExoPlayer
    private val destroyed=CountDownLatch(1)
    private var session:MediaSession?=null
    @Volatile private var access:NativeReaderAccess.Opened?=null
    @Volatile private var store:AudioCheckpointStore?=null
    private var ready=false
    @Volatile private var closing=false
    private var saveInFlight=false
    private var lastSaveElapsed=0L
    private var confirmedMs=0L
    private var confirmedAt=0L
    private var failure:String?=null
    private var sleepAt=0L
    private val chapters=mutableListOf<Pair<Long,String>>()
    private val finishCallbacks=mutableListOf<(Throwable?)->Unit>()
    private val preferences by lazy {getSharedPreferences("audiobook-player-v1",MODE_PRIVATE)}
    private val switchBarrier:()->Unit={stopAndWait()}
    private val ticker=object:Runnable {
        override fun run() {
            if(!closing && access!=null) {
                if(sleepAt>0 && SystemClock.elapsedRealtime()>=sleepAt){sleepAt=0;player.pause();checkpoint(true)}
                if(player.isPlaying && SystemClock.elapsedRealtime()-lastSaveElapsed>=AudioPolicy.CHECKPOINT_MS)checkpoint()
            }
            if(!closing)main.postDelayed(this,1000)
        }
    }
    override fun onCreate() {
        super.onCreate()
        check(AudioPolicy.enabled(BuildConfig.AUDIOBOOK_ENABLED,packageName))
        BackupAppEnvironment.assert(this)
        player=ExoPlayer.Builder(this).setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_SPEECH).build(),true)
            .setHandleAudioBecomingNoisy(true).setSeekBackIncrementMs(15_000).setSeekForwardIncrementMs(15_000).setWakeMode(C.WAKE_MODE_LOCAL).build()
        val speed=preferences.getFloat("speed",1f).takeIf{it in AudioPolicy.speeds}?:1f
        player.setPlaybackSpeed(speed)
        player.addListener(object:Player.Listener {
            override fun onPlaybackStateChanged(state:Int) {
                if(closing || access==null)return
                if(state==Player.STATE_READY){ready=true;duration()?.let{total->chapters.removeAll{it.first>total}};val p=AudioPolicy.position(player.currentPosition,duration());if(p!=player.currentPosition)player.seekTo(p);checkpoint()}
                if(state==Player.STATE_ENDED){player.pause();checkpoint(true)}
                if(state==Player.STATE_IDLE && ready){player.playerError?.let{failure=if(it.errorCode in 6000..6999)"DRM_UNSUPPORTED" else "PLAYBACK_FAILED"};finish{}}
                publish()
            }
            override fun onIsPlayingChanged(isPlaying:Boolean) {if(!isPlaying && ready && !closing)checkpoint(true);publish()}
            override fun onPositionDiscontinuity(oldPosition:Player.PositionInfo,newPosition:Player.PositionInfo,reason:Int) {if(ready && !closing)checkpoint(true)}
            override fun onPlaybackParametersChanged(parameters:PlaybackParameters) {
                if(parameters.speed !in AudioPolicy.speeds){player.setPlaybackSpeed(1f);return}
                preferences.edit().putFloat("speed",parameters.speed).commit();publish()
            }
            override fun onTracksChanged(tracks:Tracks) {
                chapters.clear()
                for(group in tracks.groups)for(i in 0 until group.length) {
                    val format=group.getTrackFormat(i)
                    if(format.drmInitData!=null){fail("DRM_UNSUPPORTED");return}
                    format.metadata?.let(::readChapters)
                }
                publish()
            }
            override fun onMetadata(metadata:Metadata) {readChapters(metadata);publish()}
            override fun onPlayerError(error:PlaybackException) {fail(if(error.errorCode in 6000..6999)"DRM_UNSUPPORTED" else "PLAYBACK_FAILED")}
        })
        val activity=PendingIntent.getActivity(this,0,Intent(this,MainActivity::class.java),PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        session=MediaSession.Builder(this,player).setSessionActivity(activity).setCallback(object:MediaSession.Callback {
            override fun onConnect(session:MediaSession,controller:MediaSession.ControllerInfo):MediaSession.ConnectionResult {
                if(controller.uid!=Process.myUid() && !controller.isTrusted)return MediaSession.ConnectionResult.reject()
                val commands=Player.Commands.Builder().addAllCommands().remove(Player.COMMAND_SET_MEDIA_ITEM).remove(Player.COMMAND_CHANGE_MEDIA_ITEMS).build()
                return MediaSession.ConnectionResult.AcceptedResultBuilder(session).setAvailablePlayerCommands(commands).build()
            }
            override fun onAddMediaItems(session:MediaSession,controller:MediaSession.ControllerInfo,mediaItems:List<MediaItem>) =
                Futures.immediateFailedFuture<List<MediaItem>>(UnsupportedOperationException("LOCAL_OWNED_MEDIA_ONLY"))
        }).build()
        current=this;CatalogPlaybackLifecycle.stopAndCheckpoint=switchBarrier
        main.post(ticker)
    }
    override fun onGetSession(controllerInfo:MediaSession.ControllerInfo):MediaSession?=session
    internal fun matches(catalog:String,bookId:Long,uuid:String,attachmentId:String):Boolean {
        val identity=access?.identity?:return false
        return !closing && identity.catalogId==catalog && identity.bookId==bookId && identity.bookUuid==uuid && identity.attachmentId==attachmentId
    }
    internal fun validateResume() {check(!closing);checkNotNull(store).load()}
    internal fun load(opened:NativeReaderAccess.Opened,initial:Long) {
        check(access==null && !closing)
        access=opened;store=AudioCheckpointStore(this,opened);confirmedMs=initial
        val source=DataSource.Factory {OwnedAudioDataSource(opened.document.descriptor,opened.size)}
        val metadata=MediaMetadata.Builder().setTitle(opened.title).setArtist(opened.author)
        opened.cover?.let{path->
            if(path.matches(Regex("covers/[A-Za-z0-9_.-]+"))) {
                val file=File(filesDir,path)
                if(file.canonicalFile==File(filesDir.canonicalFile,path) && file.isFile && file.length() in 1..2_097_152)
                    metadata.setArtworkData(file.readBytes(),MediaMetadata.PICTURE_TYPE_FRONT_COVER)
            }
        }
        val item=MediaItem.Builder().setMediaId(opened.identity.attachmentId).setUri(Uri.parse("owned-audio://local/attachment"))
            .setMediaMetadata(metadata.build()).build()
        player.setMediaSource(ProgressiveMediaSource.Factory(source).createMediaSource(item),initial)
        player.prepare();publish()
    }
    private fun duration()=player.duration.takeIf{it!=C.TIME_UNSET && it>0}
    private fun readChapters(metadata:Metadata) {
        val offset=if(!player.currentTimeline.isEmpty)player.currentTimeline.getWindow(player.currentMediaItemIndex,Timeline.Window()).positionInFirstPeriodUs/1000 else 0
        for(i in 0 until metadata.length()) {
            val entry=metadata[i]
            if(entry is Chapter && !entry.isHidden && entry.startTimeMs>=0 && chapters.size<256) {
                val start=entry.startTimeMs-offset
                if(start>=0 && (duration()==null || start<=duration()!!))chapters.add(start to (entry.title?.value?.take(500)?:""))
            }
        }
        val sorted=chapters.distinctBy{it.first}.sortedBy{it.first};chapters.clear();chapters.addAll(sorted)
    }
    private fun chapter()=chapters.lastOrNull{it.first<=player.currentPosition}?.second?.takeIf{it.isNotBlank()}
    internal fun state():JSObject {
        if(closing)return JSObject().put("active",false).put("confirmedPosition",confirmedMs/1000.0).put("confirmedAt",confirmedAt).put("error",failure?:JSONObject.NULL)
        val a=access
        return JSObject().put("active",a!=null && !closing).put("catalogId",a?.identity?.catalogId?:JSONObject.NULL)
            .put("bookId",a?.identity?.bookId?:JSONObject.NULL).put("attachmentId",a?.identity?.attachmentId?:JSONObject.NULL)
            .put("playing",!closing && player.playWhenReady).put("isPlaying",!closing && player.isPlaying).put("ready",ready).put("position",AudioPolicy.position(player.currentPosition,duration())/1000.0)
            .put("duration",duration()?.div(1000.0)?:JSONObject.NULL).put("speed",player.playbackParameters.speed.toDouble())
            .put("confirmedPosition",confirmedMs/1000.0).put("confirmedAt",confirmedAt).put("error",failure?:JSONObject.NULL)
            .put("chapters",JSONArray(chapters.map{JSONObject().put("start",it.first/1000.0).put("title",it.second)}))
            .put("sleepMinutes",if(sleepAt==0L)0 else ((sleepAt-SystemClock.elapsedRealtime()).coerceAtLeast(0)/60000.0)) as JSObject
    }
    private fun publish() {if(::player.isInitialized && !closing){lastState=state();observers.forEach{it(lastState)}}}
    internal fun command(action:String,value:Double?=null) {
        check(access!=null && !closing)
        when(action) {
            "play"->{check(failure==null);player.play()}
            "pause"->{player.pause();checkpoint(true)}
            "seek"->{check(value!=null && value.isFinite() && value>=0 && value<Long.MAX_VALUE/1000.0);player.seekTo(AudioPolicy.position((value*1000).toLong(),duration()));checkpoint(true)}
            "back"->{player.seekTo(AudioPolicy.skip(player.currentPosition,-15_000,duration()));checkpoint(true)}
            "forward"->{player.seekTo(AudioPolicy.skip(player.currentPosition,15_000,duration()));checkpoint(true)}
            "speed"->{check(value?.toFloat() in AudioPolicy.speeds);player.setPlaybackSpeed(value!!.toFloat())}
            "sleep"->{check(value!=null && value==value.toInt().toDouble() && AudioPolicy.sleep(value.toInt()));sleepAt=if(value==0.0)0L else SystemClock.elapsedRealtime()+(value*60000).toLong()}
            "checkpoint"->checkpoint()
            else->error("INVALID_COMMAND")
        };publish()
    }
    private fun fail(code:String) {if(closing)return;failure=code;player.pause();checkpoint();publish();finish{}}
    internal fun flush(done:(Throwable?)->Unit) {checkpoint(true,done)}
    private fun checkpoint(force:Boolean=false,done:((Throwable?)->Unit)?=null) {
        if(!ready || closing || saveInFlight && !force){done?.invoke(if(closing)IllegalStateException("CLOSED")else null);return}
        val target=store?:return;val ms=AudioPolicy.position(player.currentPosition,duration());val total=duration();val chapter=chapter()
        saveInFlight=true;lastSaveElapsed=SystemClock.elapsedRealtime()
        worker.execute {
            val result=runCatching{target.save(ms,total,chapter)}
            main.post {
                saveInFlight=false
                result.onSuccess{confirmedMs=ms;confirmedAt=it}.onFailure{failure="SAVE_FAILED";if(!closing)player.pause()}
                publish()
                done?.invoke(result.exceptionOrNull())
            }
        }
    }
    internal fun finish(done:(Throwable?)->Unit) {
        finishCallbacks.add(done);if(closing)return
        closing=true;main.removeCallbacks(ticker)
        player.pause()
        val opened=access;val persistence=store;val ms=AudioPolicy.position(player.currentPosition,duration());val total=duration();val chapter=chapter();val shouldSave=ready
        player.release();session?.release();session=null
        worker.execute {
            val result=runCatching {if(shouldSave)persistence?.save(ms,total,chapter) else null}
            val released=runCatching{opened?.document?.close()}
            val error=result.exceptionOrNull()?:released.exceptionOrNull()
            main.post {
                if(result.isSuccess && shouldSave){confirmedMs=ms;confirmedAt=result.getOrNull()?:confirmedAt}
                access=null;store=null
                if(current===this){current=null;CatalogPlaybackLifecycle.stopAndCheckpoint=null}
                lastState=JSObject().put("active",false).put("position",confirmedMs/1000.0).put("duration",total?.div(1000.0)?:JSONObject.NULL)
                    .put("confirmedPosition",confirmedMs/1000.0).put("confirmedAt",confirmedAt).put("error",if(error!=null)"SAVE_FAILED" else failure?:JSONObject.NULL) as JSObject
                observers.forEach{it(lastState)}
                stopSelf()
                finishCallbacks.toList().also{finishCallbacks.clear()}.forEach{it(error)}
            }
        }
    }
    override fun onTaskRemoved(rootIntent:Intent?) {if(!closing && !player.playWhenReady)finish{} else super.onTaskRemoved(rootIntent)}
    override fun onDestroy() {if(!closing)finish{};super.onDestroy();destroyed.countDown()}
}
