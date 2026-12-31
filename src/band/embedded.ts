export function bytes(id: string) {
  const src = document.getElementById(id)!;
  const decoded = atob(src.textContent!);
  src.remove();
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
