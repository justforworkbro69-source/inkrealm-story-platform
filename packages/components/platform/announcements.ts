/**
 * INKREALM announcement lifecycle (pure logic).
 *
 * Statuses: Draft, Scheduled, Active, Paused, Expired, Archived — plus the two
 * legacy stored values `Published` (read as Active) and `Archived`.
 *
 * Time-based activation and expiry are computed here so the admin UI, the
 * reader strip and the scheduled automation all agree. The automation writes
 * the transitioned statuses back to the database; readers additionally evaluate
 * the window on read so an announcement is never shown early or after expiry,
 * even if the automation has not run yet.
 */

export type AnnouncementStatus = 'Draft' | 'Scheduled' | 'Active' | 'Paused' | 'Expired' | 'Archived' | 'Published';

export type AnnouncementWindow = {
  status?: string | null;
  startsAt?: string | null;
  publishedAt?: string | null;
  expiresAt?: string | null;
};

/** The status an announcement effectively has at `now` (legacy Published == Active). */
export function effectiveAnnouncementStatus(item: AnnouncementWindow, now: number = Date.now()): 'Draft' | 'Scheduled' | 'Active' | 'Paused' | 'Expired' | 'Archived' {
  const raw = String(item.status ?? 'Draft');
  if (raw === 'Draft') return 'Draft';
  if (raw === 'Archived') return 'Archived';
  if (raw === 'Paused') return 'Paused';
  if (raw === 'Expired') return 'Expired';
  const start = item.startsAt || item.publishedAt || null;
  const startMs = start ? new Date(start).getTime() : null;
  const endMs = item.expiresAt ? new Date(item.expiresAt).getTime() : null;
  if (raw === 'Scheduled' || raw === 'Published' || raw === 'Active') {
    if (endMs !== null && !Number.isNaN(endMs) && endMs <= now) return 'Expired';
    if (startMs !== null && !Number.isNaN(startMs) && startMs > now) return 'Scheduled';
    return 'Active';
  }
  return 'Draft';
}

/** True when readers in the right audience should see this announcement now. */
export function isAnnouncementVisible(item: AnnouncementWindow, now: number = Date.now()): boolean {
  return effectiveAnnouncementStatus(item, now) === 'Active';
}

/** The status the stored row should be written as (what the sweep persists). */
export function persistedStatusFor(item: AnnouncementWindow, now: number = Date.now()): 'Scheduled' | 'Active' | 'Expired' | null {
  const stored = String(item.status ?? 'Draft');
  if (!['Scheduled', 'Published', 'Active'].includes(stored)) return null;
  const effective = effectiveAnnouncementStatus(item, now);
  if (effective === 'Active') return stored === 'Active' ? null : 'Active';
  if (effective === 'Scheduled') return stored === 'Scheduled' ? null : 'Scheduled';
  if (effective === 'Expired') return 'Expired';
  return null;
}

/**
 * Validates a schedule. `durationDays` (optional) derives `expiresAt` from the
 * start time when an explicit end was not supplied.
 */
export function resolveAnnouncementWindow(input: {
  startsAt?: string | null;
  expiresAt?: string | null;
  durationDays?: number | null;
  now?: number;
}): { startsAt: string | null; expiresAt: string | null; error?: string } {
  const now = input.now ?? Date.now();
  const startsAt = input.startsAt ? new Date(input.startsAt) : null;
  if (startsAt && Number.isNaN(startsAt.getTime())) return { startsAt: null, expiresAt: null, error: 'The start date is not a valid date.' };
  let expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
  if (expiresAt && Number.isNaN(expiresAt.getTime())) return { startsAt: null, expiresAt: null, error: 'The expiry date is not a valid date.' };
  if (!expiresAt && input.durationDays && input.durationDays > 0) {
    const base = startsAt ? startsAt.getTime() : now;
    expiresAt = new Date(base + input.durationDays * 24 * 60 * 60 * 1000);
  }
  if (startsAt && expiresAt && expiresAt.getTime() <= startsAt.getTime()) {
    return { startsAt: null, expiresAt: null, error: 'The expiry date must be after the start date.' };
  }
  return { startsAt: startsAt ? startsAt.toISOString() : null, expiresAt: expiresAt ? expiresAt.toISOString() : null };
}

/** Formats a timestamp in the platform timezone shown to admins (UTC unless configured). */
export function formatPlatformTime(value: string | null | undefined, timeZone = 'UTC'): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(date) + ' ' + timeZone;
  } catch {
    return date.toISOString();
  }
}

export const ANNOUNCEMENT_STATUSES = ['Draft', 'Scheduled', 'Active', 'Paused', 'Expired', 'Archived'] as const;
export const ANNOUNCEMENT_PRIORITIES = ['Low', 'Normal', 'High', 'Urgent'] as const;
export const ANNOUNCEMENT_CATEGORIES = ['Platform Update', 'Maintenance', 'Event', 'Community', 'Policy', 'Feature Release', 'Spotlight'] as const;
export const ANNOUNCEMENT_AUDIENCES = ['Everyone', 'Authors', 'Staff', 'Guild Members', 'Platform Sections', 'Selected Members'] as const;
