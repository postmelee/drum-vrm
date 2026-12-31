import { checkPartSize } from '../drum-part';
import { engineMessage } from '../engine-messages';
import { setLocale, translate, type Locale } from '../i18n';
import * as engine from '../wasm/drum_engine';
import type { PartSource } from './drum-import';
import { convertDrumPart, type AcceptedMotion, type DrumTransfer } from './part-conversion';

export interface ImportRequest {
  file: File;
  source: PartSource;
  locale: Locale;
  wasm: Uint8Array<ArrayBuffer>;
  midi?: Uint8Array<ArrayBuffer>;
  accepted?: AcceptedMotion;
}
export type ImportResponse = { restoring: true } | { part: DrumTransfer } | { error: string };

// This one-shot worker has no URLs, asset loader or reference to the stage.
self.onmessage = async ({ data }: MessageEvent<ImportRequest>) => {
  const { file, source, midi, wasm, locale } = data;
  setLocale(locale, { persist: false, updateUrl: false });
  try {
    checkPartSize(file.size);
    engine.initSync({ module: wasm });
    const part = await convertDrumPart(await file.text(), source, midi, engine,
      () => self.postMessage({ restoring: true } satisfies ImportResponse), data.accepted);
    self.postMessage({ part } satisfies ImportResponse);
  } catch (e) {
    const detail = engineMessage(e instanceof Error ? e.message : String(e));
    self.postMessage({ error: translate(detail) } satisfies ImportResponse);
  }
};
