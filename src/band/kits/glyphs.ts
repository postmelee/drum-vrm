// Authored centre lines on a 6 × 10 grid for the small equipment labels.
export const glyphs: Record<string, number[][]> = {
  A: [
    [0, 10, 3, 0, 6, 10],
    [1.5, 6, 4.5, 6],
  ],
  B: [
    [0, 10, 0, 0, 4, 0, 6, 2, 6, 3, 4, 5, 0, 5],
    [4, 5, 6, 7, 6, 8, 4, 10, 0, 10],
  ],
  C: [[6, 1, 5, 0, 2, 0, 0, 2, 0, 8, 2, 10, 5, 10, 6, 9]],
  D: [[0, 10, 0, 0, 4, 0, 6, 2, 6, 8, 4, 10, 0, 10]],
  E: [
    [6, 0, 0, 0, 0, 10, 6, 10],
    [0, 5, 5, 5],
  ],
  F: [
    [0, 10, 0, 0, 6, 0],
    [0, 5, 5, 5],
  ],
  G: [[6, 1, 5, 0, 2, 0, 0, 2, 0, 8, 2, 10, 6, 10, 6, 5, 3, 5]],
  H: [
    [0, 0, 0, 10],
    [6, 0, 6, 10],
    [0, 5, 6, 5],
  ],
  J: [[6, 0, 6, 8, 4, 10, 2, 10, 0, 8]],
  K: [
    [0, 0, 0, 10],
    [0, 6, 6, 0],
    [2, 4, 6, 10],
  ],
  Q: [
    [0, 2, 2, 0, 4, 0, 6, 2, 6, 8, 4, 10, 2, 10, 0, 8, 0, 2],
    [3, 6, 7, 10],
  ],
  R: [
    [0, 10, 0, 0, 4, 0, 6, 2, 6, 4, 4, 6, 0, 6],
    [3, 6, 6, 10],
  ],
  V: [[0, 0, 3, 10, 6, 0]],
  W: [[0, 0, 1, 10, 3, 5, 5, 10, 6, 0]],
  X: [
    [0, 0, 6, 10],
    [6, 0, 0, 10],
  ],
  I: [[3, 0, 3, 10]],
  L: [[0, 0, 0, 10, 6, 10]],
  M: [[0, 10, 0, 0, 3, 6, 6, 0, 6, 10]],
  N: [[0, 10, 0, 0, 6, 10, 6, 0]],
  O: [[0, 2, 2, 0, 4, 0, 6, 2, 6, 8, 4, 10, 2, 10, 0, 8, 0, 2]],
  P: [[0, 10, 0, 0, 4, 0, 6, 2, 6, 4, 4, 6, 0, 6]],
  S: [[6, 1, 5, 0, 2, 0, 0, 2, 0, 4, 6, 6, 6, 8, 4, 10, 1, 10, 0, 9]],
  T: [
    [0, 0, 6, 0],
    [3, 0, 3, 10],
  ],
  U: [[0, 0, 0, 8, 2, 10, 4, 10, 6, 8, 6, 0]],
  Y: [
    [0, 0, 3, 5, 6, 0],
    [3, 5, 3, 10],
  ],
  Z: [[0, 0, 6, 0, 0, 10, 6, 10]],
};

// Screen-print coverage on a 768-unit square, independent of browser fonts.
export function screenPrint(size: number) {
  const ink = new Uint8Array(size * size);
  const scale = size / 768;
  function path(w: number, ...points: number[]) {
    const r = w * scale * 0.5;
    for (let k = 2; k < points.length; k += 2) {
      const X = points[k - 2] * scale,
        Y = points[k - 1] * scale,
        dx = points[k] * scale - X,
        dy = points[k + 1] * scale - Y;
      for (let j = Math.floor(Math.min(Y, Y + dy) - r); j <= Math.max(Y, Y + dy) + r; j++)
        for (let i = Math.floor(Math.min(X, X + dx) - r); i <= Math.max(X, X + dx) + r; i++) {
          const x = i + 0.5 - X,
            y = j + 0.5 - Y;
          const f = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy || 1)));
          const d = Math.hypot(x - f * dx, y - f * dy);
          const index = (size - 1 - j) * size + i;
          if (d < r + 0.5) ink[index] = Math.max(ink[index], Math.min(255, (r + 0.5 - d) * 255));
        }
    }
  }
  function arc(x: number, y: number, r: number, w: number, start: number, end: number) {
    const p: number[] = [];
    for (let i = 0; i <= 50; i++) {
      const a = start + ((end - start) * i) / 50;
      p.push(x + r * Math.cos(a), y + r * Math.sin(a));
    }
    path(w, ...p);
  }
  function label(word: string, y: number, width: number, h: number, w: number, centerX = 384) {
    const step = width / word.length;
    for (let i = 0; i < word.length; i++)
      for (const stroke of glyphs[word[i]])
        path(
          w,
          ...stroke.map((n, k) =>
            k % 2 ? y + (n * h) / 10 : centerX - width / 2 + step * (i + 0.14 + n * 0.12),
          ),
        );
  }

  return { ink, path, arc, label };
}
