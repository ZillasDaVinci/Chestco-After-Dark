/**
 * Resolves static asset URLs against Vite's configured base path
 * (e.g. "/" in local development, "/Chestco-After-Dark/" on GitHub Pages).
 */
export function withBase(path: string): string {
  if (!path || /^(https?:|data:|blob:|\/\/)/i.test(path)) {
    return path;
  }
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  if (normalizedBase !== '/' && path.startsWith(normalizedBase)) {
    return path;
  }
  const normalizedPath = path.replace(/^(\.\/)+/, '').replace(/^\/+/, '');
  return `${normalizedBase}${normalizedPath}`;
}

/**
 * Optional origin for the separately hosted Express backend (server.ts).
 * Leave unset for same-origin hosting or static-only GitHub Pages deployment.
 */
const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export const HAS_EXTERNAL_API_BASE = Boolean(RAW_API_BASE);

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return RAW_API_BASE ? `${RAW_API_BASE}${normalizedPath}` : normalizedPath;
}
