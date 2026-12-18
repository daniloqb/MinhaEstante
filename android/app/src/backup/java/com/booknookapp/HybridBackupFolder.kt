package com.booknookapp

import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract as D
import org.json.JSONArray
import org.json.JSONObject
import java.io.InputStream

/** Only children reached by the selected tree. Never accepts a JS URI or an arbitrary filesystem path. */
internal class HybridBackupFolder(val context:Context,val root:Uri,private val opened:(java.io.Closeable)->Unit={},
    private val creating:(Uri,String,String)->Unit={_,_,_->},private val created:(Uri,String,String,Uri)->Unit={_,_,_,_->},
    private val wrapInput:(InputStream)->InputStream={it}) {
    private val resolver get()=context.contentResolver
    private val resolvedChildren=mutableMapOf<String,Map<String,Uri>>()
    private fun require(ok:Boolean,code:String="INVALID_REFERENCE"){if(!ok)throw StorageFailure(code)}
    fun children(parent:Uri,unbounded:Boolean=false):Map<String,Uri> {
        val id=if(D.isDocumentUri(context,parent))D.getDocumentId(parent) else D.getTreeDocumentId(parent)
        val result=linkedMapOf<String,Uri>();val folded=mutableSetOf<String>()
        resolver.query(D.buildChildDocumentsUriUsingTree(root,id),arrayOf(D.Document.COLUMN_DOCUMENT_ID,D.Document.COLUMN_DISPLAY_NAME),null,null,null)?.use {c->
            while(c.moveToNext()){val name=c.getString(1);require(unbounded||result.size<1024,"LIMIT_EXCEEDED");require(folded.add(name.lowercase(java.util.Locale.ROOT)),"DUPLICATE_ENTRY")
                result[name]=D.buildDocumentUriUsingTree(root,c.getString(0))}
        }?:throw StorageFailure("MEDIA_UNAVAILABLE")
        return result
    }
    private fun child(parent:Uri,name:String):Uri? {
        val id=if(D.isDocumentUri(context,parent))D.getDocumentId(parent) else D.getTreeDocumentId(parent);var found:Uri?=null
        resolver.query(D.buildChildDocumentsUriUsingTree(root,id),arrayOf(D.Document.COLUMN_DOCUMENT_ID,D.Document.COLUMN_DISPLAY_NAME),null,null,null)?.use{c->while(c.moveToNext())if(c.getString(1).equals(name,true)){
            require(found==null&&c.getString(1)==name,"DUPLICATE_ENTRY");found=D.buildDocumentUriUsingTree(root,c.getString(0))
        }}?:throw StorageFailure("MEDIA_UNAVAILABLE");return found
    }
    private fun childCount(parent:Uri):Long {
        val id=if(D.isDocumentUri(context,parent))D.getDocumentId(parent) else D.getTreeDocumentId(parent);var count=0L
        resolver.query(D.buildChildDocumentsUriUsingTree(root,id),arrayOf(D.Document.COLUMN_DOCUMENT_ID),null,null,null)?.use{c->while(c.moveToNext())count=Math.addExact(count,1)}?:throw StorageFailure("MEDIA_UNAVAILABLE");return count
    }
    fun resolve(path:String):Uri {require(HybridBackupStreams.path(path),"INVALID_PATH");var current=root
        for((level,part) in path.split('/').withIndex()){
            current=if(path.startsWith("jornada/")&&level>0)child(current,part)?:throw StorageFailure("MISSING_ENTRY")
                else resolvedChildren.getOrPut(current.toString()){children(current)}[part]?:throw StorageFailure("MISSING_ENTRY")
        };return current}
    fun input(path:String):InputStream=wrapInput(resolver.openInputStream(resolve(path))?:throw StorageFailure("MEDIA_UNAVAILABLE")).also(opened)
    fun document(parent:Uri,name:String,mime:String,unbounded:Boolean=false):Uri {
        require(HybridBackupStreams.path(name)&&!name.contains('/'),"INVALID_PATH");require(if(unbounded)child(parent,name)==null else !children(parent).keys.any{it.equals(name,true)},"CONFLICT")
        val doc=if(D.isDocumentUri(context,parent))parent else D.buildDocumentUriUsingTree(root,D.getTreeDocumentId(parent))
        creating(parent,name,mime)
        val uri=D.createDocument(resolver,doc,mime,name)?:throw StorageFailure("IO_FAILED")
        created(parent,name,mime,uri) // durable ownership before opening a writer or validating provider naming
        require((if(unbounded)child(parent,name) else children(parent)[name])==uri,"CONFLICT");resolvedChildren.clear();return uri
    }
    fun write(path:String,action:(java.io.OutputStream)->Unit) {
        require(HybridBackupStreams.path(path),"INVALID_PATH");var parent=root
        val parts=path.split('/');for(part in parts.dropLast(1))parent=children(parent)[part]?:document(parent,part,D.Document.MIME_TYPE_DIR)
        val uri=document(parent,parts.last(),if(path.endsWith(".zip"))"application/zip" else "application/octet-stream",path.startsWith("jornada/"))
        (resolver.openOutputStream(uri,"w")?:throw StorageFailure("IO_FAILED")).also(opened).use(action)
    }
    fun json(path:String):JSONObject=input(path).use {input->
        val bytes=java.io.ByteArrayOutputStream();val buffer=ByteArray(65536);var count=0
        while(true){val n=input.read(buffer);if(n<0)break;count+=n;require(count<=1024*1024,"LIMIT_EXCEEDED");bytes.write(buffer,0,n)}
        JSONObject(bytes.toString("UTF-8"))
    }
    fun validateStructure(files:List<String>,journey:JSONObject?=null) {
        resolvedChildren.clear()
        val allowed=(listOf("dados.zip","backup-completo.json")+files+(if(journey!=null)listOf("jornada") else emptyList())).toSet();val found=mutableSetOf<String>()
        fun walk(parent:Uri,prefix:String,depth:Int){require(depth<=3,"INVALID_PATH")
            val rows=children(parent);resolvedChildren[parent.toString()]=rows
            for((name,uri) in rows){val path=prefix+name
                if(path=="jornada"&&journey!=null) {
                    require(child(uri,"indice.jsonl")!=null,"MISSING_ENTRY");var expected=1L
                    for(part in JourneyJsonl.parts(journey,{input(it)})){
                        require(child(uri,part.getString("archivePath").substringAfter("jornada/"))!=null,"MISSING_ENTRY");expected++
                    }
                    require(childCount(uri)==expected,"UNEXPECTED_ENTRY");require(found.add(path),"DUPLICATE_ENTRY")
                } else if(path in setOf("arquivos","arquivos/ebooks","arquivos/audiolivros"))walk(uri,"$path/",depth+1)
                else {require(path in allowed,"UNEXPECTED_ENTRY");require(found.add(path),"DUPLICATE_ENTRY")}}
        }
        walk(root,"",0);require(found==allowed,"MISSING_ENTRY")
    }
}

/** Kept only in process, alongside the existing inspection cache. Reopening discovers the durable restore journal. */
internal data class HybridRestoreSource(val folder:HybridBackupFolder,val marker:JSONObject) {
    val identity get()=marker.getString("setSha256")
    val files get()=marker.getJSONArray("files").let{a->(0 until a.length()).map{a.getJSONObject(it)}}
    fun external(path:String,size:Long,hash:String):InputStream {
        if(files.none{it.getString("relativePath")==path&&it.getLong("sizeBytes")==size&&it.getString("sha256")==hash})throw StorageFailure("INVALID_REFERENCE")
        if(HybridBackupMarker.digest(folder.json("backup-completo.json"))!=identity)throw StorageFailure("INTEGRITY_MISMATCH")
        return folder.input(path)
    }
}
internal object HybridBackupMarker {
    fun digest(c:JSONObject):String {
        if(c.optInt("formatVersion") !in 3..4||c.optString("format")!="minhaestante-backup")throw StorageFailure("UNSUPPORTED_VERSION")
        val data=c.getJSONObject("data");if(data.getString("relativePath")!="dados.zip")throw StorageFailure("INVALID_PATH")
        val files=c.getJSONArray("files").let{a->(0 until a.length()).map{a.getJSONObject(it)}}
        if(files.size>1024)throw StorageFailure("LIMIT_EXCEEDED")
        val rows=JSONArray();val ids=mutableSetOf<String>();val paths=mutableMapOf<String,String>();var total=data.getLong("sizeBytes")
        if(total !in 1..BackupCapacity.ZIP || !data.getString("sha256").matches(Regex("[a-f0-9]{64}")))throw StorageFailure("INVALID_SIZE")
        for(f in files.sortedWith(compareBy<JSONObject>{it.getString("relativePath")}.thenBy{it.getString("id")})) {
            val id=f.getString("id");val book=f.getString("bookUuid");val path=f.getString("relativePath");val type=f.getString("type");val format=f.getString("format");val hash=f.getString("sha256");val size=f.getLong("sizeBytes")
            if(!id.matches(Regex("[a-zA-Z0-9_-]{1,128}"))||!book.matches(Regex("[a-zA-Z0-9_-]{1,128}"))||!ids.add(id))throw StorageFailure("DUPLICATE_ENTRY")
            if(!hash.matches(Regex("[a-f0-9]{64}"))||size !in 1..HybridBackupStreams.ENTRY)throw StorageFailure("INVALID_SIZE")
            if(type !in setOf("ebook","audiobook")||format !in (if(type=="ebook")setOf("epub","pdf") else setOf("mp3","m4a","m4b"))||path!="arquivos/${if(type=="ebook")"ebooks" else "audiolivros"}/$hash.$format")throw StorageFailure("INVALID_PATH")
            val description="$size:$hash:$type:$format";if(paths.containsKey(path)&&paths[path]!=description)throw StorageFailure("DUPLICATE_ENTRY")
            if(!paths.containsKey(path))total=Math.addExact(total,size);paths[path]=description
            rows.put(JSONArray().put(id).put(path).put(size).put(hash).put(type).put(format).put(book))
        }
        if(total>HybridBackupStreams.TOTAL)throw StorageFailure("LIMIT_EXCEEDED")
        val tuple=JSONArray().put(c.getString("format")).put(c.getInt("formatVersion")).put(c.getString("backupId")).put(c.getString("createdAt"))
            .put(JSONArray().put("dados.zip").put(data.getLong("sizeBytes")).put(data.getString("sha256"))).put(rows)
        if(c.getInt("formatVersion")==4)tuple.put(JourneyJsonl.tuple(c.getJSONObject("journey")))
        else if(c.has("journey"))throw StorageFailure("INVALID_MANIFEST")
        return SyntheticExportCatalog.sha(tuple.toString().replace("\\/","/").toByteArray(Charsets.UTF_8))
    }
    fun verify(c:JSONObject){if(digest(c)!=c.optString("setSha256"))throw StorageFailure("INTEGRITY_MISMATCH")}
}
