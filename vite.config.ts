import { existsSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, searchForWorkspaceRoot } from 'vite';
import { localCharacterLibrary } from './scripts/local-character-library.ts';

const wasm = resolve('src/wasm/drum_engine_bg.wasm');
export default defineConfig({
  base: '/drum-vrm/',
  plugins: [localCharacterLibrary()],
  // A routed build directory can put the generated binary outside the workspace.
  server: { fs: {
    allow: [searchForWorkspaceRoot(process.cwd()), ...(existsSync(wasm) ? [realpathSync(wasm)] : [])],
    // Vite 8 replaces the default deny patterns when a list is supplied.
    deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**',
      '**/character-library/**', '**/vroid-hub/**', '**/credential*.json*'],
  } },
  build: { target: 'es2022', sourcemap: true },
});
