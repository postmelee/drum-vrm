import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { resolveConfig } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import viteConfig from '../vite.config';
import { allowLocalCharacterRequest } from '../scripts/local-character-library';
import { FBX_REQUIRED } from '../src/fbx-config';
import { MAX_FBX_BYTES, MAX_FBX_TEXTURE_BYTES } from '../src/fbx-import';
import { MAX_VRM_BYTES } from '../src/vrm-import';
import { copyVRMDefault, startupCharacter, validateDefault } from '../src/character-default';
import { CHARACTER_PRESETS } from '../src/character-presets';
import { LOCAL_ASSET_LIMIT, listLocalCharacterPresets, loadLocalCharacterPreset, parseLocalPreset } from '../src/local-character-presets';

const hash = (content: string) => createHash('sha256').update(content).digest('hex');
const model = { name: 'test.fbx', label: 'My model', sha256: hash('model') };
const image = { name: 'Color.png', sha256: hash('image') };
const config = { bones: Object.fromEntries(FBX_REQUIRED.map((name, i) => [name, String(i)])), metersPerUnit: .01, textures: { 0: 'color.png' } };
const response = (text: string, length = text.length) => new Response(text, { headers: { 'Content-Length': String(length) } });

describe('startup character', () => {
  const preferred = parseLocalPreset({ ...model, name: 'basic.vrm', preferred: true });
  const other = parseLocalPreset({ ...model, sha256: hash('other'), config, images: [image] });
  it('uses the unique preference independently of order and never starts an FBX setup dialog', () => {
    expect(startupCharacter(undefined, [other], CHARACTER_PRESETS)).toBeUndefined();
    expect(startupCharacter(undefined, [other, preferred], CHARACTER_PRESETS)).toBe(preferred);
    expect(startupCharacter(undefined, [preferred, other], CHARACTER_PRESETS)).toBe(preferred);
    expect(() => startupCharacter(undefined, [preferred, {...other, preferred:true}], [])).toThrow();
    expect(() => parseLocalPreset({ ...model, preferred: true })).toThrow();
    expect(() => parseLocalPreset({ ...preferred, preferred: 'yes' })).toThrow();
    expect(() => startupCharacter({kind:'preset', id:preferred.id}, [parseLocalPreset(model)], [])).toThrow();
  });
  it('respects browser overrides and rejects stale preset IDs without trying a URL or another model', () => {
    const list = [preferred, other];
    expect(startupCharacter({kind:'native'}, list, CHARACTER_PRESETS)).toBeUndefined();
    for (const entry of [other, CHARACTER_PRESETS[0]]) {
      expect(startupCharacter({kind:'preset', id:entry.id}, list, CHARACTER_PRESETS)).toBe(entry);
    }
    expect(() => startupCharacter({kind:'preset', id:'https://example.org/model.vrm'}, list, [])).toThrow();
  });
  it('verifies a browser VRM copy and refuses corrupt or substituted data before import', async () => {
    const file = new File(['model'], 'avatar.vrm');
    const saved = await copyVRMDefault(file, model.sha256);
    const copy = startupCharacter(saved, [preferred], []);
    expect(copy).toBeInstanceOf(File);
    expect(copy).not.toBe(file);
    expect(await (copy as File).text()).toBe('model');
    for (const value of [{...saved, sha256:hash('other')}, {...saved, file:new File(['model'], 'x.fbx')},
      {...saved, file:'not a file'}, {kind:'preset'}, null]) {
      await expect(validateDefault(value)).rejects.toThrow();
    }
  });
});

describe('dev-only local characters', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps Vite filesystem protections when excluding the private library from static routes', async () => {
    const defaults = await resolveConfig({ configFile: false, envDir: false }, 'serve');
    const app = await resolveConfig({ ...viteConfig({command:'serve', mode:'development'}), configFile: false, envDir: false }, 'serve');
    expect(app.server.fs.strict).toBe(true);
    expect(app.server.fs.deny).toEqual(expect.arrayContaining([...defaults.server.fs.deny, '**/character-library/**']));
  });

  it('restricts reads to explicit same-origin POSTs on the bound loopback port', () => {
    const headers = { host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173', 'sec-fetch-site': 'same-origin', 'x-drum-local': '1' };
    const socket = { remoteAddress: '127.0.0.1', localAddress: '127.0.0.1', localPort: 5173 };
    const request = { method: 'POST', headers, socket };
    expect(allowLocalCharacterRequest(request as unknown as IncomingMessage)).toBe(true);
    for (const change of [
      { method: 'GET' }, { socket: { ...socket, remoteAddress: '192.0.2.5' } },
      { socket: { ...socket, localAddress: '192.0.2.6' } }, { socket: { ...socket, localPort: 4000 } },
      { headers: { ...headers, origin: 'http://127.0.0.1:5000' } }, { headers: { ...headers, 'sec-fetch-site': 'cross-site' } },
      { headers: { ...headers, host: 'example.org:5173', origin: 'http://example.org:5173' } },
      { headers: { ...headers, 'x-drum-local': undefined } },
    ]) expect(allowLocalCharacterRequest({ ...request, ...change } as unknown as IncomingMessage)).toBe(false);
  });

  it('rebuilds the selector ID from the digest and accepts only basenames and matching companion keys', () => {
    const preset = parseLocalPreset({ ...model, id: 'native', url: 'https://example.org', images: [image], config });
    expect(preset).toEqual({ ...model, id: 'private-' + model.sha256, format: 'fbx', images: [image], config });
    expect(parseLocalPreset({ ...model, name: 'sample.VRM' })).toMatchObject({ format: 'vrm', images: [] });
    for (const change of [
      { name: '../file.fbx' }, { name: 'test.txt' }, { sha256: '../index.json' }, { label: '' },
      { images: [model] }, { images: [{ ...image, name: 'dir\\a.png' }] }, { images: [image, { ...image, name: 'color.png' }] },
      { name: 'sample.vrm', images: [image] }, { config }, { images: [image], config: { ...config, bones: {} } },
    ]) expect(() => parseLocalPreset({ ...model, ...change })).toThrow();
    expect([MAX_VRM_BYTES, MAX_FBX_BYTES, MAX_FBX_TEXTURE_BYTES]).toEqual(Array(3).fill(LOCAL_ASSET_LIMIT));
  });

  it('lists metadata without loading assets, then delivers only the chosen original files and mapping', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json([{ ...model, images: [image], config }]))
      .mockResolvedValueOnce(response('model')).mockResolvedValueOnce(response('image'));
    vi.stubGlobal('fetch', fetcher);
    const [preset] = await listLocalCharacterPresets();
    expect(fetcher).toHaveBeenCalledTimes(1);
    const loaded = await loadLocalCharacterPreset(preset);
    expect(loaded.config).toEqual(config);
    expect(loaded.file.name).toBe(model.name);
    expect(loaded.images[0].name).toBe(image.name);
    expect(await loaded.images[0].text()).toBe('image');
    const base = import.meta.env.BASE_URL + '__local_characters';
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([base, base + '/' + model.sha256, base + '/' + image.sha256]);
    for (const [, options] of fetcher.mock.calls) expect(options).toMatchObject({
      method: 'POST', mode: 'same-origin', redirect: 'error', cache: 'no-store', headers: { 'X-Drum-Local': '1' },
    });
  });

  it('rejects replaced models, companion mismatches, oversized responses and cancellation', async () => {
    const preset = parseLocalPreset({ ...model, images: [image] });
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response('other'))
      .mockResolvedValueOnce(response('model')).mockResolvedValueOnce(response('other'))
      .mockResolvedValueOnce(response('model', LOCAL_ASSET_LIMIT + 1));
    vi.stubGlobal('fetch', fetcher);
    for (let i = 0; i < 3; i++) await expect(loadLocalCharacterPreset(preset)).rejects.toThrow();
    const controller = new AbortController();
    controller.abort();
    await expect(loadLocalCharacterPreset(preset, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetcher).toHaveBeenCalledTimes(4);
  });
});
