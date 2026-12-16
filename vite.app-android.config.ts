import {defineConfig,mergeConfig} from 'vite';
import production from './vite.config';

/** Functional Android app. The native capability and package identity remain mandatory. */
export default mergeConfig(production,defineConfig({
  define:{__ATTACHMENTS_DEV_BUILD__:'true',__AUDIOBOOK_DEV_BUILD__:'true'},
}));
