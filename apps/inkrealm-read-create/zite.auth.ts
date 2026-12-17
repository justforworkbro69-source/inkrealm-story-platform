/**
 * INKREALM auth hooks (platform-managed identity).
 *
 * - `afterSignUp`: creates the member's profile row if needed and issues their
 *   immutable Member ID (`INK-XXXXXXXXXX`) server-side, retrying on collision.
 * - `afterSignIn`: refreshes the profile's presence timestamp and assigns a
 *   Member ID to any pre-catalogue account that still lacks one.
 *
 * All hooks fail open (platform contract): a broken hook must never lock a
 * user out or block sign-in/sign-up. Member IDs are never an auth factor.
 */
import { ziteAuth } from 'zitejs/auth/server';
import { zite } from 'zitejs/db';
import { createTableClient } from 'zitejs/runtime';
import { generateUniqueMemberId, isValidMemberId } from '@project/components/platform/member-id';

const readerProfiles = createTableClient<any, any>('ReaderProfiles');

async function findProfile(email: string) {
  if (!email) return undefined;
  try {
    const found = await readerProfiles.findAll({ filters: { accountEmail: email }, limit: 1 });
    return found.records[0];
  } catch {
    return undefined;
  }
}

/** Ensures a profile row exists and carries a unique Member ID. Never throws. */
async function ensureMemberProfile(user: { id: string; email?: string; name?: string }) {
  try {
    const email = String(user?.email ?? '').trim();
    if (!email) return;
    let profile = await findProfile(email);
    if (!profile) {
      try {
        profile = await readerProfiles.create({
          record: {
            accountEmail: email,
            displayName: String(user.name ?? '').trim() && !String(user.name).includes('@') ? user.name : 'INKREALM Member',
            bio: '',
          },
        });
      } catch {
        profile = await findProfile(email);
      }
    }
    if (!profile) return;
    if (isValidMemberId(profile.memberId)) {
      // Presence refresh for an existing member.
      try {
        await readerProfiles.update({ id: profile.id, record: { lastActiveAt: new Date().toISOString() } });
      } catch {
        /* presence column is forward-declared */
      }
      return;
    }
    // Issue a unique Member ID (server-generated, retried, never reused).
    const memberId = await generateUniqueMemberId(async candidate => {
      try {
        const taken = await readerProfiles.findAll({ filters: { memberId: candidate }, limit: 1 });
        return taken.records.length > 0;
      } catch {
        return false;
      }
    });
    try {
      await readerProfiles.update({ id: profile.id, record: { memberId } });
    } catch {
      /* memberId column is forward-declared; the admin backfill completes it after sync */
    }
  } catch {
    /* fail open — never block authentication */
  }
}

export default ziteAuth({
  hooks: {
    async afterSignUp({ user }) {
      await ensureMemberProfile(user);
    },
    async afterSignIn({ user }) {
      await ensureMemberProfile(user);
    },
  },
});
