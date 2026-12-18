package com.booknookapp

import org.json.JSONArray
import org.json.JSONObject
import java.io.*
import java.nio.charset.CodingErrorAction
import java.security.MessageDigest

/** Streaming versioned JSONL. Partition targets are preferences; the largest single record may exceed them. */
internal object JourneyJsonl {
    const val INDEX="jornada/indice.jsonl"
    val kinds=listOf("entries","entryBooks","entryLinks")
    fun demand(ok:Boolean,code:String="INTEGRITY_MISMATCH") {if(!ok)throw StorageFailure(code)}
    private fun quote(value:String):String {
        val out=StringBuilder("\"");var i=0
        while(i<value.length){val c=value[i];when(c){
            '"'->out.append("\\\"");'\\'->out.append("\\\\");'\b'->out.append("\\b");'\u000c'->out.append("\\f");'\n'->out.append("\\n");'\r'->out.append("\\r");'\t'->out.append("\\t")
            else->if(c.code<32||Character.isSurrogate(c)&&!(Character.isHighSurrogate(c)&&i+1<value.length&&Character.isLowSurrogate(value[i+1]))){out.append("\\u").append(c.code.toString(16).padStart(4,'0'))}
                else {out.append(c);if(Character.isHighSurrogate(c)){i++;out.append(value[i])}}
        };i++};return out.append('"').toString()
    }
    private fun json(v:Any?,fingerprint:Boolean):String=when(v){
        is JSONObject->v.keys().asSequence().toList().sorted().joinToString(",","{","}"){quote(it)+":"+json(v.get(it),fingerprint)}
        is JSONArray->(0 until v.length()).joinToString(",","[","]"){json(v.get(it),fingerprint)}
        null,JSONObject.NULL->"null"
        is String->quote(v)
        is Number->if(fingerprint){val d=v.toDouble();demand(d.isFinite(),"INVALID_REFERENCE");"{\"\$number\":\""+java.lang.Long.toHexString(java.lang.Double.doubleToLongBits(if(d==0.0)0.0 else d)).padStart(16,'0')+"\"}"}else v.toString()
        else->v.toString()
    }
    fun canonical(v:Any?)=json(v,false)
    fun bytes(v:Any?)=(canonical(v)+"\n").toByteArray(Charsets.UTF_8)
    private fun hex(sha:MessageDigest)=sha.digest().joinToString(""){"%02x".format(it)}
    fun path(kind:String,ordinal:Long)="jornada/${mapOf("entries" to "registros","entryBooks" to "vinculos","entryLinks" to "conexoes").getValue(kind)}-${ordinal.toString().padStart(6,'0')}.jsonl"
    fun file(root:File,path:String):File {
        demand(path==INDEX||path.matches(Regex("jornada/(registros|vinculos|conexoes)-[0-9]{6,}\\.jsonl")),"INVALID_PATH")
        return File(root,"stage-${SyntheticExportCatalog.sha(path.toByteArray())}.bin")
    }
    private fun text(v:Any?)=v is String && v.isNotBlank() && !v.contains('\u0000')
    private fun uuid(v:Any?)=v is String && v.matches(Regex("[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89abAB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}"))
    private fun date(v:Any?)=v is Number && v.toDouble().isFinite() && v.toDouble()==v.toLong().toDouble() && v.toLong() in 0..8640000000000000L
    private fun keys(row:JSONObject,required:Set<String>,optional:Set<String> = emptySet()) {val actual=row.keys().asSequence().toSet();demand(actual.containsAll(required)&&actual.all{it in required||it in optional},"INVALID_REFERENCE")}
    private fun validateRecord(kind:String,row:JSONObject){
        demand(uuid(row.opt("uuid"))&&date(row.opt("createdAt")),"INVALID_REFERENCE")
        when(kind){
            "entries"->{
                keys(row,setOf("uuid","type","body","createdAt","updatedAt","isFavorite","tags","openQuestion","homeEligible","sourceAttribution","readingAnchor"))
                val type=row.optString("type");demand(type in setOf("note","quote","reflection","free")&&text(row.opt("body"))&&date(row.opt("updatedAt"))&&row.getLong("updatedAt")>=row.getLong("createdAt"),"INVALID_REFERENCE")
                for(key in listOf("isFavorite","openQuestion","homeEligible"))demand(row.opt(key) is Boolean,"INVALID_REFERENCE")
                demand((type=="reflection"||!row.getBoolean("openQuestion"))&&(type=="quote"||!row.getBoolean("homeEligible")),"INVALID_REFERENCE")
                val tags=row.optJSONArray("tags");demand(tags!=null,"INVALID_REFERENCE");val names=mutableSetOf<String>()
                for(i in 0 until tags!!.length())demand(text(tags.get(i))&&names.add(tags.getString(i)),"INVALID_REFERENCE")
                if(!row.isNull("sourceAttribution")){val a=row.optJSONObject("sourceAttribution");demand(type=="quote"&&a!=null&&a.length()>0,"INVALID_REFERENCE");keys(a!!,emptySet(),setOf("author","work"));a.keys().forEach{demand(text(a.get(it)),"INVALID_REFERENCE")}}
                if(!row.isNull("readingAnchor")){
                    val a=row.optJSONObject("readingAnchor");demand(a!=null,"INVALID_REFERENCE");keys(a!!,setOf("type","value"),setOf("chapter"));if(a.has("chapter"))demand(text(a.get("chapter")),"INVALID_REFERENCE")
                    val value=a.get("value");when(a.getString("type")){
                        "physical_page","pdf_page"->demand(value is Number&&value.toDouble().isFinite()&&value.toDouble()==value.toLong().toDouble()&&value.toLong()>=1,"INVALID_REFERENCE")
                        "audio_seconds"->demand(value is Number&&value.toDouble().isFinite()&&value.toDouble()>=0,"INVALID_REFERENCE")
                        "epub_cfi"->demand(value is String&&value.matches(Regex("epubcfi\\(.+\\)")),"INVALID_REFERENCE")
                        "chapter_text"->demand(text(value),"INVALID_REFERENCE")
                        else->throw StorageFailure("INVALID_REFERENCE")
                    }
                }
            }
            "entryBooks"->{keys(row,setOf("uuid","entryUuid","bookUuid","isPrimary","createdAt"));demand(uuid(row.opt("entryUuid"))&&row.opt("bookUuid") is String&&row.getString("bookUuid").isNotEmpty()&&row.opt("isPrimary") is Boolean,"INVALID_REFERENCE")}
            "entryLinks"->{keys(row,setOf("uuid","sourceUuid","targetUuid","relation","createdAt"));demand(uuid(row.opt("sourceUuid"))&&uuid(row.opt("targetUuid"))&&row.getString("sourceUuid")!=row.getString("targetUuid")&&row.optString("relation") in setOf("inspired_by","related"),"INVALID_REFERENCE")}
            else->throw StorageFailure("INVALID_REFERENCE")
        }
    }
    private fun objectLine(line:String):JSONObject {val parser=org.json.JSONTokener(line);val value=parser.nextValue();demand(value is JSONObject&&parser.nextClean()=='\u0000',"INVALID_MANIFEST");return value as JSONObject}
    class Fingerprint {
        private val sha=MessageDigest.getInstance("SHA-256")
        private val counts=LongArray(3);private var kind=0;private var last=""
        fun add(type:String,row:JSONObject){validateRecord(type,row);val pos=kinds.indexOf(type);demand(pos>=kind,"INVALID_REFERENCE");if(pos!=kind){kind=pos;last=""}
            val uuid=row.getString("uuid");demand(uuid>last,"DUPLICATE_ENTRY");last=uuid
            counts[pos]=Math.addExact(counts[pos],1);sha.update((type+"\n"+json(row,true)+"\n").toByteArray(Charsets.UTF_8))
        }
        fun finish()=JSONObject().put("entries",counts[0]).put("entryBooks",counts[1]).put("entryLinks",counts[2]).put("contentSha256",hex(sha))
    }
    fun descriptor(j:JSONObject) {
        demand(j.keys().asSequence().toSet()==setOf("archivePath","sizeBytes","sha256","entries","entryBooks","entryLinks","contentSha256","parts","totalBytes"),"INVALID_MANIFEST")
        demand(j.getString("archivePath")==INDEX,"INVALID_PATH")
        for(k in listOf("sizeBytes","entries","entryBooks","entryLinks","parts","totalBytes"))demand(j.getLong(k) in 0..9007199254740991L,"INVALID_SIZE")
        demand(j.getLong("sizeBytes")>0&&j.getLong("totalBytes")>=j.getLong("sizeBytes"),"INVALID_SIZE")
        for(k in listOf("sha256","contentSha256"))demand(j.getString(k).matches(Regex("[a-f0-9]{64}")),"INVALID_HASH")
        demand((kinds.sumOf{j.getLong(it)}==0L)==(j.getLong("parts")==0L),"INVALID_MANIFEST")
    }
    fun tuple(j:JSONObject):JSONArray {descriptor(j);return JSONArray(listOf(j.getString("archivePath"),j.getLong("sizeBytes"),j.getString("sha256"),j.getLong("entries"),j.getLong("entryBooks"),j.getLong("entryLinks"),j.getString("contentSha256"),j.getLong("parts"),j.getLong("totalBytes")))}
    fun write(rows:Sequence<Pair<String,JSONObject>>,root:File,check:()->Unit={},target:Long=256*1024):JSONObject {
        demand(target>0,"INVALID_SIZE");val index=file(root,INDEX);demand(!index.exists(),"CONFLICT")
        val indexSha=MessageDigest.getInstance("SHA-256");var indexBytes=0L;var total=0L;var ordinal=0L
        var part:FileOutputStream?=null;var partSha=MessageDigest.getInstance("SHA-256");var size=0L;var count=0L;var kind="entries"
        val fingerprint=Fingerprint()
        index.outputStream().use {out->
            fun line(value:JSONObject){val data=bytes(value);out.write(data);indexSha.update(data);indexBytes=Math.addExact(indexBytes,data.size.toLong())}
            fun closePart(){val stream=part?:return;stream.fd.sync();stream.close();part=null
                line(JSONObject().put("archivePath",path(kind,ordinal)).put("kind",kind).put("records",count).put("sizeBytes",size).put("sha256",hex(partSha)));total=Math.addExact(total,size)}
            try {
                line(JSONObject().put("format","booknook-journey").put("version",1))
                for((type,row) in rows){check();fingerprint.add(type,row);val data=bytes(row)
                    if(part!=null&&(type!=kind||size>=target||size+data.size>target))closePart()
                    if(part==null){kind=type;ordinal++;val file=file(root,path(kind,ordinal));demand(!file.exists(),"CONFLICT");part=file.outputStream();partSha=MessageDigest.getInstance("SHA-256");size=0;count=0}
                    var offset=0;while(offset<data.size){check();val n=minOf(65536,data.size-offset);part!!.write(data,offset,n);partSha.update(data,offset,n);size+=n;offset+=n};count++
                }
                closePart();check();out.fd.sync()
            }finally{part?.close()}
        }
        return fingerprint.finish().put("archivePath",INDEX).put("sizeBytes",indexBytes).put("sha256",hex(indexSha)).put("parts",ordinal).put("totalBytes",total+indexBytes).also(::descriptor)
    }
    /** Strict UTF-8 and mandatory newline, with memory bounded by one record rather than a whole file. */
    fun lines(open:()->InputStream,expected:JSONObject,check:()->Unit={}):Sequence<String> = sequence {
        val sha=MessageDigest.getInstance("SHA-256");var size=0L;val line=ByteArrayOutputStream();val buffer=ByteArray(65536)
        open().use{input->while(true){check();val n=input.read(buffer);if(n<0)break;if(n==0)continue
            size+=n;demand(size<=expected.getLong("sizeBytes"));sha.update(buffer,0,n)
            var start=0;for(i in 0 until n)if(buffer[i]==10.toByte()){
                line.write(buffer,start,i-start);demand(line.size()>0)
                val text=Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(java.nio.ByteBuffer.wrap(line.toByteArray())).toString()
                line.reset();start=i+1;yield(text)
            };line.write(buffer,start,n-start)
        }}
        demand(line.size()==0&&size==expected.getLong("sizeBytes")&&hex(sha)==expected.getString("sha256"))
    }
    fun parts(j:JSONObject,open:(String)->InputStream,check:()->Unit={}):Sequence<JSONObject> = sequence {
        descriptor(j);var header=false;var ordinal=0L;var total=j.getLong("sizeBytes");var lastKind=0
        val counts=LongArray(3)
        for(line in lines({open(INDEX)},j,check)){
            val row=objectLine(line)
            if(!header){demand(canonical(row)==canonical(JSONObject().put("format","booknook-journey").put("version",1)),"INVALID_MANIFEST");header=true;continue}
            val type=row.getString("kind");val pos=kinds.indexOf(type);demand(pos>=lastKind,"INVALID_MANIFEST");lastKind=pos;ordinal++
            demand(row.keys().asSequence().toSet()==setOf("archivePath","kind","records","sizeBytes","sha256"),"INVALID_MANIFEST")
            demand(row.getString("archivePath")==path(type,ordinal)&&row.getLong("records")>0&&row.getLong("sizeBytes")>0&&row.getString("sha256").matches(Regex("[a-f0-9]{64}")),"INVALID_REFERENCE")
            counts[pos]=Math.addExact(counts[pos],row.getLong("records"));total=Math.addExact(total,row.getLong("sizeBytes"));demand(ordinal<=j.getLong("parts")&&total<=j.getLong("totalBytes"))
            yield(row)
        }
        demand(header&&ordinal==j.getLong("parts")&&total==j.getLong("totalBytes")&&kinds.indices.all{counts[it]==j.getLong(kinds[it])})
    }
    fun rows(j:JSONObject,open:(String)->InputStream,check:()->Unit={}):Sequence<Pair<String,JSONObject>> = sequence {
        val fingerprint=Fingerprint()
        for(p in parts(j,open,check)){var count=0L;val kind=p.getString("kind")
            for(line in lines({open(p.getString("archivePath"))},p,check)){val row=objectLine(line);fingerprint.add(kind,row);count++;yield(kind to row)}
            demand(count==p.getLong("records"))
        }
        val summary=fingerprint.finish();demand((kinds+"contentSha256").all{summary.get(it).toString()==j.get(it).toString()})
    }
    fun copy(input:InputStream,output:OutputStream?,expected:Long,hash:String,check:()->Unit={},progress:(Long)->Unit={}) {
        demand(expected in 1..9007199254740991L,"INVALID_SIZE");val sha=MessageDigest.getInstance("SHA-256");val buffer=ByteArray(65536);var count=0L
        while(true){check();val n=input.read(buffer);if(n<0)break;if(n==0)continue;count=Math.addExact(count,n.toLong());demand(count<=expected);sha.update(buffer,0,n);output?.write(buffer,0,n);progress(count)}
        demand(count==expected&&hex(sha)==hash)
    }
    fun verify(j:JSONObject,open:(String)->InputStream,check:()->Unit={}) {for(row in rows(j,open,check)){check()}}
}
