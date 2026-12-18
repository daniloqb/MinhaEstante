import {defineConfig, mergeConfig} from 'vite';
import path from 'node:path';
import restore from './vite.backup-restore-execution-dev.config';
export default mergeConfig(restore, defineConfig({build: {rollupOptions: {input: {
  cycle: path.resolve('diagnostics/backup-cycle.html'),
}}}}));
