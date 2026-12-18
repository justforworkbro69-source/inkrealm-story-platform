/**
 * INKREALM profile privacy model.
 *
 * Privacy settings were not stored anywhere, so we keep them as a small JSON
 * object on `Reader Profiles.privacySettings`. Visibility is enforced
 * SERVER-SIDE: public profile responses only include fields the owner has made
 * public (online status, recently-active time, activity and author details),
 * and never expose an account email or private follow lists.
 */

export type PrivacyLevel = 'Public' | 'Followers' | 'Only me';

export type ProfilePrivacy = {
  onlineStatus: PrivacyLevel;
  recentlyActive: PrivacyLevel;
  activity: PrivacyLevel;
  authorDetails: PrivacyLevel;
  favorites: PrivacyLevel;
  collections: PrivacyLevel;
};

export const DEFAULT_PROFILE_PRIVACY: ProfilePrivacy = {
  onlineStatus: 'Public',
  recentlyActive: 'Public',
  activity: 'Public',
  authorDetails: 'Public',
  favorites: 'Public',
  collections: 'Public',
};

export const PRIVACY_LEVELS: PrivacyLevel[] = ['Public', 'Followers', 'Only me'];

export const PRIVACY_LABELS: Record<keyof ProfilePrivacy, string> = {
  onlineStatus: 'Online status',
  recentlyActive: 'Recently active',
  activity: 'Recent activity',
  authorDetails: 'Author information (stories, reputation)',
  favorites: 'Favorites',
  collections: 'Collections',
};

const LEVEL_SET = new Set<string>(PRIVACY_LEVELS);

export function parseProfilePrivacy(raw: unknown): ProfilePrivacy {
  let obj: any = raw;
  if (typeof raw === 'string') {
    try {
      obj = raw.trim() ? JSON.parse(raw) : {};
    } catch {
      obj = {};
    }
  }
  const out: ProfilePrivacy = { ...DEFAULT_PROFILE_PRIVACY };
  if (obj && typeof obj === 'object') {
    for (const key of Object.keys(DEFAULT_PROFILE_PRIVACY) as (keyof ProfilePrivacy)[]) {
      const value = (obj as any)[key];
      if (typeof value === 'string' && LEVEL_SET.has(value)) out[key] = value as PrivacyLevel;
    }
  }
  return out;
}

export function serialiseProfilePrivacy(privacy: Partial<ProfilePrivacy> | null | undefined): string {
  const merged: ProfilePrivacy = { ...DEFAULT_PROFILE_PRIVACY };
  if (privacy && typeof privacy === 'object') {
    for (const key of Object.keys(DEFAULT_PROFILE_PRIVACY) as (keyof ProfilePrivacy)[]) {
      const value = (privacy as any)[key];
      if (typeof value === 'string' && LEVEL_SET.has(value)) merged[key] = value as PrivacyLevel;
    }
  }
  return JSON.stringify(merged);
}

/** Whether a viewer may see a field at `level`. Owner always sees their own data. */
export function canView(privacy: ProfilePrivacy, field: keyof ProfilePrivacy, viewer: { isOwner: boolean; isFollower: boolean; isStaff?: boolean }): boolean {
  if (viewer.isOwner) return true;
  const level = privacy[field] ?? 'Public';
  if (level === 'Public') return true;
  if (level === 'Followers') return viewer.isFollower || Boolean(viewer.isStaff);
  return false;
}

/** Activity timestamps within this many minutes count as "online" (derived, not stored). */
export const ONLINE_WINDOW_MINUTES = 10;

export function isRecentlyOnline(lastActiveAt: string | null | undefined, now: number = Date.now()): boolean {
  if (!lastActiveAt) return false;
  const t = new Date(lastActiveAt).getTime();
  if (Number.isNaN(t)) return false;
  return now - t <= ONLINE_WINDOW_MINUTES * 60 * 1000;
}

/** Formats "last active" compactly for a public profile. */
export function describeLastActive(lastActiveAt: string | null | undefined, now: number = Date.now()): string {
  if (!lastActiveAt) return 'Activity hidden';
  const t = new Date(lastActiveAt).getTime();
  if (Number.isNaN(t)) return 'Activity hidden';
  const diff = Math.max(0, now - t);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Active just now';
  if (mins < 60) return `Active ${mins} minute${mins === 1 ? '' : 's'} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Active ${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `Active ${days} day${days === 1 ? '' : 's'} ago`;
  return `Last active ${new Date(t).toLocaleDateString()}`;
}

export function formatJoinDate(createdAt: string | null | undefined): string {
  if (!createdAt) return 'Join date unavailable';
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return 'Join date unavailable';
  return 'Joined ' + d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}
