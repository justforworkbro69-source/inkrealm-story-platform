/**
 * INKREALM asset URL safety rules for user-supplied asset links (story covers,
 * manuscripts, guild banners/emblems, hero banners, profile pictures).
 *
 * These URLs are stored and later rendered to readers and staff (as <img src>,
 * download links, etc.), so a hostile scheme such as `javascript:` or `data:`
 * must never pass validation, and neither should URLs carrying embedded
 * credentials or protocol-relative `//host` tricks. External https links remain
 * allowed because pasting a cover image URL is an intentional product feature;
 * the rules below make the accepted space unambiguously inert.
 */

export const MAX_ASSET_URL_LENGTH = 2000;

export const UNSAFE_ASSET_URL_MESSAGE =
  'Provide a direct link to the asset: an https:// URL or an app path starting with /. Other link types are not accepted.';

/** True for a root-relative app path like `/uploads/cover.png` (not `//host/...`). */
function isRootRelativePath(value: string): boolean {
  return value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\');
}

/**
 * Validates a user-supplied asset URL.
 * - accepts `https://…` (no embedded user/password)
 * - accepts `http://localhost…` / `http://127.0.0.1…` for local development
 * - accepts root-relative app paths (`/uploads/…`)
 * - rejects everything else: javascript:, data:, file:, blob:, ftp:,
 *   protocol-relative `//host`, bare relative strings, credentials, junk.
 */
export function isSafeAssetUrl(raw: unknown): boolean {
  const value = String(raw ?? '').trim();
  if (!value || value.length > MAX_ASSET_URL_LENGTH) return false;
  if (isRootRelativePath(value)) return true;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (url.protocol === 'https:') return true;
  if (url.protocol === 'http:') {
    return url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
  }
  return false;
}
