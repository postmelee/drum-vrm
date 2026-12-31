import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

// Only the locally generated dancers, scripts and styles are embedded.
// No public asset folder, network connection or file:// sibling requests.
export async function buildViewer(dir, live = false, names = ['Windmill', 'Slam', 'Rebound'], layers = []) {
  const files = live
    ? ['Club', 'Loops/Entrants', ...names.map(name => 'Loops/' + name), ...layers.map(name => 'Layers/' + name)]
    : ['Cap', 'Beanie', 'Pit', 'Duel'];
  return bundleViewer(dir, files, live ? 'Pit Room' : 'Loop Room', layers.length);
}

export function buildPairViewer(dir, pairs) {
  return bundleViewer(
    dir,
    pairs.map(m => 'Pairs/' + m.name),
    'Pairs',
    0,
    pairs.map(m => m.pair),
  );
}

async function bundleViewer(dir, files, title, layerCount, pairs) {
  const local = name => fileURLToPath(new URL(name, import.meta.url));
  const [bundle, html, css, license, ...models] = await Promise.all([
    build({
      configFile: false,
      publicDir: false,
      cacheDir: local('../../.local/audience.noindex/vite'),
      build: {
        write: false,
        target: 'es2022',
        lib: { entry: local('viewer-controls.mjs'), formats: ['es'], name: 'LoopRoom' },
        rolldownOptions: { output: { codeSplitting: false } },
      },
    }),
    readFile(local('viewer.html'), 'utf8'),
    readFile(local('viewer.css'), 'utf8'),
    readFile(local('../../node_modules/three/LICENSE'), 'utf8'),
    ...files.map(name => readFile(join(dir, name + '.glb'))),
  ]);
  const code = [bundle]
    .flat()
    .flatMap(b => b.output)
    .find(o => o.type === 'chunk' && o.isEntry).code;
  const data = models
    .map(
      (file, i) => `<script id="dancer${i}" type="application/octet-stream">${file.toString('base64')}</script>`,
    )
    .join('\n');
  const dataBlock = (id, values, attrs = '') =>
    `<script id="${id}" type="application/json"${attrs}>${JSON.stringify(values).replaceAll('<', '\\u003c')}</script>`;
  const modes =
    title === 'Loop Room'
      ? ''
      : dataBlock(
          'club',
          files.map(f => f.split('/').at(-1)),
          ` data-layers="${layerCount}"`,
        ) + (pairs ? dataBlock('pairs', pairs) : '');
  const page = html
    .replace('<!-- styles -->', () => `<style>${css}</style>`)
    .replace(
      '<!-- studio -->',
      () => `${modes}${data}
<script type="text/plain" id="three-license">${license}</script>
<script type="module">${code.replace(/<\/script/gi, '<\\/script')}</script>`,
    );
  const target = join(dir, title + '.html');
  await writeFile(target + '.partial', page);
  await rename(target + '.partial', target);
  return target;
}
