// Minimal base64 decoder (no extra dependency). Returns byte values 0-255.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function decodeBase64(input: string): number[] {
  const clean = input.replace(/[^A-Za-z0-9+/=]/g, '');
  const out: number[] = [];
  let i = 0;
  while (i < clean.length) {
    const c0 = ALPHABET.indexOf(clean[i++] ?? '=');
    const c1 = ALPHABET.indexOf(clean[i++] ?? '=');
    const c2 = clean[i - 1] === '=' || i >= clean.length ? -1 : ALPHABET.indexOf(clean[i++] ?? '=');
    const c3 = i >= clean.length ? -1 : ALPHABET.indexOf(clean[i++] ?? '=');
    if (c0 < 0 || c1 < 0) break;
    const triple = (c0 << 18) | (c1 << 12) | ((c2 < 0 ? 0 : c2) << 6) | (c3 < 0 ? 0 : c3);
    out.push((triple >> 16) & 0xff);
    if (c2 >= 0) out.push((triple >> 8) & 0xff);
    if (c3 >= 0) out.push(triple & 0xff);
  }
  return out;
}
