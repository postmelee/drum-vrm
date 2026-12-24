import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { LOCAL_ASSET_LIMIT, LOCAL_CATALOG_ROUTE, parseLocalPreset, type LocalCharacterPreset } from '../src/local-character-presets.ts';

import { loopback, allowCatalogRead, allowLocalCharacterRequest } from './loopback.ts';
export { allowCatalogRead, allowLocalCharacterRequest };

async function readBounded(directory: string, name: string, max: number) {
  if (!(await lstat(directory)).isDirectory()) throw Error();
  const handle = await open(join(directory, name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size < 1 || stat.size > max) throw Error();
    return await handle.readFile();
  } finally {
    await handle.close();
  }
}

// Only the digest can select a file. Neither a URL nor the original display
// basename participates in resolving a path on the host.
export function localCharacterLibrary(): Plugin {
  return {
    name: 'drum-local-characters',
    apply: 'serve',
    async configureServer(server) {
      const { base, root, logger } = server.config;
      const route = base + LOCAL_CATALOG_ROUTE;
      const directory = join(root, '.local', 'character-library');
      const presets: LocalCharacterPreset[] = [];
      const hashes = new Set<string>();
      const host = server.config.server.host;
      if (typeof host === 'string' && (loopback.has(host) || host === 'localhost')) {
        try {
          const entries: unknown = JSON.parse((await readBounded(directory, 'index.json', 1024 * 1024)).toString());
          if (!Array.isArray(entries)) throw Error();
          for (const entry of entries) {
            try {
              const preset = parseLocalPreset(entry);
              if (presets.some(p => p.id === preset.id)) throw Error();
              presets.push(preset);
              hashes.add(preset.sha256);
              for (const image of preset.images) hashes.add(image.sha256);
            } catch {
              logger.warn('Skipped an invalid or duplicate local character preset.');
            }
          }
        } catch (error) {
          if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') logger.warn('Could not read the local character library.');
        }
      }
      // Run before Vite's static file, asset transform, and CORS handlers.
      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? '';
        if (url !== route && !url.startsWith(route + '/')) return next();
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (!allowLocalCharacterRequest(req)) return res.writeHead(403).end();
        if (url === route) {
          res.setHeader('Content-Type', 'application/json');
          return res.end(JSON.stringify(presets));
        }
        const hash = url.slice(route.length + 1);
        if (!hashes.has(hash)) return res.writeHead(404).end();
        try {
          const bytes = await readBounded(directory, hash + '.asset', LOCAL_ASSET_LIMIT);
          res.setHeader('Content-Type', 'application/octet-stream');
          res.setHeader('Content-Length', bytes.length);
          res.end(bytes);
        } catch {
          res.writeHead(404).end();
        }
      });
    },
  };
}
