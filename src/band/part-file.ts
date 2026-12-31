import { checkPartSize } from '../drum-part';
import { getLocale, msg } from '../i18n';
import type { DrumTransfer } from './part-conversion';
import type { ImportRequest, ImportResponse } from './part-conversion.worker';
import ImportWorker from './part-conversion.worker?worker&inline';

export interface ImportOptions {
  signal?: AbortSignal;
  progress?: (step: 'check' | 'restore' | 'install') => void;
}

export async function readPartFile(
  data: Omit<ImportRequest, 'locale'>, { signal, progress }: ImportOptions,
): Promise<DrumTransfer> {
  signal?.throwIfAborted();
  checkPartSize(data.file.size);
  const worker = new ImportWorker();
  let cancel: () => void = () => {};
  try {
    return await new Promise<DrumTransfer>((resolve, reject) => {
      cancel = () => reject(signal?.reason);
      signal?.addEventListener('abort', cancel, { once: true });
      worker.onmessage = ({ data }: MessageEvent<ImportResponse>) => {
        if ('error' in data) reject(Error(data.error));
        else if ('restoring' in data) progress?.('restore');
        else resolve(data.part);
      };
      worker.onmessageerror = worker.onerror = () => reject(Error(msg(
        'Could not start the drum import. Reopen Band Studio and try again.',
        '드럼 파트를 열 수 없습니다. Band Studio를 다시 열고 시도하세요.',
      )));
      worker.postMessage({ ...data, locale: getLocale() } satisfies ImportRequest);
    });
  } finally {
    signal?.removeEventListener('abort', cancel);
    worker.terminate();
  }
}
