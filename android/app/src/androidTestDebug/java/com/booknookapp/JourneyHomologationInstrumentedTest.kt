package com.booknookapp

import android.database.sqlite.SQLiteDatabase
import android.os.Bundle
import android.os.ParcelFileDescriptor
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/** Runs the production React UI and Capacitor SQLite bridge on the connected device.
 * Creates a new library through the UI before any CRUD. Never reads personal books/text.
 * Keeps the synthetic library for inspection and restores the initial selection.
 * No debugging hooks, app flags or test APIs are added to the shipped application. */
class JourneyHomologationInstrumentedTest {
    // Launch with the shell identity: MIUI can block a background context's launch
    // during instrumentation. Observe the actual lifecycle before touching the UI.
    private class DeviceScreen {
        private val instrumentation=InstrumentationRegistry.getInstrumentation()
        fun onActivity(work:(MainActivity)->Unit) {
            var failure:Throwable?=null
            instrumentation.runOnMainSync {
                try {
                    val activity=ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED).filterIsInstance<MainActivity>().single()
                    work(activity)
                } catch(error:Throwable) {failure=error}
            }
            failure?.let{throw it}
        }
        fun launch() {
            val context=instrumentation.targetContext
            val output=ParcelFileDescriptor.AutoCloseInputStream(instrumentation.uiAutomation.executeShellCommand(
                "am start -W -n ${context.packageName}/${MainActivity::class.java.name}"
            )).bufferedReader().use{it.readText()}
            assertTrue("Homologation Activity launch: $output",output.contains("Status: ok"))
            for(i in 0..100) {
                if(runCatching{onActivity{}}.isSuccess)return
                Thread.sleep(200)
            }
            fail("MainActivity did not resume")
        }
        fun recreate()=onActivity{it.recreate()}
        fun close() {} // Keep the user's restored library selected; never clear the task/data.
    }
    private lateinit var screen: DeviceScreen
    private fun stage(name:String) {
        InstrumentationRegistry.getInstrumentation().sendStatus(2,Bundle().apply{putString("journeyStage",name)})
    }
    private fun js(expression:String):String {
        val result=AtomicReference<String>();val done=CountDownLatch(1)
        screen.onActivity { activity -> activity.bridge.webView.evaluateJavascript(
            "JSON.stringify((()=>{try{return {ok:true,value:($expression)}}catch(e){return {ok:false}}})())"
        ){result.set(it);done.countDown()} }
        assertTrue("WebView callback",done.await(10,TimeUnit.SECONDS))
        val encoded=org.json.JSONTokener(result.get()).nextValue() as? String
        assertNotNull("WebView ready",encoded)
        val value=JSONObject(encoded!!);assertTrue("UI expression completed",value.getBoolean("ok"))
        return value.opt("value")?.toString() ?: "null"
    }
    private fun waitFor(label:String, expression:String,timeout:Long=20000) {
        val until=System.currentTimeMillis()+timeout
        var failure:Throwable?=null
        while(System.currentTimeMillis()<until){if(runCatching{js(expression)=="true"}.onFailure{failure=it}.getOrDefault(false))return;Thread.sleep(120)}
        // Only structural diagnostics: never include page text, book titles or entry bodies.
        val structure=runCatching{js("({ready:document.readyState,root:!!document.getElementById('root'),children:document.getElementById('root')?.childElementCount,navButtons:document.querySelectorAll('nav button').length})")}.getOrDefault("unavailable")
        throw AssertionError("Timeout: $label; structure=$structure",failure)
    }
    private fun helpers() {
        js("(()=>{window.__jt={click:(text,selector)=>{const root=selector?document.querySelector(selector):[...document.querySelectorAll('dialog[open]')].at(-1)||document;const b=[...root.querySelectorAll('button')].find(b=>b.textContent.trim()===text||b.getAttribute('aria-label')===text);if(!b||b.disabled)throw Error('button');b.click();return true},set:(selector,value)=>{const e=document.querySelector(selector);if(!e)throw Error('field');const proto=e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,value);e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));return true}};return true})()")
    }
    private fun click(text:String,selector:String?=null) {
        val root=selector?.let{"document.querySelector(${JSONObject.quote(it)})"}?:"[...document.querySelectorAll('dialog[open]')].at(-1)||document"
        waitFor("button $text","(()=>{const root=$root;return !!root && [...root.querySelectorAll('button')].some(b=>(b.textContent.trim()===${JSONObject.quote(text)}||b.getAttribute('aria-label')===${JSONObject.quote(text)})&&!b.disabled)})()")
        js("window.__jt.click(${JSONObject.quote(text)},${selector?.let{JSONObject.quote(it)}?:"null"})")
    }
    private fun set(selector:String,value:String) {js("window.__jt.set(${JSONObject.quote(selector)},${JSONObject.quote(value)})")}
    private fun registry():JSONObject {
        js("(()=>{window.__jr=null;window.Capacitor.Plugins.LibraryActivation.list().then(r=>window.__jr=r);return true})()")
        waitFor("library metadata","window.__jr!==null")
        return JSONObject(js("window.__jr")).getJSONObject("value")
    }
    private fun settings() {click("Config","nav");waitFor("settings","document.body.textContent.includes('Booknook · v2.1 (Build 34)')")}
    private fun emptyLibrary():String {
        settings();click("Começar com biblioteca vazia");click("Começar")
        waitFor("library reload","!window.__jt && document.querySelectorAll('nav button').length===5",40000)
        helpers();return registry().getJSONObject("selection").getString("active")
    }
    private fun selectLibrary(id:String) {
        settings()
        js("(()=>{const d=document.querySelector('details[data-library-activation]');if(d)d.open=true;return true})()")
        val selector="[data-testid='library-use-$id']"
        waitFor("library selection","document.querySelector(${JSONObject.quote(selector)}) && !document.querySelector(${JSONObject.quote(selector)}).disabled")
        js("document.querySelector(${JSONObject.quote(selector)}).click()")
        waitFor("library confirmation","!!document.querySelector('[data-testid=library-confirm]')")
        js("document.querySelector('[data-testid=library-confirm]').click()")
        waitFor("selected library reload","!window.__jt && document.querySelectorAll('nav button').length===5",40000)
        helpers();assertEquals(id,registry().getJSONObject("selection").getString("active"))
    }
    private fun journey() {click("Minha Jornada","nav");waitFor("journey","!!document.getElementById('journey-diary')")}
    private fun create(type:String,body:String,flag:Boolean=false) {
        click("Novo registro");waitFor("entry editor","!!document.querySelector('dialog[open] textarea')")
        set("dialog[open] select",type);set("dialog[open] textarea",body)
        if(flag)js("(()=>{document.querySelector('dialog[open] input[type=checkbox]').click();return true})()")
        click("Salvar");waitFor("save completed","!document.querySelector('dialog[open]')")
    }
    private fun open(type:String) {
        waitFor("entry card $type","[...document.querySelectorAll('#journey-panel button')].some(b=>b.getAttribute('aria-label')?.startsWith('Abrir registro completo · $type ·'))")
        js("(()=>{const b=[...document.querySelectorAll('#journey-panel button')].find(b=>b.getAttribute('aria-label')?.startsWith('Abrir registro completo · $type ·'));if(!b)throw Error('entry');b.click();return true})()")
        waitFor("entry detail","!!document.querySelector('dialog[open]')")
    }
    @Test fun syntheticJourneyThroughProductionUiAndNativeSqlite() {
        val context=InstrumentationRegistry.getInstrumentation().targetContext
        assertEquals("com.booknookapp.homolog",context.packageName)
        assertEquals(34,context.packageManager.getPackageInfo(context.packageName,0).longVersionCode.toInt())
        screen=DeviceScreen();screen.launch();stage("activity resumed")
        var original:String?=null;var owned:String?=null
        try {
            waitFor("startup","document.querySelectorAll('nav button').length===5",40000);helpers()
            original=registry().getJSONObject("selection").getString("active")
            owned=emptyLibrary();assertNotEquals(original,owned);stage("isolated synthetic library active")
            val catalogs=registry().getJSONArray("catalogs")
            val ownedMetadata=(0 until catalogs.length()).map{catalogs.getJSONObject(it)}.single{it.getString("id")==owned}
            assertEquals("empty",ownedMetadata.getString("kind"))
            journey()
            val longText="SINTETICO FASE 2.1.6\n\n"+"Parágrafo ação 🌳 漢字.\n".repeat(180)
            create("note",longText);create("quote","CITAÇÃO SINTETICA AUTORIZADA",true)
            create("reflection","PERGUNTA SINTETICA?",true);create("free","DIARIO SINTETICO");stage("four types saved through UI")
            val path=context.getDatabasePath(BackupRestoreDatabase.name(requireNotNull(owned),true)+"SQLite.db")
            fun <T> read(work:(SQLiteDatabase)->T):T=SQLiteDatabase.openDatabase(path.path,null,SQLiteDatabase.OPEN_READONLY).use(work)
            assertEquals(4L,read{it.rawQuery("SELECT count(*) FROM personal_entries",null).use{r->r.moveToFirst();r.getLong(0)}})
            assertEquals(longText,read{it.rawQuery("SELECT body FROM personal_entries WHERE type='note'",null).use{r->r.moveToFirst();r.getString(0)}})
            open("Anotação");click("Editar");waitFor("edit","!!document.querySelector('dialog[open] textarea')")
            set("dialog[open] textarea",longText+"EDIÇÃO");click("Salvar");waitFor("edit saved","!document.querySelector('dialog[open]')")
            open("Citação");click("Criar reflexão a partir desta ideia");waitFor("inspired editor","!!document.querySelector('dialog[open] textarea')")
            set("dialog[open] textarea","REFLEXÃO INSPIRADA SINTETICA")
            // Deliberate fault only in this test-owned database: prove the actual plugin rolls
            // back the reflection when its edge fails, while the production form keeps the draft.
            SQLiteDatabase.openDatabase(path.path,null,SQLiteDatabase.OPEN_READWRITE).use{it.execSQL("CREATE TRIGGER journey_owned_failure BEFORE INSERT ON entry_links BEGIN SELECT RAISE(ABORT,'synthetic'); END")}
            try {
                click("Salvar");waitFor("save failure retains draft","!!document.querySelector('dialog[open] textarea') && [...document.querySelectorAll('dialog[open] [role=alert]')].some(e=>e.textContent.includes('Não foi possível salvar'))")
                assertEquals("REFLEXÃO INSPIRADA SINTETICA",js("document.querySelector('dialog[open] textarea').value"))
                assertEquals(4L,read{it.rawQuery("SELECT count(*) FROM personal_entries",null).use{r->r.moveToFirst();r.getLong(0)}})
            } finally {SQLiteDatabase.openDatabase(path.path,null,SQLiteDatabase.OPEN_READWRITE).use{it.execSQL("DROP TRIGGER journey_owned_failure")}}
            click("Salvar");stage("native rollback and retained draft verified")
            waitFor("inspired detail","!document.querySelector('dialog[open] textarea') && [...document.querySelectorAll('dialog[open]')].some(d=>d.textContent.includes('REFLEXÃO INSPIRADA SINTETICA'))")
            assertEquals(1L,read{it.rawQuery("SELECT count(*) FROM entry_links WHERE relation='inspired_by'",null).use{r->r.moveToFirst();r.getLong(0)}})
            click("Voltar");waitFor("history restored","!!document.querySelector('dialog[open]') && document.querySelector('dialog[open]').textContent.includes('CITAÇÃO SINTETICA AUTORIZADA')")
            click("Voltar");waitFor("detail closed","!document.querySelector('dialog[open]')")
            click("Início","nav");waitFor("authorized Home quote","document.body.textContent.includes('CITAÇÃO SINTETICA AUTORIZADA')")
            journey();open("Registro livre");click("Excluir");waitFor("delete confirmation","document.querySelectorAll('dialog[open]').length===2");click("Excluir")
            waitFor("delete done","!document.querySelector('dialog[open]')")
            screen.recreate();waitFor("reopened","!window.__jt && document.querySelectorAll('nav button').length===5",40000);helpers();journey()
            assertEquals(4L,read{it.rawQuery("SELECT count(*) FROM personal_entries",null).use{r->r.moveToFirst();r.getLong(0)}})
            assertEquals(longText+"EDIÇÃO",read{it.rawQuery("SELECT body FROM personal_entries WHERE type='note'",null).use{r->r.moveToFirst();r.getString(0)}})
            assertTrue(read{it.rawQuery("PRAGMA foreign_key_check",null).use{r->!r.moveToFirst()}})
            val second=emptyLibrary();assertNotEquals(owned,second);journey()
            assertEquals(0,js("document.querySelectorAll('#journey-panel button[aria-label^=\"Abrir registro completo\"]').length").toInt())
            selectLibrary(requireNotNull(owned));journey();open("Anotação");assertTrue(js("document.querySelector('dialog[open]').textContent.includes('EDIÇÃO')")=="true");click("Voltar")
            println("JOURNEY_NATIVE_OK: UI CRUD, Unicode, inspired transaction, Home eligibility, reopen, library isolation, FK check")
        } finally {
            if(original!=null)runCatching {
                js("(()=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close());return true})()")
                helpers();if(registry().getJSONObject("selection").getString("active")!=original)selectLibrary(original)
            }.onFailure{throw AssertionError("Initial library selection needs restoration",it)}
            screen.close()
        }
    }
}
