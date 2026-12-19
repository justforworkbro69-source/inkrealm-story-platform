import { zite } from 'zitejs/db';
import { ZiteError } from 'zitejs/start';

/**
 * Shared author-feature gate. A feature key is enabled unless an explicit
 * `enabled: false` flag row exists for it. Server-side call only — import this
 * from `.server` modules or from inside server-function handlers.
 */
export async function requireAuthorFeature(featureKey: string) {
  const flag = await zite.authorFeatureFlags.findOne({ filters: { featureKey } });
  if (flag && flag.enabled === false) throw new ZiteError('FORBIDDEN', 'This author feature is currently disabled by INKREALM administration');
}
