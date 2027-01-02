export type Theme = 'light' | 'dark';

export function preferredTheme(): Theme {
  try { return localStorage.getItem('drum-theme') === 'dark' ? 'dark' : 'light'; }
  catch { return 'light'; }
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('drum-theme', theme); } catch { /* Storage is optional. */ }
}
