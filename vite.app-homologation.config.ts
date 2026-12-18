import {defineConfig,mergeConfig} from 'vite';
import production from './vite.config';

/** Normal product UI. The legacy flag enables library features, not diagnostic pages. */
export default mergeConfig(production,defineConfig({
  define:{__ATTACHMENTS_DEV_BUILD__:'true',__AUDIOBOOK_DEV_BUILD__:'true'},
  plugins:[{name:'homologation-identity',enforce:'post',generateBundle:{order:'post',handler(_options,bundle){
    const manifest=bundle['manifest.webmanifest'];
    if(manifest?.type==='asset'){
      const value=JSON.parse(typeof manifest.source==='string'?manifest.source:new TextDecoder().decode(manifest.source));
      value.name='MinhaEstante Homologação';value.short_name='Estante Homolog';manifest.source=JSON.stringify(value);
    }
  }}}],
}));
