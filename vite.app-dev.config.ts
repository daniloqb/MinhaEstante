import {defineConfig,mergeConfig} from 'vite';
import production from './vite.config';

/** Normal application entry, with DEV features. No diagnostic pages or synthetic seed. */
export default mergeConfig(production,defineConfig({
  define:{__ATTACHMENTS_DEV_BUILD__:'true',__AUDIOBOOK_DEV_BUILD__:'true'},
  plugins:[{name:'app-dev-identity',enforce:'post',generateBundle:{order:'post',handler(_options,bundle){
    const manifest=bundle['manifest.webmanifest'];
    if(manifest?.type==='asset'){
      const value=JSON.parse(typeof manifest.source==='string'?manifest.source:new TextDecoder().decode(manifest.source));
      value.name='MinhaEstante DEV';value.short_name='Estante DEV';manifest.source=JSON.stringify(value);
    }
  }}}],
}));
