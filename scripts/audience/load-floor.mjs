import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Use only the packed project duration and numerical crowd data. Never execute a studio file.
export function loadFloor(name) {
  if (!/^[-\w]{1,64}$/.test(name)) throw Error('Expected a local take name.');
  const html = readFileSync(join('.local/band.noindex', name, 'Band Studio.html'), 'utf8');
  function data(id) {
    const start = '<script id="' + id + '" type="application/octet-stream">';
    const index = html.indexOf(start);
    const end = html.indexOf('</script>', index);
    if (index < 0 || end < 0) throw Error('Build this studio with --audience before checking its floor.');
    return Buffer.from(html.slice(index + start.length, end), 'base64');
  }
  const { duration } = JSON.parse(data('project'));
  const cues = JSON.parse(data('audience-cues'));
  const paths = new Int16Array(Uint8Array.from(data('audience-paths')).buffer);
  return { duration, cues, paths };
}
