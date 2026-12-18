package com.booknookapp

import android.app.Dialog
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.webkit.*
import android.widget.*
import com.getcapacitor.*
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject
import org.json.JSONTokener
import java.io.*
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.ZipFile

/** Trusted shell in a separate WebView with no JavascriptInterface/Capacitor bridge. All network/file access is denied. */
@CapacitorPlugin(name="EpubReader")
class EpubReaderPlugin:Plugin() {
    private val worker=Executors.newSingleThreadExecutor()
    private val main=Handler(Looper.getMainLooper())
    private val busy=AtomicBoolean()
    private val cancelled=AtomicBoolean()
    private var destroyed=false
    private var reader:Reader?=null
    @Volatile private var openingId:String?=null
    private val temporaryFiles by lazy { EpubTemporaryFiles(context.cacheDir,
        SyntheticExportCatalog.metadata(File(context.filesDir,"reader-epub-owners-v1"))) }
    @PluginMethod fun open(call:PluginCall) {
        try {BackupAppEnvironment.assert(context);check(BackupAppEnvironment.ordinary(context))}catch(_:Exception){call.reject("UNAVAILABLE");return}
        if(!busy.compareAndSet(false,true)){call.reject("BUSY");return}
        openingId=call.getString("readerId");cancelled.set(false)
        worker.execute {
            var access:NativeReaderAccess.Opened?=null;var file:File?=null;var archive:Archive?=null
            try {
                check(openingId?.matches(Regex("[a-f0-9-]{36}"))==true)
                access=NativeReaderAccess.open(context,bridge,call,"epub")
                check(access.size in 1..EpubArchivePolicy.ZIP_LIMIT)
                file=temporaryFiles.create(access.identity.catalogId,access.size)
                val sha=MessageDigest.getInstance("SHA-256");var copied=0L
                android.os.ParcelFileDescriptor.AutoCloseInputStream(android.os.ParcelFileDescriptor.dup(access.document.descriptor.fileDescriptor)).use {input->
                    file.outputStream().use {output->val buffer=ByteArray(65536);while(true){check(!cancelled.get());val n=input.read(buffer);if(n<0)break;copied+=n;check(copied<=EpubArchivePolicy.ZIP_LIMIT);sha.update(buffer,0,n);output.write(buffer,0,n)}}
                }
                check(copied==access.size && sha.digest().joinToString(""){"%02x".format(it)}==access.sha256)
                archive=Archive(file)
                val opened=access;val copiedFile=file;val openedArchive=archive
                main.post {try{check(!cancelled.get());reader=Reader(call,opened,copiedFile,openedArchive).also{it.show()}}
                    catch(_:Exception){worker.execute{openedArchive.close();temporaryFiles.release(copiedFile);opened.document.close();busy.set(false);call.reject("UNAVAILABLE");if(destroyed)worker.shutdown()}}}
            }catch(e:Exception){runCatching{archive?.close()};file?.let{temporaryFiles.release(it)};runCatching{access?.document?.close()};busy.set(false);call.reject(if(e.message=="DRM_UNSUPPORTED")"DRM_UNSUPPORTED" else "UNAVAILABLE");if(destroyed)worker.shutdown()}
        }
    }
    @PluginMethod fun close(call:PluginCall){main.post{if(openingId==call.getString("readerId")){cancelled.set(true);reader?.close()};call.resolve()}}
    @PluginMethod fun savingState(call:PluginCall){main.post{if(openingId==call.getString("readerId"))reader?.saving(call.getBoolean("failed",false)?:false);call.resolve()}}
    @PluginMethod fun resumeAnnotation(call:PluginCall){main.post{
        reader?.takeIf{openingId==call.getString("readerId")}?.resumeAnnotation(call.getString("requestId"));call.resolve()
    }}
    override fun handleOnPause(){main.post{reader?.sample(true)}}
    override fun handleOnDestroy(){destroyed=true;cancelled.set(true);main.post{reader?.close();if(!busy.get())worker.shutdown()}}

    private class Archive(file:File):AutoCloseable {
        private val zip=ZipFile(file)
        private var closed=false
        init {try{
            val entries=zip.entries().asSequence().toList();check(entries.size<=2048)
            val names=mutableSetOf<String>();var total=0L
            for(e in entries){val name=e.name.removeSuffix("/");check(EpubArchivePolicy.path(name));check(names.add(name.lowercase()))
                if(!e.isDirectory){check(EpubArchivePolicy.entry(e.size,e.compressedSize));total+=e.size;check(total<=EpubArchivePolicy.TOTAL_LIMIT)}}
            check(read("mimetype").toString(Charsets.US_ASCII)=="application/epub+zip")
            check(zip.getEntry("META-INF/container.xml")!=null)
            if(zip.getEntry("META-INF/encryption.xml")!=null)error("DRM_UNSUPPORTED")
        }catch(e:Exception){zip.close();throw e}}
        @Synchronized fun read(name:String):ByteArray {
            check(!closed && EpubArchivePolicy.path(name))
            val entry=zip.getEntry(name)?:error("UNAVAILABLE");check(!entry.isDirectory && EpubArchivePolicy.entry(entry.size,entry.compressedSize))
            return zip.getInputStream(entry).use {input->val output=ByteArrayOutputStream();val buffer=ByteArray(32768);var total=0L
                while(true){val n=input.read(buffer);if(n<0)break;total+=n;check(total<=entry.size && total<=EpubArchivePolicy.ENTRY_LIMIT);output.write(buffer,0,n)}
                check(total==entry.size);output.toByteArray()}
        }
        @Synchronized override fun close(){if(!closed){closed=true;zip.close()}}
    }
    private inner class Reader(val call:PluginCall,val access:NativeReaderAccess.Opened,val file:File,val archive:Archive) {
        val token=UUID.randomUUID().toString();val base="https://reader.invalid/$token/"
        val web=WebView(activity);val dialog=Dialog(activity);val closed=AtomicBoolean()
        val status=TextView(activity);var last:JSObject?=null;var sequence=-1L
        val appearance=context.getSharedPreferences("reader-appearance-v1",android.content.Context.MODE_PRIVATE);var lastAppearance=""
        var annotationId:String?=null;var annotationSequence=-1L
        val labels=call.getObject("labels")?:JSObject()
        fun label(name:String)=labels.optString(name,name)
        fun response(type:String,bytes:ByteArray,csp:String?=null)=WebResourceResponse(type,"UTF-8",200,"OK",buildMap {
            put("Cache-Control","no-store");put("X-Content-Type-Options","nosniff");if(csp!=null)put("Content-Security-Policy",csp)
        },ByteArrayInputStream(bytes))
        fun denied()=WebResourceResponse("text/plain","UTF-8",403,"Forbidden",mapOf("Cache-Control" to "no-store"),ByteArrayInputStream(ByteArray(0)))
        val poll=object:Runnable {override fun run(){if(!closed.get()){sample(false);main.postDelayed(this,500)}}}
        fun show(){
            val root=android.widget.FrameLayout(activity).apply{setBackgroundColor(Color.rgb(244,237,223))}
            root.addView(web,android.widget.FrameLayout.LayoutParams(-1,-1))
            status.visibility=android.view.View.GONE;status.setTextColor(Color.rgb(51,39,30));status.setBackgroundColor(Color.rgb(244,237,223))
            root.addView(status,android.widget.FrameLayout.LayoutParams(-1,-2,android.view.Gravity.CENTER))
            root.applyReaderSafeInsets()
            web.settings.apply{javaScriptEnabled=true;allowFileAccess=false;allowContentAccess=false;domStorageEnabled=false;databaseEnabled=false;blockNetworkLoads=true;javaScriptCanOpenWindowsAutomatically=false;setSupportMultipleWindows(false);mixedContentMode=WebSettings.MIXED_CONTENT_NEVER_ALLOW}
            web.removeJavascriptInterface("searchBoxJavaBridge_");web.removeJavascriptInterface("accessibility");web.removeJavascriptInterface("accessibilityTraversal")
            web.webChromeClient=object:WebChromeClient(){override fun onConsoleMessage(message:ConsoleMessage)=true};web.setDownloadListener{_,_,_,_,_->}
            web.webViewClient=object:WebViewClient(){
                override fun shouldOverrideUrlLoading(view:WebView,request:WebResourceRequest):Boolean {
                    if(request.isForMainFrame)return true
                    val url=request.url.toString()
                    return !(url.startsWith(base+"book/") || url.startsWith("blob:https://reader.invalid/"))
                }
                override fun shouldInterceptRequest(view:WebView,request:WebResourceRequest):WebResourceResponse {
                    if(closed.get()||request.method!="GET"||request.url.scheme!="https"||request.url.host!="reader.invalid"||request.url.port !in listOf(-1,443))return denied()
                    val path=request.url.path?:return denied();val prefix="/$token/"
                    if(!path.startsWith(prefix))return denied()
                    val relative=path.removePrefix(prefix)
                    return try{when {
                        relative=="config.json"->response("application/json",JSONObject().put("title",access.title).put("bookUrl",base+"book/").put("initialCfi",call.getString("initialCfi")).put("labels",labels).put("annotationsEnabled",call.getBoolean("annotationsEnabled",false)?:false).put("appearance",JSONObject().put("font",appearance.getInt("font",110)).put("lineHeight",appearance.getString("lineHeight","1.6")?.toDoubleOrNull()?:1.6).put("theme",appearance.getString("theme","sepia"))).toString().toByteArray())
                        relative.startsWith("app/")-> {
                            val asset=relative.removePrefix("app/");if(!EpubArchivePolicy.path(asset))return denied()
                            val type=when(asset.substringAfterLast('.')){"html"->"text/html";"js"->"text/javascript";"css"->"text/css";else->return denied()}
                            response(type,context.assets.open("epub-reader/$asset").use{it.readBytes()},"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; font-src 'self' data: blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'")
                        }
                        relative.startsWith("book/")-> {
                            val name=relative.removePrefix("book/");if(!EpubArchivePolicy.path(name))return denied()
                            val type=when(name.substringAfterLast('.').lowercase()){"xhtml","html","htm"->"application/xhtml+xml";"xml","opf","ncx"->"application/xml";"css"->"text/css";"jpg","jpeg"->"image/jpeg";"png"->"image/png";"gif"->"image/gif";"webp"->"image/webp";"svg"->"image/svg+xml";"woff"->"font/woff";"woff2"->"font/woff2";"otf"->"font/otf";"ttf"->"font/ttf";else->return denied()}
                            response(type,archive.read(name),"default-src 'none'; script-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; object-src 'none'; frame-src 'none'; base-uri 'self'; form-action 'none'")
                        }
                        else->denied()
                    }}catch(_:Exception){denied()}
                }
            }
            dialog.setContentView(root);dialog.setOnCancelListener{close()};dialog.setOnDismissListener{close()};dialog.show();dialog.window?.setLayout(-1,-1);root.requestApplyInsets()
            web.loadUrl(base+"app/index.html");main.postDelayed(poll,500)
        }
        fun sample(paused:Boolean,done:(()->Unit)?=null){
            web.evaluateJavascript("window.__readerState ? JSON.stringify(Object.assign({}, window.__readerState, {closeRequested: window.__readerCloseRequested === true, annotation: window.__readerAnnotationRequest || null})) : null") {encoded->
                try{
                    val text=JSONTokener(encoded).nextValue() as? String
                    val value=text?.let{JSONObject(it)}
                    if(value?.optBoolean("closeRequested")==true && !closed.get())main.post{close()}
                    value?.optJSONObject("annotation")?.let{annotation->
                        if(!closed.get() && annotationId==null && annotation.optLong("sequence",-1)>annotationSequence && call.getBoolean("annotationsEnabled",false)==true){
                            val requestId=UUID.randomUUID().toString();annotationId=requestId;annotationSequence=annotation.optLong("sequence")
                            val cfi=annotation.optString("cfi").takeIf{it.startsWith("epubcfi(") && it.length<=8192}
                            dialog.hide()
                            notifyListeners("readerAnnotation",JSObject().put("readerId",openingId).put("requestId",requestId)
                                .put("cfi",cfi ?: JSONObject.NULL).put("chapter",annotation.optString("chapter").take(500)))
                        }
                    }
                    value?.optJSONObject("appearance")?.let { prefs->
                        val font=prefs.optInt("font",110);val line=prefs.optDouble("lineHeight",1.6);val theme=prefs.optString("theme","sepia")
                        val key="$font:$line:$theme"
                        if(font in 80..220 && line in 1.2..2.2 && theme in listOf("light","dark","sepia") && key!=lastAppearance){
                            lastAppearance=key;appearance.edit().putInt("font",font).putString("lineHeight",line.toString()).putString("theme",theme).apply()
                        }
                    }
                    if(value?.optString("error")?.isNotEmpty()==true){status.text=label("unavailable");status.visibility=android.view.View.VISIBLE}
                    if(value!=null&&value.optString("cfi").startsWith("epubcfi(")&&value.optString("cfi").length<=8192){
                        val next=value.optLong("sequence",0)
                        val percentage=value.optDouble("percentage",Double.NaN).takeIf{it.isFinite() && it in 0.0..100.0}
                        val location=JSObject().put("cfi",value.getString("cfi")).put("chapter",value.optString("chapter").take(500)).put("percentage",percentage ?: JSONObject.NULL)
                        last=location
                        if(next!=sequence||paused){sequence=next;notifyListeners("epubLocation",JSObject(location.toString()).put("readerId",openingId).put("paused",paused))}
                    }
                }catch(_:Exception){ /* Never log book content or WebView errors. */ }finally{done?.invoke()}
            }
        }
        fun resumeAnnotation(requestId:String?){
            if(closed.get() || annotationId==null || requestId!=annotationId)return
            web.evaluateJavascript("window.__readerAnnotationResume && window.__readerAnnotationResume()") {
                if(!closed.get()) {annotationId=null;dialog.resumeAfterEntry(bridge.webView);web.requestFocus()}
            }
        }
        fun saving(failed:Boolean){status.text=label("saveError");status.visibility=if(failed)android.view.View.VISIBLE else android.view.View.GONE}
        fun close(){if(!closed.compareAndSet(false,true))return;main.removeCallbacks(poll)
            val once=AtomicBoolean();val finish={if(once.compareAndSet(false,true)){
                dialog.dismiss();web.stopLoading();web.destroy();reader=null
                worker.execute{try{archive.close()}finally{temporaryFiles.release(file);access.document.close();main.post{busy.set(false);call.resolve(last)};if(destroyed)worker.shutdown()}}
            };Unit}
            sample(true,finish);main.postDelayed({finish()},1000)
        }
    }
}
