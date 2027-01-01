// Player slots follow the TAB, even when the stage order changes.
// Number 4 is reserved for a separate singer on any size stage.
const defaults = ['avatar-sample-b', 'avatar-sample-a', 'twist', 'avatar-sample-c'];

export function playerFiles(count: number, solo: boolean, models?: string, files: string[] = []) {
  const catalog = models?.split(',') ?? defaults;
  const slots = Array.from({ length: count }, (_, i) => i + 1);
  if (solo) slots.push(4);
  const overrides = new Map<number, string>();
  for (const arg of files) {
    const match = /^([1-4])=(.+\.vrm)$/i.exec(arg);
    if (!match) throw Error('Use --player-vrm 1=path/to/model.vrm.');
    const slot = Number(match[1]);
    if (!slots.includes(slot)) throw Error('No performer in slot ' + slot + '.');
    if (overrides.has(slot)) throw Error('Duplicate --player-vrm for slot ' + slot + '.');
    overrides.set(slot, match[2]);
  }
  return slots.map(slot => {
    const file = overrides.get(slot);
    if (file) return file;
    const id = catalog[slot - 1];
    if (!id || !/^[\w-]+$/.test(id))
      throw Error('Choose a bundled --models ID or --player-vrm for slot ' + slot + '.');
    return 'public/characters/' + id + '.vrm';
  });
}

// Only the original bytes can be shared. Every call to actor() still
// creates a new skeleton, skin, expression manager and set of springs.
export function playerBytes(
  hashes: string[],
  read: (id: string) => Uint8Array<ArrayBuffer>,
  first = 0,
  end = hashes.length,
) {
  const copies = new Map<string, Uint8Array<ArrayBuffer>>();
  return (index: number) => {
    if (!Number.isInteger(index) || index < first || index >= end) throw Error('Invalid performer slot.');
    const key = hashes[index];
    const bytes = copies.get(key) ?? read('actor' + hashes.indexOf(key, first));
    if (hashes.indexOf(key, first) !== hashes.lastIndexOf(key, end - 1)) copies.set(key, bytes);
    return bytes;
  };
}
