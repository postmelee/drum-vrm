import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { orderHubPresets, HUB_MODELS, hubCredit, hubFileMatches, loadBundledFile, matchesListing, prepareHubFile, saveHubFile } from '../src/character-library';
import * as settings from '../src/character-default';
import * as presets from '../src/character-presets';
import { startupCharacter } from '../src/character-default';
import { CHARACTER_PRESETS } from '../src/character-presets';
import { parseLocalPreset } from '../src/local-character-presets';
import { MAX_VRM_BYTES } from '../src/vrm-import';

const felix = HUB_MODELS.filter(m => m.creator === 'felix catux');
const unity = HUB_MODELS.find(m => m.id === '6509103605779193270')!;
const stub = (size: number, name = 'model.vrm') => ({ name, size } as File);
const consent = (credit: string, corporate: string, individual: string) => ({
  licenseName: 'Other',
  otherLicenseUrl: 'https://hub.vroid.com/license?version=1&redistribution=allow&credit=' + credit +
    '&corporate_commercial_use=' + corporate + '&personal_commercial_use=' + individual,
});

describe('Hub source catalog', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('requires the exact published digest even when the size and embedded Hub terms match', async () => {
    const bytes = new Uint8Array(readFileSync(new URL('../public/characters/unity-chan-sporty.vrm', import.meta.url)));
    const published = CHARACTER_PRESETS.find(p => p.sourceModelId === unity.id)!;
    const entry = await prepareHubFile(unity, new File([bytes], 'copy.vrm'));
    expect(entry.preset.sha256).toBe(published.sha256);
    bytes[bytes.length - 1] ^= 1;
    await expect(prepareHubFile(unity, new File([bytes], 'changed.vrm'))).rejects.toThrow(/Sporty/);
    const fetchPreset = vi.spyOn(presets, 'loadCharacterPreset').mockResolvedValue(entry.file);
    const read = vi.spyOn(settings, 'characterSettings').mockResolvedValueOnce(entry.file)
      .mockResolvedValueOnce(new File([bytes], 'damaged.vrm'));
    await expect(loadBundledFile(published, [entry.preset])).resolves.toBe(entry.file);
    expect(fetchPreset).not.toHaveBeenCalled();
    await expect(loadBundledFile(published, [entry.preset])).resolves.toBe(entry.file);
    expect(fetchPreset).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('protects another saved digest in the same read-write transaction', async () => {
    const hub = felix[0], id = 'hub-' + hub.id, sha256 = 'a'.repeat(64);
    const entry = { preset: { hub, id, sha256 }, file: stub(hub.bytes) };
    const previous = { id, sha256: 'b'.repeat(64) };
    const put = vi.fn();
    vi.spyOn(settings, 'characterSettings').mockImplementation(async (mode, operation) => {
      expect(mode).toBe('readwrite');
      const request = operation({ get: () => ({ result:previous }), put } as unknown as IDBObjectStore);
      request.onsuccess!.call(request, new Event('success'));
      return request.result;
    });
    await expect(saveHubFile(entry)).rejects.toThrow();
    expect(put).not.toHaveBeenCalled();
    previous.sha256 = sha256;
    await saveHubFile(entry);
    expect(put.mock.calls).toEqual([[entry.file,'vrm:' + id],[{ id,sha256 },'hub:' + id]]);
  });

  it('offers two reviewed Hub presets and keeps the other 16 entries source-only', () => {
    expect(felix).toHaveLength(17);
    expect(HUB_MODELS).toHaveLength(18);
    expect(new Set(HUB_MODELS.map(m => m.id)).size).toBe(HUB_MODELS.length);
    expect(new Set(HUB_MODELS.map(m => m.bytes)).size).toBe(HUB_MODELS.length);
    for (const m of HUB_MODELS) {
      expect(m.id).toMatch(/^\d+$/);
      expect(m.source).toMatch(/^https:\/\/hub\.vroid\.com\/en\/characters\/\d+\/models\/\d+$/);
      expect(m.source.endsWith('/' + m.id)).toBe(true);
      expect(m.bytes).toBeGreaterThan(0);
      expect(m.bytes).toBeLessThanOrEqual(MAX_VRM_BYTES);
      expect(m.downloadable).toBe(true);
      const bundled = CHARACTER_PRESETS.filter(p => p.source === m.source);
      const included = m === unity || m.id === '6065850769869039752';
      expect(bundled).toHaveLength(included ? 1 : 0);
      if (included) expect(bundled[0]).toMatchObject({ sourceModelId: m.id, bytes: m.bytes });
      if (m === unity) expect(bundled[0]).toMatchObject({ sourceModelId: m.id, bytes: m.bytes, credit: hubCredit(m) });
      expect(hubCredit(m)).toContain(m.creator);
    }
    expect(hubCredit(unity)).toContain('© Unity Technologies Japan/UCL');
  });

  it('keeps the reload order for batches and renewed copies', () => {
    const rows = HUB_MODELS.map(hub => ({id:'hub-'+hub.id,hub,sha256:'a'.repeat(64)}));
    const updated = {...rows[0],sha256:'b'.repeat(64)};
    expect(orderHubPresets([...rows.slice().reverse(),updated])).toEqual([updated,...rows.slice(1)]);
  });

  it('uses original sizes regardless of filename and rejects drift and duplicate slots', () => {
    const a = stub(felix[0].bytes, 'renamed.VRM'), b = stub(unity.bytes);
    expect(hubFileMatches([b,a]).map(m => m.model)).toEqual([unity,felix[0]]);
    for (const input of [[a,a],[stub(a.size, 'foo.jpg')],[stub(b.size+1)],[stub(MAX_VRM_BYTES+1)]]) {
      expect(() => hubFileMatches(input)).toThrow();
    }
  });

  it('checks version and license independently of the size match and never visits metadata URLs', async () => {
    const personal = consent('unnecessary', 'disallow', 'disallow');
    const commercial = consent('necessary', 'allow', 'profit');
    expect(felix.every(m => matchesListing(m,'0.0',personal))).toBe(true);
    expect(matchesListing(unity,'0.0',commercial)).toBe(true);
    expect(matchesListing(unity,'1.0',commercial)).toBe(false);
    expect(matchesListing(unity,'0.0',personal)).toBe(false);
    for (const change of ['https://example.org', 'bad', personal.otherLicenseUrl.replace('allow&credit', 'disallow&credit'),
      personal.otherLicenseUrl.replace('hub.vroid.com','hub.vroid.com.invalid')]) {
      expect(matchesListing(felix[0],'0.0',{...personal,otherLicenseUrl:change})).toBe(false);
    }
    const smallest = [...felix].sort((a,b) => a.bytes-b.bytes)[0];
    await expect(prepareHubFile(smallest, new File([new Uint8Array(smallest.bytes)],'broken.vrm'))).rejects.toThrow();
  });

  it('restores only explicitly linked presets and accepts private credits only as numeric string IDs', () => {
    const hub = felix[0], id = 'hub-' + hub.id;
    const entry = { hub, id, sha256: 'a'.repeat(64) };
    const local = { name:'local.vrm', label:'Local', preferred:true, sha256:'b'.repeat(64) };
    const dev = parseLocalPreset({ ...local, hubId:hub.id });
    expect(dev.hubId).toBe(hub.id);
    for (const hubId of [Number(hub.id), hub.source, '', '../file']) {
      expect(() => parseLocalPreset({ ...local, hubId })).toThrow();
    }
    expect(startupCharacter(undefined,[dev],[],[entry])).toBe(dev);
    expect(startupCharacter({ kind:'preset',id },[dev],[],[entry])).toBe(entry);
    expect(() => startupCharacter({ kind:'preset',id },[dev],[],[])).toThrow();
  });
});

describe('private model thumbnails', () => {
  afterEach(() => vi.restoreAllMocks());
  it('extracts only an embedded local image and ignores oversized headers', async () => {
    const { embeddedPreview } = await import('../src/character-thumbnail');
    const file = new Blob([Uint8Array.from(readFileSync(new URL('../public/characters/unity-chan-sporty.vrm', import.meta.url)))]);
    expect((await embeddedPreview(file))?.type).toBe('image/png');
    const bytes = await file.slice(0,20).arrayBuffer();
    new DataView(bytes).setUint32(12,0xffffffff,true);
    expect(await embeddedPreview(new Blob([bytes]))).toBeUndefined();
  });
  it('never writes a preview for a removed or replaced model', async () => {
    const { rememberPortrait } = await import('../src/character-thumbnail');
    const entry = {id:'hub-test',hub:felix[0],sha256:'a'.repeat(64)};
    const put = vi.fn();
    const row = { result:undefined as unknown, onsuccess:()=>{} };
    vi.spyOn(settings,'characterSettings').mockImplementation(async (mode,action)=>{
      if(mode==='readwrite') {
        action({get:()=>row,put} as unknown as IDBObjectStore);
        row.onsuccess();
      }
      return undefined as never;
    });
    const capture = () => new Uint8ClampedArray(88*88*4);
    await rememberPortrait(entry,capture);
    row.result = {sha256:'b'.repeat(64)};
    await rememberPortrait(entry,capture);
    expect(put).not.toHaveBeenCalled();
    row.result = entry;
    await rememberPortrait(entry,capture);
    expect(put).toHaveBeenCalledTimes(1);
  });
});
