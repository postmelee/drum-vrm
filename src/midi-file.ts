import { MAX_FILE_BYTES } from './types';

export function guideMidi(file:File) {
  return file.size > 0 && file.size <= MAX_FILE_BYTES && /\.midi?$/i.test(file.name);
}

export function singleMidi(files: FileList | null | undefined) {
  return files?.length === 1 && guideMidi(files[0]) ? files[0] : undefined;
}
