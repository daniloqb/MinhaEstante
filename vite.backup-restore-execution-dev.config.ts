import {defineConfig,mergeConfig} from 'vite';
import path from 'node:path';
import production from './vite.config';
import {createReadStream,lstatSync,readFileSync,statSync} from 'node:fs';
import type {ViteDevServer} from 'vite';
function syntheticKotlinFixture(server:Pick<ViteDevServer,'middlewares'>) {
  const root=process.env.BACKUP_RESTORE_FIXTURE_ROOT;
  if(!root){server.middlewares.use('/__restore_execution_kotlin',(_req,res)=>{res.statusCode=404;res.end();});return;}
  if(!/^\/tmp\/minhaestante-4-3a-[a-z0-9-]+$/.test(root)||lstatSync(root).isSymbolicLink()
    ||!JSON.parse(readFileSync(path.join(root,'synthetic-restore-root.json'),'utf8')).synthetic)throw Error('Synthetic fixture root required');
  server.middlewares.use('/__restore_execution_kotlin',(req,res)=>{
    if(req.method!=='GET'||req.url!=='/kotlin.zip'||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress??'')
      ||!/^127\.0\.0\.1:(3427|3429)$/.test(req.headers.host??'')){res.statusCode=404;res.end();return;}
    const file=path.join(root,'kotlin-store.zip');if(lstatSync(file).isSymbolicLink()||statSync(file).size>104*1024**2){res.statusCode=404;res.end();return;}
    res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/zip');createReadStream(file).pipe(res);
  });
}
export default mergeConfig(production,defineConfig({
  base:'/',define:{__ATTACHMENTS_DEV_BUILD__:'true'},server:{host:'127.0.0.1',port:3427,strictPort:true},
  worker:{format:'es'},
  build:{rollupOptions:{input:{execution:path.resolve('diagnostics/backup-restore-execution.html')}}},
  plugins:[{name:'restore-execution-owned-fixture',configureServer:syntheticKotlinFixture,configurePreviewServer:syntheticKotlinFixture},
    {name:'restore-execution-dev-root',enforce:'post',generateBundle:{order:'post',handler(_o,bundle){
    const entry=bundle['diagnostics/backup-restore-execution.html'];if(entry?.type==='asset')this.emitFile({type:'asset',fileName:'index.html',source:entry.source});
    const manifest=bundle['manifest.webmanifest'];if(manifest?.type==='asset'){
      const value=JSON.parse(typeof manifest.source==='string'?manifest.source:new TextDecoder().decode(manifest.source));
      value.name='MinhaEstante DEV Restore Execution';value.short_name='Restore DEV';manifest.source=JSON.stringify(value);
    }
  }}}],
}));
