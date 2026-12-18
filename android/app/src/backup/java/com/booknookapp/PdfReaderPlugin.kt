package com.booknookapp

import android.app.Dialog
import android.graphics.*
import android.graphics.pdf.PdfRenderer
import android.os.Handler
import android.os.Looper
import android.view.*
import android.widget.*
import android.util.LruCache
import com.getcapacitor.*
import com.getcapacitor.annotation.CapacitorPlugin
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.*
import java.util.UUID

/** Homologation only. Requests contain catalog/book/attachment identities, never a document URI.
 * Bytes are read by the existing SAF provider; all renderer work is serialized off the UI thread. */
@CapacitorPlugin(name="PdfReader")
class PdfReaderPlugin : Plugin() {
    private val worker=Executors.newSingleThreadExecutor()
    private val main=Handler(Looper.getMainLooper())
    private val busy=AtomicBoolean()
    private val cancelled=AtomicBoolean()
    private val destroyed=AtomicBoolean()
    @Volatile private var openingId:String?=null
    private var reader: Reader?=null

    @PluginMethod fun open(call:PluginCall) {
        try { BackupAppEnvironment.assert(context);check(BackupAppEnvironment.ordinary(context)) }
        catch(_:Exception){call.reject("UNAVAILABLE");return}
        if(!busy.compareAndSet(false,true)){call.reject("BUSY");return}
        openingId=call.getString("readerId");cancelled.set(false)
        worker.execute {
            var document:DigitalLibraryStoragePlugin.ReaderDocument?=null
            var renderer:PdfRenderer?=null
            try {
                val readerId=call.getString("readerId") ?: error("identity")
                check(readerId.matches(Regex("[a-f0-9-]{36}")))
                val access=NativeReaderAccess.open(context,bridge,call,"pdf")
                document=access.document
                val title=access.title
                renderer=PdfRenderer(document.descriptor)
                check(renderer.pageCount in 1..10000)
                val dimensions=(0 until renderer.pageCount).map {i->renderer.openPage(i).use {p->
                    check(!cancelled.get())
                    check(p.width>0 && p.height>0);Pair(p.width,p.height)
                }}
                val maximumWidth=max(context.resources.displayMetrics.widthPixels,context.resources.displayMetrics.heightPixels)*3.0
                check(dimensions.sumOf {maximumWidth*it.second/it.first+64}<16_000_000)
                val readyRenderer=renderer;val readyDocument=document
                main.post {
                    try {check(!cancelled.get());val next=Reader(call,readerId,title,readyRenderer,readyDocument,dimensions);reader=next;next.show()}
                    catch(_:Exception) {
                        val current=reader
                        if(current!=null)current.close()
                        else worker.execute {runCatching{readyRenderer.close()};runCatching{readyDocument.close()};busy.set(false);call.reject("UNAVAILABLE");if(destroyed.get())worker.shutdown()}
                    }
                }
            } catch(_:Exception) {
                runCatching{renderer?.close()};runCatching{document?.close()};busy.set(false);call.reject("UNAVAILABLE");if(destroyed.get())worker.shutdown()
            }
        }
    }
    @PluginMethod fun savingState(call:PluginCall) {main.post {
        reader?.takeIf {it.id==call.getString("readerId")}?.saving(call.getBoolean("failed",false) ?: false)
        call.resolve()
    }}
    @PluginMethod fun close(call:PluginCall) {main.post {
        if(openingId==call.getString("readerId")){cancelled.set(true);reader?.close()};call.resolve()
    }}
    @PluginMethod fun resumeAnnotation(call:PluginCall){main.post{
        reader?.takeIf{it.id==call.getString("readerId")}?.resumeAnnotation(call.getString("requestId"));call.resolve()
    }}
    override fun handleOnPause() {main.post {reader?.emit("pause")}}
    override fun handleOnDestroy() {destroyed.set(true);cancelled.set(true);main.post {reader?.close();if(!busy.get())worker.shutdown()}}

    private inner class Reader(val call:PluginCall,val id:String,val title:String,val pdf:PdfRenderer,
        val document:DigitalLibraryStoragePlugin.ReaderDocument,val sizes:List<Pair<Int,Int>>) {
        val dialog=Dialog(activity)
        var scaleDetector:ScaleGestureDetector?=null
        val scroll=object:ScrollView(activity) {
            override fun dispatchTouchEvent(event:MotionEvent):Boolean {
                tapDetector.onTouchEvent(event)
                scaleDetector?.onTouchEvent(event)
                if(event.pointerCount>1){parent?.requestDisallowInterceptTouchEvent(true);return true}
                return super.dispatchTouchEvent(event)
            }
        }
        val horizontal=HorizontalScrollView(activity)
        val root=FrameLayout(activity)
        val overlays=ReaderControlsOverlay(activity,main)
        val tapDetector=GestureDetector(activity,object:GestureDetector.SimpleOnGestureListener(){
            override fun onDown(event:MotionEvent)=true
            override fun onSingleTapUp(event:MotionEvent):Boolean {overlays.timer.toggle();return true}
        })
        val indicator=TextView(activity)
        val status=TextView(activity)
        val closed=AtomicBoolean()
        var page=(call.getInt("initialPage",1) ?: 1).coerceIn(1,sizes.size)
        var zoom=1f
        var fitted=1
        var initialized=false
        var ready=false
        val labels=call.getObject("labels") ?: JSObject()
        val colors=call.getObject("colors") ?: JSObject()
        fun label(key:String)=labels.optString(key,key)
        fun color(key:String,fallback:String):Int=try{Color.parseColor(colors.optString(key,fallback))}catch(_:Exception){Color.parseColor(fallback)}
        fun dp(n:Int)=(n*activity.resources.displayMetrics.density).roundToInt()
        val canvasView=Pages()
        fun button(text:String,action:()->Unit)=Button(activity).apply {
            this.text=text;isAllCaps=false;minWidth=dp(44);minimumWidth=dp(44);minimumHeight=dp(44)
            setTextColor(Color.WHITE)
            background=android.graphics.drawable.GradientDrawable().apply{setColor(Color.argb(35,255,255,255));cornerRadius=dp(8).toFloat()}
            setOnClickListener {action();overlays.timer.interact()}
        }
        fun show() {
            root.setBackgroundColor(color("paperSurface","#f4eddf"))
            val header=overlays.bar()
            header.addView(button("‹"){close()}.apply {contentDescription=label("back")})
            header.addView(TextView(activity).apply {text=title;textSize=14f;maxLines=1;ellipsize=android.text.TextUtils.TruncateAt.END
                setTextColor(Color.WHITE)},LinearLayout.LayoutParams(0,dp(48),1f))
            if(call.getBoolean("annotationsEnabled",false)==true)header.addView(button("✎"){annotate()}.apply{contentDescription=label("addAnnotation")})
            horizontal.addView(canvasView);scroll.addView(horizontal)
            // Bars overlay the full viewport; visibility never changes page size, zoom or scroll.
            root.addView(scroll,FrameLayout.LayoutParams(-1,-1))
            root.addView(header,FrameLayout.LayoutParams(-1,dp(56),Gravity.TOP).apply{setMargins(dp(8),dp(4),dp(8),0)})
            val controls=overlays.bar()
            controls.addView(button("‹"){go(page-1)}.apply {contentDescription=label("previous")})
            controls.addView(indicator,LinearLayout.LayoutParams(0,-2,1f));indicator.gravity=Gravity.CENTER
            indicator.setTextColor(Color.WHITE);indicator.textSize=12f;indicator.minimumHeight=dp(44);indicator.isFocusable=true;indicator.setOnClickListener{jumpToPage()}
            controls.addView(button("›"){go(page+1)}.apply {contentDescription=label("next")})
            controls.addView(button("−"){scale(zoom/1.3f)}.apply {contentDescription=label("zoomOut")})
            controls.addView(button("+"){scale(zoom*1.3f)}.apply {contentDescription=label("zoomIn")})
            root.addView(controls,FrameLayout.LayoutParams(-1,dp(56),Gravity.BOTTOM).apply{setMargins(dp(8),0,dp(8),dp(4))})
            status.setTextColor(color("textOnPaper","#33271e"));status.textSize=12f;status.visibility=View.GONE;status.setBackgroundColor(color("paperSurface","#f4eddf"));root.addView(status,FrameLayout.LayoutParams(-1,-2,Gravity.CENTER))
            root.applyReaderSafeInsets()
            scroll.setOnScrollChangeListener {_,_,_,_,_->if(initialized && !closed.get()) {
                val current=canvasView.pageAt(scroll.scrollY+min(dp(60),scroll.height/4))
                if(current!=page){page=current;updateIndicator();emit("position")}
                canvasView.invalidate()
            }}
            scaleDetector=ScaleGestureDetector(activity,object:ScaleGestureDetector.SimpleOnScaleGestureListener(){override fun onScale(d:ScaleGestureDetector):Boolean{scale(zoom*d.scaleFactor);return true}})
            dialog.setContentView(root);dialog.setOnCancelListener {close()};dialog.setOnDismissListener {close()}
            dialog.show();dialog.window?.setLayout(-1,-1);dialog.window?.setBackgroundDrawableResource(android.R.color.transparent)
            root.requestApplyInsets();overlays.timer.show()
            scroll.post {if(!closed.get()) {fitted=max(1,scroll.width);canvasView.layoutPages();initialized=true;go(page)}}
            scroll.addOnLayoutChangeListener {_,l,_,r,_,ol,_,orr,_->if(initialized && r-l!=orr-ol && r-l>0){fitted=r-l;canvasView.layoutPages();go(page)}}
        }
        var annotationId:String?=null
        fun annotate(){
            if(closed.get() || annotationId!=null || jumpDialog!=null)return
            val requestId=UUID.randomUUID().toString();annotationId=requestId;overlays.timer.pin(true)
            // Read the visible page now; never fall back to an older SQLite checkpoint.
            val current=if(initialized && ready && page in 1..sizes.size)page else null
            dialog.hide()
            notifyListeners("readerAnnotation",JSObject().put("readerId",id).put("requestId",requestId)
                .put("page",current ?: org.json.JSONObject.NULL).put("total",sizes.size))
        }
        fun resumeAnnotation(requestId:String?){
            if(closed.get() || annotationId==null || requestId!=annotationId)return
            annotationId=null;dialog.resumeAfterEntry(bridge.webView);overlays.timer.pin(false)
        }
        var jumpDialog:android.app.AlertDialog?=null
        fun jumpToPage(){
            if(closed.get() || jumpDialog!=null)return
            overlays.timer.pin(true)
            val input=EditText(activity).apply {
                inputType=android.text.InputType.TYPE_CLASS_NUMBER
                setText(page.toString());selectAll();contentDescription=label("page")
            }
            val prompt=android.app.AlertDialog.Builder(activity).setTitle(label("goTo"))
                .setMessage("${label("page")} $page / ${sizes.size}\n${label("range")} 1 ${label("rangeAnd")} ${sizes.size}")
                .setView(input).setNegativeButton(label("cancel"),null).setPositiveButton(label("go"),null).create()
            jumpDialog=prompt
            prompt.setOnDismissListener {jumpDialog=null;overlays.timer.pin(false)}
            prompt.setOnShowListener {prompt.getButton(android.app.AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val target=ReaderNavigation.page(input.text.toString(),sizes.size)
                if(target==null)input.error="${label("range")} 1 ${label("rangeAnd")} ${sizes.size}"
                else {go(target);prompt.dismiss()}
            }}
            prompt.show();input.requestFocus()
        }
        fun updateIndicator(){indicator.text="$page / ${sizes.size} · ${label("goTo")}";indicator.contentDescription="${label("page")} $page / ${sizes.size}. ${label("goTo")}"}
        fun go(target:Int){page=target.coerceIn(1,sizes.size);val selected=page;updateIndicator();scroll.post {if(!closed.get()){scroll.scrollTo(0,canvasView.offsets[selected-1]);emit("position")}}}
        fun scale(value:Float){val next=value.coerceIn(1f,3f);if(abs(next-zoom)<.02f)return;zoom=next;canvasView.layoutPages();go(page)}
        fun saving(failed:Boolean){status.text=label("saveError");status.visibility=if(failed)View.VISIBLE else View.GONE}
        fun emit(kind:String){if(!closed.get())notifyListeners("readerEvent",JSObject().put("readerId",id).put("kind",kind).put("page",page).put("total",sizes.size))}
        fun close() {
            if(!closed.compareAndSet(false,true))return
            jumpDialog?.dismiss();overlays.timer.dispose()
            val lastPage=page
            dialog.dismiss();reader=null
            // FIFO: no PdfRenderer call or bitmap publication survives descriptor release.
            worker.execute {
                try{runCatching{pdf.close()}}finally{
                    runCatching{document.close()}
                    main.post {canvasView.cache.evictAll();busy.set(false);call.resolve(JSObject().put("page",lastPage).put("total",sizes.size))}
                    if(destroyed.get())worker.shutdown()
                }
            }
        }
        inner class RenderedPage(val size:PdfPageRenderBudget.Size,val bitmap:Bitmap)
        inner class Pages:View(activity) {
            val cache=object:LruCache<Int,RenderedPage>(PdfPageRenderBudget.CACHE_BYTES){override fun sizeOf(key:Int,b:RenderedPage)=b.bitmap.byteCount}
            val pending=mutableSetOf<Int>()
            val failedPages=mutableSetOf<String>()
            var visibleTargets=emptyMap<Int,PdfPageRenderBudget.Size>()
            var offsets=IntArray(sizes.size+1)
            var contentWidth=1
            val paint=Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
            fun layoutPages() {
                contentWidth=(fitted*zoom).roundToInt().coerceAtLeast(1)
                var y=0L
                sizes.forEachIndexed {i,s->offsets[i]=y.toInt();y+=(contentWidth.toDouble()*s.second/s.first).roundToLong()+dp(12);check(y<Int.MAX_VALUE/2)}
                offsets[sizes.size]=y.toInt();layoutParams=android.widget.FrameLayout.LayoutParams(contentWidth,y.toInt());requestLayout();invalidate()
            }
            override fun onMeasure(w:Int,h:Int){setMeasuredDimension(contentWidth,max(1,offsets.last()))}
            fun pageAt(y:Int):Int {val p=offsets.binarySearch(y);return (if(p>=0)p+1 else -p-1).coerceIn(1,sizes.size)}
            override fun onDraw(canvas:Canvas) {
                if(closed.get() || !initialized)return
                // Hardware display lists may expose the entire View as clipBounds.
                // Use the actual scroll viewport, otherwise long PDFs queue invisible pages forever.
                val first=pageAt(scroll.scrollY)-1;val last=pageAt(scroll.scrollY+scroll.height)-1
                val targets=PdfPageRenderBudget.plan(sizes.subList(first,last+1),contentWidth)
                visibleTargets=(first..last).associateWith {targets[it-first]}
                for(i in first..last) {
                    val bottom=offsets[i+1]-dp(12);val rect=Rect(0,offsets[i],contentWidth,bottom)
                    paint.color=Color.WHITE;canvas.drawRect(rect,paint)
                    val target=targets[i-first]
                    val key="$i:${target.width}:${target.height}"
                    val renderedPage=cache.get(i)
                    if(renderedPage!=null) {
                        // Keep the last image while zoom/viewport changes request another resolution.
                        canvas.drawBitmap(renderedPage.bitmap,null,rect,paint)
                        if(!ready && i==page-1) {ready=true;main.post {if(!closed.get()){emit("ready")}}}
                    }
                    if(renderedPage?.size!=target && key !in failedPages && pending.isEmpty() && pending.add(i))worker.execute {
                        var rendered:Bitmap?=null
                        try {if(!closed.get())pdf.openPage(i).use {p->
                            rendered=Bitmap.createBitmap(target.width,target.height,Bitmap.Config.ARGB_8888).also {b->b.eraseColor(Color.WHITE);p.render(b,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)}
                        }}catch(_:Exception){ /* Report only if this request still belongs to the viewport. */ }
                        main.post {
                            pending.remove(i)
                            if(!closed.get() && visibleTargets[i]==target) {
                                if(rendered==null) {failedPages.add(key);status.text=label("unavailable");status.visibility=View.VISIBLE}
                                rendered?.let {cache.put(i,RenderedPage(target,it))}
                            } else rendered?.recycle()
                            if(!closed.get())invalidate()
                        }
                    }
                }
            }
        }
    }
}
