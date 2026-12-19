/**
 * Asset URLs must come from Zite's own organization-scoped upload service.
 * Do not accept arbitrary external hosts for profile, story, manuscript or
 * Guild Hall assets; external links remain a separate, explicit feature.
 */
export function isTrustedZiteAssetUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      && url.hostname.toLowerCase() === 'tables.zite.com'
      && !url.username
      && !url.password
      && !url.port;
  } catch {
    return false;
  }
}
