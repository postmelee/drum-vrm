import { japanese } from '../src/ja';
import { afterEach, describe, expect, it } from 'vitest';
import { bindAttribute, bindStaticTranslations, bindText, boundText, getLocale, joinMessages, localizedUrl, msg, onLocaleChange, raw, resolveLandingLocale, resolveLocale, setLocale, translate } from '../src/i18n';
import { mountStudioChrome, studioTemplate } from '../src/studio-template';
import { DEMO_CATALOG } from '../src/demo-catalog';

const change = (locale: 'en' | 'ko' | 'ja') => setLocale(locale, { persist: false, updateUrl: false });
afterEach(() => change('en'));

// The binding contract uses Node text and Element attributes only. Browser
// verification additionally covers actual controls, canvas and loaded assets.
function textNode(text = ''): Node { return { nodeType: 3, textContent: text, childNodes: [] } as unknown as Node; }
function element(children: Node[] = [], values: Record<string, string> = {}): Element {
  const attributes = new Map(Object.entries(values));
  return { nodeType: 1, childNodes: children, hasAttribute: (name: string) => attributes.has(name), getAttribute: (name: string) => attributes.get(name) ?? null, setAttribute: (name: string, value: string) => attributes.set(name, value) } as unknown as Element;
}

describe('UI locale selection and messages', () => {
  it('uses the browser language on landing unless the link specifies a supported language', () => {
    const url = 'https://example.test/drum-vrm/?ref=test';
    expect(resolveLandingLocale(url, 'ko-KR')).toBe('ko');
    expect(resolveLandingLocale(url, 'ko')).toBe('ko');
    expect(resolveLandingLocale(url, 'en-US')).toBe('en');
    expect(resolveLandingLocale(url, 'ja-JP')).toBe('ja');
    expect(resolveLandingLocale(url + '&lang=ja', 'ko')).toBe('ja');
    expect(resolveLocale(url, 'ja')).toBe('ja');
    expect(resolveLocale(url + '&lang=ko', 'ja')).toBe('ko');
    expect(resolveLandingLocale(url + '&lang=en', 'ko-KR')).toBe('en');
    expect(resolveLandingLocale(url + '&lang=ko', 'en-US')).toBe('ko');
  });

  it('defaults to English, remembers a valid choice, and lets explicit URLs override it', () => {
    expect(resolveLocale('https://example.test/drum-vrm/')).toBe('en');
    expect(resolveLocale('https://example.test/drum-vrm/', 'ko')).toBe('ko');
    expect(resolveLocale('https://example.test/drum-vrm/?lang=en', 'ko')).toBe('en');
    expect(resolveLocale('https://example.test/drum-vrm/?lang=ko', 'en')).toBe('ko');
    expect(resolveLocale('https://example.test/drum-vrm/?lang=fr', 'unknown')).toBe('en');
    const url = new URL(localizedUrl('https://example.test/drum-vrm/?view=player#notes', 'ko'));
    expect(url.searchParams.get('lang')).toBe('ko');
    expect(url.searchParams.get('view')).toBe('player');
    expect(url.hash).toBe('#notes');
  });

  it('localizes nested messages in Japanese while keeping file names intact', () => {
    const title = msg('Language', '언어');
    const pair = joinMessages([title, raw('Language')]);
    change('ja');
    expect(translate(pair)).toBe('言語 · Language');
    change('en');
    expect(translate(pair)).toBe('Language · Language');
  });

  it('keeps the original arguments in Japanese messages', () => {
    const placeholders = (s: string) => s.match(/\{\d+\}/g)?.sort() ?? [];
    for (const [key, text] of japanese) {
      expect(placeholders(text), key).toEqual(placeholders(key));
    }
  });

  it('keeps canonical state in English and translates nested messages but not raw user text', () => {
    const ready = msg('Ready for playback', '재생 준비 완료');
    const result = msg('{0}: {1}', '{0}: {1}', ready, raw('Ready for playback'));
    change('ko');
    expect(getLocale()).toBe('ko');
    expect(result).toBe('Ready for playback: Ready for playback');
    expect(translate(result)).toBe('재생 준비 완료: Ready for playback');
    expect(translate('사용자가 만든 파일.mid')).toBe('사용자가 만든 파일.mid');
    expect(translate(joinMessages([ready, raw('Ready for playback')], ' / '))).toBe('재생 준비 완료 / Ready for playback');
  });

  it('does not build same-key translation wrappers when one-message lists rerender', () => {
    const target = textNode();
    for (let index = 0; index < 30; index++) {
      const source = msg('One diagnostic', '진단 한 개');
      bindText(target, joinMessages([source], ' '));
      bindText(target, msg('{0}{1}', '{0}{1}', '', source));
    }
    change('ko');
    expect(target.textContent).toBe('진단 한 개');
  });

  it('retains bound translations after dynamic-message cache eviction and supports literal replacement', () => {
    const nested = msg('Sample {0}', '표본 {0}', 17);
    const target = textNode();
    bindText(target, msg('Result: {0}', '결과: {0}', nested));
    for (let index = 0; index < 4200; index++) msg('Tick {0}', '틱 {0}', index);
    change('ko');
    expect(target.textContent).toBe('결과: 표본 17');
    expect(boundText(target)).toBe('Result: Sample 17');
    bindText(target, raw('Result: Sample 17'));
    change('en'); change('ko');
    expect(target.textContent).toBe('Result: Sample 17');
  });

  it('updates explicitly bound text and attributes without replacing control nodes or their values', () => {
    const name = textNode(msg('Choose test file', '테스트 파일 선택'));
    const input = Object.assign(element(), { value: 'kept input', checked: true });
    const userLabel = textNode('캐릭터 파일.vrm');
    const root = element([name, input, userLabel], { 'aria-label': msg('Test controls', '테스트 제어') });
    bindStaticTranslations(root);
    bindAttribute(input, 'title', msg('A control', '입력 항목'));
    let notifications = 0;
    const stop = onLocaleChange(() => { notifications++; expect(name.textContent).toBe('테스트 파일 선택'); });
    change('ko'); stop();
    expect(name.textContent).toBe('테스트 파일 선택');
    expect(root.getAttribute('aria-label')).toBe('테스트 제어');
    expect(input.getAttribute('title')).toBe('입력 항목');
    expect(root.childNodes[1]).toBe(input);
    expect(input.value).toBe('kept input');
    expect(input.checked).toBe(true);
    expect(userLabel.textContent).toBe('캐릭터 파일.vrm');
    expect(notifications).toBe(1);
  });

  it('ships English markup and public demo labels with a three-language selector', () => {
    expect(studioTemplate).toContain('Files / Audio');
    expect(studioTemplate).toContain('id="language"');
    expect(studioTemplate).toContain('>日本語</option>');
    expect(studioTemplate).toContain('>한국어</option>');
    expect(studioTemplate).not.toContain('MIDI 불러오기');
    expect(DEMO_CATALOG.map(demo => demo.label)).toEqual(['Posture study · 12 s', 'Studio Groove · 30 s', 'Interpretation check · 8 s', 'Transparent Girl 1 · 3 min 13 s']);
    change('ja');
    expect(translate('Files / Audio')).toBe('ファイル/音声');
    expect(translate('Playback controls')).toBe('再生コントロール');
    expect(translate(DEMO_CATALOG[1].label)).toBe('Studio Groove · 30秒');
    change('ko');
    expect(translate(DEMO_CATALOG[3].label)).toBe('투명소녀1 · 3분 13초');
    expect(DEMO_CATALOG[3].filename.normalize('NFC')).toBe('투명소녀1.mid');
  });

  it('labels the compact transport and keeps one reachable target for each disclosure', () => {
    const ids = [...studioTemplate.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [, id] of studioTemplate.matchAll(/aria-controls="([^"]+)"/g)) expect(ids).toContain(id);
    expect(studioTemplate).toMatch(/id="roll-toggle"[^>]*aria-expanded="false"[^>]*aria-controls="roll-detail"/);
    expect(studioTemplate).toContain('id="roll-detail" hidden');
    expect(studioTemplate).toMatch(/id="loop"[^>]*aria-label="Repeat"[^>]*aria-pressed="false"/);
    change('ko');
    expect(translate('Piano roll')).toBe('피아노 롤');
    expect(translate('Repeat')).toBe('반복');
    expect(translate('Set start at playhead')).toBe('현재 위치를 시작점으로');
    expect(translate('Set end at playhead')).toBe('현재 위치를 끝점으로');
  });

  it('toggles the same piano roll and synchronizes its accessible state', () => {
    const toggle = element([], { 'aria-expanded': 'false' }) as HTMLButtonElement;
    const roll = { hidden: true };
    const transport = {
      children:['#reset','#play','#loop','.time-display','.volume'],
      append(...ids:string[]) { this.children = ids; },
      querySelector: (selector:string) => selector,
    };
    const dock = {querySelector: () => transport};
    let parent = '', resize = () => {};
    const media = {matches:false,addEventListener: (_:string,fn:()=>void) => {resize = fn;}};
    const targets = new Map<string,unknown>([
      ['#roll-toggle',toggle],['#roll-detail',roll],['.playback-dock',dock],
      ['.utilities',{ before(node:unknown) { expect(node).toBe(dock); parent = 'header'; } }],
      ['.editor',{ prepend(node:unknown) { expect(node).toBe(dock); parent = 'editor'; } }],
    ]);
    const root = {querySelectorAll: () => [], querySelector: (selector:string) => targets.get(selector)};
    mountStudioChrome(root as unknown as HTMLElement,media as unknown as MediaQueryList);
    media.matches = true; resize();
    expect(parent).toBe('editor');
    expect(transport.children).toEqual(['.volume','.time-display','#reset','#loop','#play']);
    media.matches = false; resize();
    expect(parent).toBe('header');
    expect(transport.children).toEqual(['#reset','#play','#loop','.time-display','.volume']);
    for (const expanded of [true, false, true]) {
      toggle.onclick!(new Event('click') as PointerEvent);
      expect(roll.hidden).toBe(!expanded);
      expect(toggle.getAttribute('aria-expanded')).toBe(String(expanded));
    }
  });
});
