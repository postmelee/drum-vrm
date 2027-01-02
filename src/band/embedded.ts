// Web assets are fetched once before entering the same editors as offline HTML.
const downloads = new Map<string, Uint8Array<ArrayBuffer>>();
export function supply(id: string, value: Uint8Array<ArrayBuffer> | string) {
  downloads.set(id, typeof value === 'string' ? new TextEncoder().encode(value) : value);
}

export function bytes(id: string, retain = false) {
  const data = downloads.get(id);
  if (data) {
    if (!retain) downloads.delete(id);
    return data;
  }
  const src = document.getElementById(id)!;
  const decoded = atob(src.textContent!);
  if (!retain) src.remove();
  const out = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) out[i] = decoded.charCodeAt(i);
  return out;
}
export function stored(id: string) {
  return new TextDecoder().decode(bytes(id));
}

export function stringDocuments(): string[] {
  return Array.from(document.querySelectorAll<HTMLScriptElement>('script[id^="string-document-"]'),
    item => stored(item.id));
}
