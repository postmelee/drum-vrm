import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import sampleA from '../public/characters/avatar-sample-a-provenance.json';
import godette from '../public/characters/godette-provenance.json';
import jungle from '../public/characters/jungle-pocket-provenance.json';
import sporty from '../public/characters/unity-chan-sporty-provenance.json';
import seed from '../public/characters/seed-san-provenance.json';
import { verifyCharacterRights } from '../scripts/character-rights';
import { CHARACTER_PRESETS, LANDING_CHARACTER, characterAssetUrl, loadCharacterPreset } from '../src/character-presets';
import { inspectVRM } from '../src/vrm-import';

const readModel = (file: string) => Uint8Array.from(readFileSync(new URL(`../public/characters/${file}`, import.meta.url)));

describe('public character presets', () => {
  it('provides unique, pinned models with distribution links', () => {
    const directory = new URL('../public/characters/', import.meta.url);
    expect(CHARACTER_PRESETS.map(preset => preset.file).sort()).toEqual(readdirSync(directory).filter(name => name.endsWith('.vrm')).sort());
    expect(CHARACTER_PRESETS.map(preset => preset.id)).toEqual([
      'avatar-sample-b', 'seed-san', 'twist', 'godette', 'avatar-sample-a', 'avatar-sample-c', 'avatar-beta-3', 'avatar-beta-4', 'unity-chan-sporty', 'jungle-pocket',
    ]);
    expect(CHARACTER_PRESETS.filter(preset => preset.creditRequired).map(preset => preset.id)).toEqual(['seed-san', 'godette', 'unity-chan-sporty']);
    expect(new Set(CHARACTER_PRESETS.map(preset => preset.id)).size).toBe(CHARACTER_PRESETS.length);
    expect(new Set(CHARACTER_PRESETS.map(preset => preset.sha256)).size).toBe(CHARACTER_PRESETS.length);
    for (const preset of CHARACTER_PRESETS) {
      expect(preset.label.trim()).not.toBe('');
      expect(preset.creator.trim()).not.toBe('');
      expect(preset.credit.trim()).not.toBe('');
      expect(preset.source).toMatch(/^https:\/\//);
      expect(preset.licenseUrl).toMatch(/^https:\/\//);
      expect(preset.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(preset.file).toMatch(/^[\w.-]+\.vrm$/);
    }
  });

  it.each(CHARACTER_PRESETS)('checks and imports the actual $title bytes under the Pages base', async preset => {
    const bytes = readModel(preset.file), fetcher = vi.fn<typeof fetch>(async () => new Response(bytes));
    const file = await loadCharacterPreset(preset.id, undefined, '/drum-vrm/', fetcher);
    expect(fetcher.mock.calls[0][0]).toBe(`/drum-vrm/characters/${preset.file}`);
    expect(file.name).toBe(preset.file);
    expect(file.size).toBe(preset.bytes);
    const actual = await file.arrayBuffer();
    expect(createHash('sha256').update(new Uint8Array(actual)).digest('hex')).toBe(preset.sha256);
    const info = inspectVRM(actual);
    expect(info.version).toBe(['avatar-sample-b', 'seed-san', 'twist'].includes(preset.id) ? '1.0' : '0.0');
    expect(info.required).toBe(15);
    expect(info.missing).toEqual([]);
  });

  it('pins the landing preset to the approved noncommercial Hub model', () => {
    const vrm = { VRM: { specVersion: '0.0', meta: jungle.embeddedMetadata } };
    expect(CHARACTER_PRESETS).toContain(LANDING_CHARACTER);
    expect(LANDING_CHARACTER.sha256).toBe(jungle.sha256);
    verifyCharacterRights(jungle, vrm);
    for (const change of [{ sourceModelId: '0' }, { creator: '' }, { sha256: '0'.repeat(64) }, { licenseFile: 'VRoid-Sample-Conditions.txt' }]) {
      expect(() => verifyCharacterRights({ ...jungle, ...change }, vrm)).toThrow();
    }
    const url = jungle.additionalTermsUrl.replace('personal_commercial_use=disallow', 'personal_commercial_use=profit');
    const meta = { ...vrm.VRM.meta, otherPermissionUrl: url, otherLicenseUrl: url };
    expect(() => verifyCharacterRights({ ...jungle, embeddedMetadata: meta, licenseUrl: url, additionalTermsUrl: url },
      { VRM: { ...vrm.VRM, meta } })).toThrow();
  });

  it('requires the exact Hub source, author notice, attribution conditions and UCL package for Sporty', () => {
    const vrm = { VRM: { specVersion: '0.0', meta: sporty.embeddedMetadata } };
    verifyCharacterRights(sporty, vrm);
    const packet = sporty.files.find(f => f.file === sporty.licenseFile)!;
    expect(createHash('sha256').update(readModel(packet.file)).digest('hex')).toBe(packet.sha256);
    for (const change of [{ sourceModelId: '0' }, { source: 'https://example.com/' }, { credit: '' },
      { creditRequired: false }, { files: [] }, { files: [{ ...packet, sha256: '0'.repeat(64) }] }]) {
      expect(() => verifyCharacterRights({ ...sporty, ...change }, vrm)).toThrow();
    }
    const url = sporty.additionalTermsUrl.replace('credit=necessary', 'credit=unnecessary');
    const meta = { ...vrm.VRM.meta, otherPermissionUrl: url, otherLicenseUrl: url };
    expect(() => verifyCharacterRights({ ...sporty, embeddedMetadata: meta, additionalTermsUrl: url },
      { VRM: { ...vrm.VRM, meta } })).toThrow();
  });

  it('confines legacy distribution to reviewed source and output files with their full permissions', () => {
    const VRM = { specVersion: '0.0', meta: sampleA.embeddedMetadata };
    verifyCharacterRights(sampleA, { VRM });
    for (const changes of [
      { id: 'unreviewed' }, { sha256: '0'.repeat(64) }, { unmodifiedBinary: true },
      { sourceEvidence: { ...sampleA.sourceEvidence, sourceSha256: '0'.repeat(64) } },
      { derivation: undefined }, { additionalTermsUrl: undefined }, { licenseFile: 'CC0-1.0.txt' },
    ]) expect(() => verifyCharacterRights({ ...sampleA, ...changes }, { VRM })).toThrow();
    for (const field of ['modification', 'redistribution']) {
      const url = sampleA.additionalTermsUrl.replace(`${field}=allow`, `${field}=disallow`);
      const meta = { ...VRM.meta, otherLicenseUrl: url, otherPermissionUrl: url };
      expect(() => verifyCharacterRights({ ...sampleA, embeddedMetadata: meta, additionalTermsUrl: url }, { VRM: { ...VRM, meta } })).toThrow();
    }
    expect(godette.credit).toMatch(/SirRichard94.*Lyuma.*CC BY 3\.0/);
    const godetteVrm = { VRM: { ...VRM, meta: godette.embeddedMetadata } };
    verifyCharacterRights(godette, godetteVrm);
    expect(() => verifyCharacterRights({ ...godette, creditRequired: false }, godetteVrm)).toThrow();
  });

  it('still requires explicit VRM 1.0 redistribution, attribution and a single VRM extension', () => {
    const VRMC_vrm = { specVersion: '1.0', meta: seed.embeddedMetadata };
    verifyCharacterRights(seed, { VRMC_vrm });
    expect(() => verifyCharacterRights({ ...seed, creditRequired: false }, { VRMC_vrm })).toThrow();
    const meta = { ...seed.embeddedMetadata, allowRedistribution: false };
    expect(() => verifyCharacterRights({ ...seed, embeddedMetadata: meta }, { VRMC_vrm: { ...VRMC_vrm, meta } })).toThrow();
    expect(() => verifyCharacterRights(seed, { VRMC_vrm, VRM: { specVersion: '0.0', meta: {} } })).toThrow();
  });

  it('resolves both root and repository deployments without a duplicated slash', () => {
    expect(characterAssetUrl('test.vrm', '/')).toBe('/characters/test.vrm');
    expect(characterAssetUrl('test.vrm', '/drum-vrm')).toBe('/drum-vrm/characters/test.vrm');
  });

  it('rejects HTTP errors before reading their body and rejects unknown IDs', async () => {
    const body = vi.fn(), fetcher = vi.fn<typeof fetch>(async () => ({ ok: false, status: 404, arrayBuffer: body } as unknown as Response));
    await expect(loadCharacterPreset(CHARACTER_PRESETS[0].id, undefined, '/', fetcher)).rejects.toThrow();
    expect(body).not.toHaveBeenCalled();
    fetcher.mockClear();
    await expect(loadCharacterPreset('missing', undefined, '/', fetcher)).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('rejects truncated or modified assets rather than importing them', async () => {
    const preset = CHARACTER_PRESETS[0], bytes = readModel(preset.file);
    await expect(loadCharacterPreset(preset.id, undefined, '/', async () => new Response('<html>not a model</html>'))).rejects.toThrow();
    bytes[bytes.length - 1] ^= 1;
    await expect(loadCharacterPreset(preset.id, undefined, '/', async () => new Response(bytes))).rejects.toThrow();
  });

  it('honors cancellation before a request and after the download resolves', async () => {
    const preset = CHARACTER_PRESETS[0], controller = new AbortController();
    controller.abort();
    const unused = vi.fn<typeof fetch>();
    await expect(loadCharacterPreset(preset.id, controller.signal, '/', unused)).rejects.toMatchObject({ name: 'AbortError' });
    expect(unused).not.toHaveBeenCalled();
    const duringBody = new AbortController();
    const fetcher = vi.fn<typeof fetch>(async (_url, options) => {
      expect(options?.signal).toBe(duringBody.signal);
      return { ok: true, arrayBuffer: async () => { duringBody.abort(); return new ArrayBuffer(0); } } as Response;
    });
    await expect(loadCharacterPreset(preset.id, duringBody.signal, '/', fetcher)).rejects.toMatchObject({ name: 'AbortError' });
  });
});
