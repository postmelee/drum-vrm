// Reproduce only the reviewed derivatives. Inputs and outputs stay outside
// public/ until separately checked. No downloads or project dependencies.
// node scripts/prepare-character-samples.mjs <source-directory> <empty-output-directory>
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { reviewedLegacy } from './character-rights.ts';

const [, , source, output] = process.argv;
assert(source && output, 'Provide a source directory and an empty output directory.');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const padding = (bytes, value) => Buffer.alloc((4 - bytes.length % 4) % 4, value);

// Both reviewed exports pack their PNGs consecutively after all geometry.
function resizeTextures(model, binary) {
  const views = model.images.map(image => model.bufferViews[image.bufferView]);
  const parts = [binary.subarray(0, views[0].byteOffset)];
  let cursor = parts[0].length, offset = cursor, resized = 0;
  for (const view of views) {
    assert.equal(view.byteOffset, cursor);
    cursor += view.byteLength;
    let png = binary.subarray(view.byteOffset, cursor);
    assert.equal(png.toString('ascii', 1, 4), 'PNG');
    if (png.readUInt32BE(16) === 4096) {
      assert.equal(png.readUInt32BE(20), 4096);
      png = execFileSync('ffmpeg', [
        '-v', 'error', '-cpuflags', '0', '-threads', '1', '-i', 'pipe:0',
        '-vf', 'scale=2048:2048:flags=area+accurate_rnd+bitexact', '-frames:v', '1',
        '-threads', '1', '-c:v', 'png', '-compression_level', '9', '-pred', 'mixed',
        '-flags:v', '+bitexact', '-f', 'image2pipe', 'pipe:1',
      ], { input: png, maxBuffer: 32 * 1024 * 1024 });
      resized++;
    }
    view.byteOffset = offset;
    view.byteLength = png.length;
    parts.push(png);
    offset += png.length;
  }
  assert.equal(cursor, binary.length);
  assert.equal(resized, 4);
  model.buffers[0].byteLength = offset;
  return Buffer.concat(parts);
}

for (const [id, review] of reviewedLegacy) {
  if (review.process === 'unchanged') continue;
  const filename = `${id}.vrm`;
  const input = readFileSync(join(source, filename));
  assert.equal(hash(input), review.sourceSha256, filename);
  const end = 20 + input.readUInt32LE(12);
  let json = input.toString('utf8', 20, end).trimEnd();
  const model = JSON.parse(json);
  let binary = input.subarray(end + 8, end + 8 + model.buffers[0].byteLength);
  if (review.process === 'textures-2048') {
    binary = resizeTextures(model, binary);
    json = JSON.stringify(model);
  } else {
    assert.equal(review.process, 'declare-vrm-0.0');
    assert.equal(model.extensions.VRM.specVersion, undefined);
    json = json.replace('"VRM":{', '"VRM":{"specVersion":"0.0",');
    model.extensions.VRM.specVersion = '0.0';
    assert.deepEqual(JSON.parse(json), model);
  }
  const text = Buffer.from(json), header = input.subarray(0, 20), binHeader = input.subarray(end, end + 8);
  const jsonPad = padding(text, 32), binPad = padding(binary, 0);
  header.writeUInt32LE(text.length + jsonPad.length, 12);
  binHeader.writeUInt32LE(binary.length + binPad.length, 0);
  const result = Buffer.concat([header, text, jsonPad, binHeader, binary, binPad]);
  result.writeUInt32LE(result.length, 8);
  assert.equal(hash(result), review.sha256, filename);
  console.log(filename, result.length, review.sha256);
  writeFileSync(join(output, filename), result, { flag: 'wx' });
}
