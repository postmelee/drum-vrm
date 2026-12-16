import { imageDimensions } from './model-image';
import { characterSettings } from './character-default';
import type { HubPreset } from './character-library';

// Read just the header and embedded preview of a saved VRM. Ignore external
// resources and unsupported image types. Never load a rig to populate the list.
export async function embeddedPreview(file: Blob): Promise<Blob | undefined> {
  const header = new DataView(await file.slice(0,20).arrayBuffer());
  if (header.getUint32(0,true)!==0x46546c67 || header.getUint32(16,true)!==0x4e4f534a) return;
  const end = 20 + header.getUint32(12,true);
  if (end > 4 * 1024 * 1024 || end + 8 > file.size) return;
  const doc = JSON.parse(await file.slice(20,end).text());
  const ext = doc.extensions;
  const index = ext?.VRMC_vrm?.meta?.thumbnailImage ??
    doc.textures?.[ext?.VRM?.meta?.texture]?.source;
  if (!Number.isInteger(index) || index < 0) return;
  const image = doc.images?.[index];
  const view = doc.bufferViews?.[image?.bufferView];
  if (!view || view.buffer !== 0 || image.uri) return;
  const {byteOffset:offset=0, byteLength:size} = view;
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(size) || size < 1 ||
    size > 2 * 1024 * 1024 || end + 8 + offset + size > file.size) return;
  const start = end + 8 + offset;
  const bytes = new Uint8Array(await file.slice(start,start+size).arrayBuffer());
  const [w,h] = imageDimensions(bytes);
  if (!w || !h || w > 2048 || h > 2048) return;
  return new Blob([bytes], {type:bytes[0]===0xff?'image/jpeg':'image/png'});
}

// Generate a small fallback only after an explicit link and successful rig load.
// A transaction checks ownership again in case another tab removed the copy.
export async function rememberPortrait(entry: HubPreset, capture: () => Uint8ClampedArray) {
  try {
    const cached = await characterSettings('readonly', store => store.get('portrait:' + entry.id));
    if (cached?.sha256 === entry.sha256) return;
    const pixels = capture();
    await characterSettings('readwrite', store => {
      const row = store.get('hub:' + entry.id);
      row.onsuccess = () => {
        if (row.result?.sha256 === entry.sha256) store.put({sha256:entry.sha256,pixels},'portrait:' + entry.id);
      };
      return row;
    });
  } catch { /* A preview failure must not interrupt an applied character. */ }
}

export async function drawPreview(entry: HubPreset, host: HTMLElement) {
  try {
    const cached = await characterSettings('readonly', store => store.get('portrait:' + entry.id));
    if (!host.isConnected) return;
    if (cached?.sha256 === entry.sha256 && cached.pixels instanceof Uint8ClampedArray && cached.pixels.length === 88*88*4) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 88;
      canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(cached.pixels),88,88),0,0);
      host.replaceChildren(canvas);
      return;
    }
    const file = await characterSettings('readonly', store => store.get('vrm:' + entry.id));
    if (!(file instanceof Blob) || file.size !== entry.hub.bytes || !host.isConnected) return;
    const blob = await embeddedPreview(file);
    if (!blob || !host.isConnected) return;
    const bitmap = await createImageBitmap(blob);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 88;
      const size = Math.min(bitmap.width,bitmap.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(bitmap,(bitmap.width-size)/2,(bitmap.height-size)/2,size,size,0,0,88,88);
      host.replaceChildren(canvas);
    } finally { bitmap.close(); }
  } catch { /* Keep the initial if this optional preview is unavailable. */ }
}
