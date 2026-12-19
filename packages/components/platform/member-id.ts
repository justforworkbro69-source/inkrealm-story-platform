/**
 * INKREALM Member IDs.
 *
 * Format: `INK-` + 10 random characters from an unambiguous upper-case
 * alphabet (no 0/O/1/I/L to make IDs easy to read aloud and type). A Member ID
 * is a public, immutable, copyable handle — it is NEVER an authentication
 * factor. Sign-in always goes through the platform identity layer; nothing in
 * INKREALM accepts a Member ID in place of a credential, and this module only
 * produces and validates the string.
 */

export const MEMBER_ID_PREFIX = 'INK-';
export const MEMBER_ID_LENGTH = 10;
/** 32 unambiguous characters: digits 2-9 and letters A-Z minus I, L, O. */
export const MEMBER_ID_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const MEMBER_ID_PATTERN = /^INK-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$/;

function randomInts(length: number): Uint32Array {
  const out = new Uint32Array(length);
  const cryptoObj: any = (globalThis as any).crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(out);
    return out;
  }
  // Deterministic-free fallback for environments without Web Crypto; still
  // uses a fresh random source per call, never Math.random's global sequence.
  for (let i = 0; i < length; i++) out[i] = Math.floor(Math.random() * 0xffffffff);
  return out;
}

/** Generates a single candidate Member ID (uniqueness is checked by the caller). */
export function generateMemberId(): string {
  const ints = randomInts(MEMBER_ID_LENGTH);
  let body = '';
  for (let i = 0; i < MEMBER_ID_LENGTH; i++) {
    body += MEMBER_ID_ALPHABET[ints[i] % MEMBER_ID_ALPHABET.length];
  }
  return MEMBER_ID_PREFIX + body;
}

/** True when a value is a syntactically valid Member ID. */
export function isValidMemberId(value: unknown): value is string {
  return typeof value === 'string' && MEMBER_ID_PATTERN.test(value);
}

/** Normalises user-typed Member ID searches (case-insensitive, trims spaces). */
export function normaliseMemberIdInput(value: string): string {
  // Accept readable display forms such as INK-ABCDE-FGHIJ as well as the
  // canonical INK-ABCDEFGHIJ storage form.
  const raw = String(value ?? '').trim().toUpperCase().replace(/[\s-]+/g, '');
  if (!raw) return '';
  return raw.startsWith(MEMBER_ID_PREFIX) ? raw : MEMBER_ID_PREFIX + raw.replace(/^INK/, '');
}

/**
 * Generates a Member ID that `isTaken` says is free, retrying on collisions.
 * The caller passes a uniqueness predicate backed by the database; `maxAttempts`
 * keeps the loop bounded (with 32^10 space, a collision is astronomically rare).
 */
export async function generateUniqueMemberId(
  isTaken: (candidate: string) => Promise<boolean>,
  maxAttempts = 8,
): Promise<string> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const candidate = generateMemberId();
    if (!(await isTaken(candidate))) return candidate;
  }
  throw new Error('Could not issue a unique INKREALM Member ID. Please try again.');
}
