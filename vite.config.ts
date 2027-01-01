import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer, defineConfig, type Plugin, searchForWorkspaceRoot } from 'vite';
import { publicStudios } from './scripts/public-studios.ts';
import { songSearchPlugin } from './scripts/song-search.ts';
import { localCharacterLibrary } from './scripts/local-character-library.ts';

const wasm = resolve('src/wasm/drum_engine_bg.wasm');
// Recompute the original demo with this build's WASM. Never package a local
// preview directory, uploaded song, model or saved project.
function grooveAsset(): Plugin {
  return {
    name: 'studio-groove',
    apply: 'build',
    async buildStart() {
      const server = await createServer({
        configFile: false, cacheDir: '.local/landing-build-cache',
        server: { middlewareMode: true, ws: false, hmr: false, watch: null },
        optimizeDeps: { noDiscovery: true },
      });
      try {
        const { studioGroove } = await server.ssrLoadModule('/scripts/landing-clip.ts');
        const source = JSON.stringify(await studioGroove(readFileSync(wasm)));
        this.emitFile({ type: 'asset', fileName: 'assets/studio-groove.json', source });
      } finally { await server.close(); }
    },
  };
}

export default defineConfig(({mode})=>({
  base: '/drum-vrm/',
  plugins: [localCharacterLibrary(),songSearchPlugin(),grooveAsset(),publicStudios()],
  define: {
    'import.meta.env.STUDIO_BETA':mode==='studio-beta',
    'import.meta.env.SEARCH_SCORES': Boolean(process.env.BRAVE_SEARCH_API_KEY),
    'import.meta.env.SEARCH_VIDEOS': Boolean(process.env.YOUTUBE_DATA_API_KEY),
  },
  // A routed build directory can put the generated binary outside the workspace.
  server: { fs: {
    allow: [searchForWorkspaceRoot(process.cwd()), ...(existsSync(wasm) ? [realpathSync(wasm)] : [])],
    // Vite 8 replaces the default deny patterns when a list is supplied.
    deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**',
      '**/.local/**', '**/character-library/**', '**/vroid-hub/**', '**/credential*.json*', '**/*.sqlite*'],
  } },
  build: {
    target: 'es2022',
    sourcemap: mode!=='studio-beta',
    rolldownOptions: {
      input: ['index.html', 'band/index.html', 'strings/index.html', 'instruments/index.html'],
    },
  },
}));
