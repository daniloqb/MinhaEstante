import { defineConfig, mergeConfig } from 'vite';
import type { ViteDevServer } from 'vite';
import path from 'node:path';
import { createReadStream, lstatSync, readFileSync, statSync } from 'node:fs';
import production from './vite.config';

function attachFixtures(server: Pick<ViteDevServer,'middlewares'>) {
    const root=process.env.BACKUP_RESTORE_FIXTURE_ROOT;if(!root)return;
    if(!/^\/tmp\/minhaestante-4-3a-[a-z0-9-]+$/.test(root) || lstatSync(root).isSymbolicLink()
      || !JSON.parse(readFileSync(path.join(root,'synthetic-restore-root.json'),'utf8')).synthetic)throw Error('Exclusive synthetic restore root required');
    server.middlewares.use('/__restore_fixture',(req,res)=>{
      const name=(req.url??'').replace(/^\//,'');
      if(req.method!=='GET' || !['web-small.zip','web-zip64.zip','web-streaming.zip'].includes(name)
        || !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress??'')
        || !/^(127\.0\.0\.1|localhost)(?::3424|:3426)$/.test(req.headers.host??'')){res.statusCode=404;res.end();return;}
      const file=path.join(root,name);if(lstatSync(file).isSymbolicLink() || statSync(file).size>132*1024**2){res.statusCode=404;res.end();return;}
      res.setHeader('Content-Type','application/zip');res.setHeader('Cache-Control','no-store');createReadStream(file).pipe(res);
    });
}

/** Opt-in loopback diagnostic. Never imported by the public app or used for publication. */
export default mergeConfig(production,defineConfig({
  base:'/',
  define:{__ATTACHMENTS_DEV_BUILD__:'true'},
  server:{host:'127.0.0.1',port:3424,strictPort:true},
  build:{rollupOptions:{input:{restore:path.resolve('diagnostics/backup-restore.html')}}},
  plugins:[{name:'restore-diagnostic-root',enforce:'post',generateBundle:{order:'post',handler(_options,bundle){
    const entry=bundle['diagnostics/backup-restore.html'];
    if(entry?.type==='asset')this.emitFile({type:'asset',fileName:'index.html',source:entry.source});
    const manifest=bundle['manifest.webmanifest'];
    if(manifest?.type==='asset'){
      const value=JSON.parse(typeof manifest.source==='string'?manifest.source:new TextDecoder().decode(manifest.source));
      value.name='MinhaEstante DEV Restore';value.short_name='Restore DEV';manifest.source=JSON.stringify(value);
    }
  }}},{name:'restore-owned-synthetic-fixtures',configureServer:attachFixtures,configurePreviewServer:attachFixtures}],
}));
