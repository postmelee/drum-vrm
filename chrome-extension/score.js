// Chrome serializes this function for the isolated world. Never return page
// HTML, account information, cookies, or unselected tracks.
export function readScore(expectedUrl, studyPage, page = document, detectNavigation = false) {
  if (location.href !== expectedUrl) return { error: 'wrong' };
  const study = expectedUrl === studyPage;
  const path = location.pathname;
  const match = /^\/a\/wsa\/[^/]+-s(\d+)(?:t(\d+))?\/?$/.exec(path);
  if (!study && (!match || location.origin !== 'https://www.songsterr.com' || path.length > 2000)) {
    return { error: 'wrong' };
  }
  const state = page.querySelector('script#state')?.textContent;
  if (!state || state.length > 8 * 1024 * 1024) return { error: 'blocked' };
  let song;
  try { song = JSON.parse(state)?.meta?.current; } catch { return { error: 'blocked' }; }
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
  const label = value => typeof value === 'string' ? value.slice(0, 240) : '';
  return {
    study,
    url: study ? null : location.origin + path
      .replace(/(s\d+)(?:t\d+)?\/?$/, '$1t' + part.partId),
    meta: {
      songId: song.songId, revisionId: song.revisionId, image: song.image,
      title: label(song.title), artist: label(song.artist),
      tracks: [{ partId: part.partId, instrumentId: part.instrumentId, isDrums: true, title: label(part.title || part.name) }],
    },
  };
}
