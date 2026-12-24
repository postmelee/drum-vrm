// Only recognized public identifiers cross the preview boundary. Discard share
// tokens, fragments, playlists and tracking parameters.
function link(input: string) {
  try {
    const url = new URL(input.trim());
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port) return url;
  } catch { /* Incomplete paste. */ }
}

export function videoId(input: string) {
  const url = link(input);
  if (!url) return;
  let id: string | null | undefined;
  if (url.hostname === 'youtu.be') id = url.pathname.slice(1);
  else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(url.hostname)) {
    id = url.pathname === '/watch' ? url.searchParams.get('v')
      : /^\/(?:shorts|embed|live)\/([^/]+)$/.exec(url.pathname)?.[1];
  }
  return id && /^[\w-]{11}$/.test(id) ? id : undefined;
}

export function scoreUrl(input: string) {
  const url = link(input);
  if (!url || !['songsterr.com', 'www.songsterr.com'].includes(url.hostname)) return;
  if (/^\/a\/wsa\/[^/]+-s\d+(?:t\d+)?\/?$/.test(url.pathname)) {
    return 'https://www.songsterr.com' + url.pathname;
  }
}

export function searchUrl(title: string) {
  const url = new URL('https://www.songsterr.com/');
  if (title.trim()) url.searchParams.set('pattern', title.trim());
  return url.href;
}

export async function videoTitle(id: string, signal: AbortSignal) {
  const url = new URL('https://www.youtube.com/oembed');
  url.searchParams.set('url', 'https://www.youtube.com/watch?v=' + id);
  url.searchParams.set('format', 'json');
  const response = await fetch(url, { signal, credentials: 'omit', redirect: 'error' });
  if (!response.ok) return '';
  const data: unknown = await response.json();
  if (!data || typeof data !== 'object' || !('title' in data) || typeof data.title !== 'string') return '';
  const artist = 'author_name' in data && typeof data.author_name === 'string' && / - Topic$/i.test(data.author_name)
    ? data.author_name.replace(/ - Topic$/i,'').trim() : '';
  return (artist && !data.title.toLowerCase().includes(artist.toLowerCase())
    ? artist + ' – ' + data.title : data.title).slice(0,180);
}
