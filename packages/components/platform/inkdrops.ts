/**
 * INKREALM InkDrops rules (existing balances only — never invented).
 *
 * The platform's InkDrops balance lives on `Reader Profiles.inkDropsBalance`.
 * These helpers implement the safe spend semantics the brief requires for
 * paid actions such as creating a guild (10 InkDrops):
 *   - verify on the server against the real stored balance,
 *   - deduct exactly once (idempotent by key),
 *   - never allow a negative balance,
 *   - record a transaction entry in the InkDrops Transactions ledger.
 *
 * Nothing here grants or creates balances. If a user has no balance they are
 * told clearly and the paid action is refused; unpaid actions such as joining
 * a guild are never blocked by balance checks.
 */

export const GUILD_CREATION_COST_INKDROPS = 10;

export type LedgerEntry = {
  idempotencyKey: string;
  amount: number; // positive for credit, negative for debit
  balanceBefore: number;
  balanceAfter: number;
  userId: string;
};

export type SpendCheck =
  | { ok: true; balanceBefore: number; balanceAfter: number; amount: number }
  | { ok: false; reason: 'insufficient' | 'invalid-balance' | 'invalid-amount'; balance: number; required: number; message: string };

/** Reads a stored balance as a safe non-negative integer (null when not a usable balance). */
export function readInkDropsBalance(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.floor(n);
}

/**
 * Central balance policy: the INVARIANT is never negative, and no balance is
 * ever granted. A missing/zero balance simply cannot afford a positive cost.
 */
export function checkInkDropsSpend(rawBalance: unknown, cost: number): SpendCheck {
  if (!Number.isInteger(cost) || cost <= 0) {
    return { ok: false, reason: 'invalid-amount', balance: Number(rawBalance) || 0, required: cost, message: 'The InkDrops cost for this action is invalid.' };
  }
  const balance = readInkDropsBalance(rawBalance);
  if (balance === null) {
    return {
      ok: false,
      reason: 'insufficient',
      balance: 0,
      required: cost,
      message: `This action costs ${cost} InkDrops. Your account has no InkDrops balance yet, so it cannot be completed.`,
    };
  }
  if (balance < 0) {
    return { ok: false, reason: 'invalid-balance', balance, required: cost, message: 'Your InkDrops balance could not be verified. Please contact support.' };
  }
  if (balance < cost) {
    return {
      ok: false,
      reason: 'insufficient',
      balance,
      required: cost,
      message: `This action costs ${cost} InkDrops, but your balance is ${balance} InkDrops. You need ${cost - balance} more InkDrops.`,
    };
  }
  return { ok: true, amount: cost, balanceBefore: balance, balanceAfter: balance - cost };
}

/** Idempotency key for one logical purchase, so a retried request never deducts twice. */
export function guildCreationIdempotencyKey(userId: string, requestKey: string): string {
  return `guild-create:${userId}:${String(requestKey ?? '').slice(0, 80)}`;
}

/** Computes a ledger row for a successful spend (used by the server to persist it). */
export function buildDebitEntry(input: { userId: string; amount: number; balanceBefore: number; balanceAfter: number; key: string; reason: string }): LedgerEntry & { reason: string; type: 'Debit' } {
  return {
    idempotencyKey: input.key,
    amount: -Math.abs(input.amount),
    balanceBefore: input.balanceBefore,
    balanceAfter: input.balanceAfter,
    userId: input.userId,
    reason: input.reason,
    type: 'Debit',
  };
}

/** True when the balance would go negative if `amount` were applied. */
export function wouldGoNegative(balanceAfter: number): boolean {
  return !Number.isFinite(balanceAfter) || balanceAfter < 0;
}
