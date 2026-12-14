import {defineConfig} from 'vite';
import {readFileSync} from 'node:fs';
/** Separate trusted shell, packaged only by the Android DEV/homologation build scripts. No Capacitor runtime. */
export default defineConfig({root:'src/reader/epub',base:'./',publicDir:false,plugins:[{name:'epub-notices',generateBundle(){const sources=['epubjs/license','dompurify/LICENSE','@xmldom/xmldom/LICENSE'];this.emitFile({type:'asset',fileName:'THIRD_PARTY_NOTICES.txt',source:sources.map(name=>name+'\n'+readFileSync('node_modules/'+name,'utf8')).join('\n\n')});}}],build:{target:'es2020',emptyOutDir:true}});
