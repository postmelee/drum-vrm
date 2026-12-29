// Chrome serializes this function for the isolated world. Never return page
// HTML, account information, cookies, or unselected tracks.
export function readScore(expectedUrl, studyPage, page = document, detectNavigation = false, livePage = null) {
  if (location.href !== expectedUrl) return { error: 'wrong' };
  const study = expectedUrl === studyPage;
  const path = location.pathname;
  const match = /^\/a\/wsa\/[^/]+-s(\d+)(?:t(\d+))?\/?$/.exec(path);
  if (!study && (!match || location.origin !== 'https://www.songsterr.com' || path.length > 2000)) {
    return { error: 'wrong' };
  }
  const state = page.querySelector('script#state')?.textContent;
  if (!state || state.length > 8 * 1024 * 1024) return { error: 'blocked' };
  let parsed, song;
  try {
    parsed = JSON.parse(state);
    song = parsed?.meta?.current;
  } catch { return { error: 'blocked' }; }
  if (song && (song.restricted || song.isRestricted || song.isPrivate || song.unavailable || song.isBlocked)) {
    return { error: 'blocked' };
  }
  // A search result may update the address without replacing the initial page state.
  if (detectNavigation && !study && (!song || song.songId !== Number(match[1]))) return { error: 'stale' };
  if (!song || (!study && song.songId !== Number(match[1])) || !Number.isSafeInteger(song.songId) ||
      !Number.isSafeInteger(song.revisionId) || !Array.isArray(song.tracks) || song.tracks.length > 100 ||
      typeof song.image !== 'string' || !/^(?=.{1,100}$)[\w-]+(\.[\w-]+)*$/.test(song.image)) {
    return { error: 'blocked' };
  }
  const drums = song.tracks.filter(t => t?.instrumentId === 1024 || t?.isDrums === true);
  if (!drums.length) return { error: 'empty' };
  // Instrument 1024 also labels shakers, tambourines and sample tracks.
  // Use the original name because the generated title may append " - Drums" to every part.
  const kits = drums.filter(track => {
    // Pipe-delimited credits can include a manufacturer with "Percussion"
    // in its name. The final field identifies the instrument.
    const name = typeof track.name === 'string' && track.name.trim()
      ? track.name.split('|').at(-1).trim() : track.title;
    return typeof name === 'string' && /\b(?:drums|drum[ -]?(?:kit|set))\b|드럼|ドラム/i.test(name) &&
      !/\b(?:tambourine|shaker|samples?|percussion|click|metronome|effects?)\b/i.test(name);
  });
  const part = drums.find(t => t.partId === Number(match?.[2])) ??
    (drums.length === 1 ? drums[0] : kits.length === 1 ? kits[0] : null);
  if (!part) return { error: 'choose' };
  if (!Number.isSafeInteger(part.partId) || !Number.isSafeInteger(part.instrumentId)) return { error: 'blocked' };
  const ytId = value => typeof value === 'string' && /^[\w-]{11}$/.test(value) ? value : '';
  const urlVideo = value => {
    if (typeof value !== 'string' || value.length > 2048) return '';
    const found = /\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})(?:[/?#]|$)|\/\/(?:i\.ytimg|img\.youtube)\.com\/vi(?:_webp)?\/([\w-]{11})\/|(?:youtube\.com\/watch\?(?:[^#]*&)?v=|youtu\.be\/)([\w-]{11})(?:[&#?/]|$)/.exec(value);
    return found ? (found[1] || found[2] || found[3] || '') : '';
  };
  const domVideo = root => {
    if (!root || typeof root.querySelectorAll !== 'function') return '';
    const selectors = [
      'iframe[src]', 'iframe[data-src]',
      'img[src*="ytimg.com/vi"]', 'img[src*="youtube.com/vi"]', 'img[data-src*="ytimg.com/vi"]',
      '[style*="ytimg.com/vi"]', '[style*="youtube.com/vi"]',
      'a[href*="youtube.com/watch"]', 'a[href*="youtu.be/"]',
    ];
    for (const selector of selectors) {
      const nodes = root.querySelectorAll(selector);
      for (let i = 0; i < nodes.length && i < 60; i++) {
        const el = nodes[i];
        const raw = el.getAttribute?.('src') || el.getAttribute?.('data-src') || el.getAttribute?.('href') || el.getAttribute?.('style') || '';
        const id = urlVideo(raw);
        if (id) return id;
      }
    }
    return '';
  };
  const pickStateVideo = rootState => {
    const current = rootState?.meta?.current;
    const direct = ytId(current?.videoId) || ytId(current?.popularVideo?.videoId) || ytId(current?.popularVideo) || ytId(rootState?.player?.videoId);
    if (direct) return direct;
    const groups = [rootState?.videoPoints, rootState?.videos, rootState?.meta?.videoPoints, rootState?.meta?.videos, current?.videoPoints, current?.videos, rootState?.player?.videos];
    let best = '', bestRank = -1;
    for (const group of groups) {
      const list = Array.isArray(group) ? group : Array.isArray(group?.list) ? group.list : Array.isArray(group?.items) ? group.items : Array.isArray(group?.videos) ? group.videos : null;
      if (!list) continue;
      for (let i = 0; i < list.length && i < 50; i++) {
        const entry = list[i];
        const id = ytId(typeof entry === 'string' ? entry : entry?.videoId);
        if (!id || entry?.status === 'failed') continue;
        const feature = entry?.feature;
        const rank = feature == null || feature === 'original' ? 4
          : feature === 'alternative' && Array.isArray(entry?.countries) && entry.countries.includes('All') ? 3
          : feature === 'alternative' ? 2
          : typeof feature === 'string' && /backing|solo|playthrough|lesson/i.test(feature) ? 0 : 1;
        if (rank > bestRank) { best = id; bestRank = rank; }
      }
    }
    return best;
  };
  const liveStoreVideo = () => {
    try {
      const live = typeof globalThis !== 'undefined' ? globalThis.__store__?.getState?.() : null;
      return live?.meta?.current?.songId === song.songId ? pickStateVideo(live) : '';
    } catch { return ''; }
  };
  const resourceVideo = () => {
    if (study || livePage || !page || page.nodeType !== 9 || typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') return '';
    const entries = performance.getEntriesByType('resource');
    for (let i = entries.length - 1; i >= 0 && i >= entries.length - 250; i--) {
      const id = urlVideo(entries[i]?.name);
      if (id) return id;
    }
    return '';
  };
  const video = domVideo(livePage || page) || pickStateVideo(parsed) || liveStoreVideo() || resourceVideo();
  const label = value => typeof value === 'string' ? value.slice(0, 240) : '';
  const meta = {
    songId: song.songId, revisionId: song.revisionId, image: song.image,
    title: label(song.title), artist: label(song.artist),
    tracks: [{ partId: part.partId, instrumentId: part.instrumentId, isDrums: true, title: label(part.title || part.name) }],
  };
  if (video) meta.video = video;
  return {
    study,
    url: study ? null : location.origin + path
      .replace(/(s\d+)(?:t\d+)?\/?$/, '$1t' + part.partId),
    meta,
  };
}
