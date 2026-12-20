/**
 * Resolves public asset paths relative to Vite's BASE_URL so images load cleanly
 * both at root (/) and under GitHub Pages subpaths (/<repo>/).
 */
export function assetUrl(src?: string): string {
  if (!src) return '';
  if (/^(https?:|data:|blob:)/.test(src)) return src;
  const base = import.meta.env.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const clean = src.replace(/^\.?\//, '');
  return `${normalizedBase}${clean}`;
}
