import { describe, expect, it } from 'vitest';
import { HUB_MODELS, hubCredit, hubFileMatches, matchesListing, prepareHubFile } from '../src/character-library';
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
  it('keeps all 17 conversions and the recommended listing separate from the bundled files', () => {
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
      expect(CHARACTER_PRESETS.some(p => p.source === m.source)).toBe(false);
      expect(hubCredit(m)).toContain(m.creator);
    }
    expect(hubCredit(unity)).toContain('© Unity Technologies Japan/UCL');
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
