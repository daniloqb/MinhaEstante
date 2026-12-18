import {defineConfig,mergeConfig} from 'vite';
import path from 'node:path';
import production from './vite.config';
export default mergeConfig(production,defineConfig({
  define:{__ATTACHMENTS_DEV_BUILD__:'true'},
  build:{rollupOptions:{input:{androidRestore:path.resolve('diagnostics/backup-restore-android.html')}}},
  plugins:[{name:'synthetic-android-restore-root',enforce:'post',generateBundle:{order:'post',handler(_o,bundle){
    const html=bundle['diagnostics/backup-restore-android.html'];
    if(html?.type==='asset')this.emitFile({type:'asset',fileName:'index.html',source:html.source});
  }}}],
}));
