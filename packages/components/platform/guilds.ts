/**
 * INKREALM Guild Hall — guild definitions and permission rules.
 *
 * The eight initial guilds named in the brief are seeded as OFFICIAL guilds in
 * the `Guilds` table the first time the Guild Hall loads (server-side, guarded).
 * Guild moderators are scoped to their assigned guilds; platform staff
 * (Owner / Co-owner / Admin) share supervision over every guild.
 */

/** Canonical Inkwell categories, shared by the UI, server validation and the Guilds table. */
export const GUILD_CATEGORIES = ['General', 'Fantasy', 'Science Fiction', 'Romance', 'Mystery & Detective', 'Horror', 'Action & Adventure', 'Historical Fiction', 'Cultivation & Martial Arts'] as const;
export type GuildCategory = (typeof GUILD_CATEGORIES)[number];

export type OfficialGuild = {
  key: string;
  name: string;
  category: string;
  description: string;
  intro: string;
  rules: string;
  /** Starter interest questions asked when a reader joins. */
  questions: string[];
};

export const OFFICIAL_GUILDS: OfficialGuild[] = [
  {
    key: 'fantasy',
    name: 'Fantasy Guild',
    category: 'Fantasy',
    description: 'Epic quests, magic systems, mythical worlds and everything fantastical.',
    intro: 'Where readers and writers of Fantasy gather to trade recommendations, worldbuilding notes and chapter reactions.',
    rules: 'Be kind. Label spoilers. Keep self-promotion to the weekly showcase thread. No plagiarised work.',
    questions: ['Which fantasy subgenres do you read most?', 'Do you write fantasy or read it (or both)?', 'What brings you to the Fantasy Guild?'],
  },
  {
    key: 'science-fiction',
    name: 'Science Fiction Guild',
    category: 'Science Fiction',
    description: 'Space opera, cyberpunk, hard sci-fi and futures yet to be written.',
    intro: 'A guild for speculative minds — from generation ships to neon-lit streets and the science behind the story.',
    rules: 'Respect differing views. Cite sources for scientific claims. Spoiler-tag plot twists.',
    questions: ['Which sci-fi subgenres interest you?', 'Do you prefer hard science or soft speculation?', 'What draws you to the Science Fiction Guild?'],
  },
  {
    key: 'romance',
    name: 'Romance Guild',
    category: 'Romance',
    description: 'Love stories, slow burns and happily-ever-afters in every setting.',
    intro: 'A welcoming space to celebrate romance — contemporary, historical, fantasy, and beyond.',
    rules: 'Keep discussions safe for all ages unless a thread is marked otherwise. Tag tropes and content notes.',
    questions: ['Which romance subgenres do you love?', 'Do you prefer slow burns or fast-burn romances?', 'What are you hoping to find here?'],
  },
  {
    key: 'mystery-detective',
    name: 'Mystery & Detective Guild',
    category: 'Mystery & Detective',
    description: 'Clue-hunters, detectives, crime fiction and thrilling suspense.',
    intro: 'For readers who love a puzzle and writers who craft them — share theories carefully and always tag spoilers.',
    rules: 'Spoiler tags are mandatory for case solutions. No real-world crime speculation about named people.',
    questions: ['Do you prefer cozy mysteries or dark thrillers?', 'Are you here to solve or to write?', 'What is your favourite mystery trope?'],
  },
  {
    key: 'horror',
    name: 'Horror Guild',
    category: 'Horror',
    description: 'Gothic dread, psychological scares, monsters and ghost stories.',
    intro: 'Step carefully. A guild for horror readers and writers who love the dark — with content warnings taken seriously.',
    rules: 'Content warnings on disturbing posts. No graphic real-world violence. Be considerate of sensitive readers.',
    questions: ['Which kind of horror unsettles you most?', 'Do you write horror?', 'How much gore is too much for you?'],
  },
  {
    key: 'action-adventure',
    name: 'Action & Adventure Guild',
    category: 'Action & Adventure',
    description: 'High-stakes quests, survival, exploration and espionage.',
    intro: 'For lovers of momentum — chases, expeditions, treasure hunts and the heroes who survive them.',
    rules: 'Keep critique constructive. Tag major character deaths as spoilers.',
    questions: ['What kind of adventure excites you most?', 'Do you enjoy survival or espionage stories more?', 'What are you hoping to contribute?'],
  },
  {
    key: 'historical-fiction',
    name: 'Historical Fiction Guild',
    category: 'Historical Fiction',
    description: 'Stories set in the real past — from ancient courts to modern history.',
    intro: 'A guild for history lovers who write and read stories grounded in real eras.',
    rules: 'Cite sources when discussing historical fact. Civil debate only.',
    questions: ['Which historical eras fascinate you?', 'How strictly do you expect historical accuracy?', 'Do you write historical fiction?'],
  },
  {
    key: 'cultivation-martial-arts',
    name: 'Cultivation & Martial Arts Guild',
    category: 'Cultivation & Martial Arts',
    description: 'Cultivation, wuxia, xianxia and eastern martial arts fantasy.',
    intro: 'For readers and writers of cultivation systems, sects, and epic martial arts tales.',
    rules: 'Be respectful across translations and traditions. Label spoilers for arcs.',
    questions: ['Do you prefer cultivation or wuxia?', 'What power systems do you enjoy?', 'Are you reading, writing or both?'],
  },
];

export type GuildPermissionActor = {
  userId: string;
  roles: string[]; // platform roles
  guildMemberships: { guildId: string; role: string; status: string }[]; // this user's memberships
  moderatorGuildIds: string[]; // guilds where this user is an appointed moderator
  /** Staff granted `guild.manage_communities` (or Owner/Co-owner): full authority over every Inkwell. */
  platformSupervisor?: boolean;
  /** Staff granted `moderation.moderate_guilds`: moderation authority over every Inkwell. */
  platformModerator?: boolean;
};

function supervises(actor: GuildPermissionActor): boolean {
  return Boolean(actor.platformSupervisor) || isPlatformGuildSupervisor(actor.roles);
}
function moderatesAll(actor: GuildPermissionActor): boolean {
  return supervises(actor) || Boolean(actor.platformModerator);
}

/** Can view join/leave the guild's content (guild must be Active). */
export function canJoinGuild(guildStatus: string | null | undefined): boolean {
  return (guildStatus ?? 'Active') === 'Active';
}

/** Owner and Co-owner always supervise every guild. Other staff get it only
 * through explicit permissions (see `platformSupervisor` / `platformModerator`). */
export function isPlatformGuildSupervisor(roles: readonly string[]): boolean {
  return roles.some(r => ['Owner', 'Co-owner'].includes(r));
}

/** The only platform roles that may upload or change an Inkwell's banner. */
export const INKWELL_BANNER_MANAGER_ROLES: readonly string[] = ['Owner', 'Co-owner'];

/**
 * Whether a signed-in account may see the Inkwell banner upload control and
 * change an Inkwell banner (upload, replace, remove, or move its focal point).
 *
 * Deliberately narrower than general Inkwell administration: a
 * `guild.manage_communities` grant, a platform-supervisor flag, the guild's
 * founder/Leader role and a scoped moderator assignment do NOT qualify.
 * Only the platform Owner and Co-owner hold this permission, and the server
 * re-checks it on every banner write (see `updateInkwellBanner` in
 * `guild.functions.ts`), so hiding the control in the UI is defence in depth,
 * never the actual enforcement.
 */
export function canManageInkwellBanner(roles: readonly string[]): boolean {
  return roles.some(r => INKWELL_BANNER_MANAGER_ROLES.includes(r));
}

/** A guild's own leadership: creator, leader, or a moderator assigned to THIS guild. */
export function isGuildAdmin(actor: GuildPermissionActor, guild: { creatorUserId?: string | null }, guildId: string): boolean {
  if (supervises(actor)) return true;
  if (guild.creatorUserId && guild.creatorUserId === actor.userId) return true;
  if (actor.moderatorGuildIds.includes(guildId)) return true;
  const membership = actor.guildMemberships.find(m => m.guildId === guildId);
  return membership?.role === 'Leader' && membership.status === 'Active';
}

/** Leadership transfer (making someone a Leader) is reserved for the guild's
 * creator, its active Leaders, and platform supervisors. A guild moderator is
 * intentionally NOT included: moderators manage members and content, but must
 * not be able to promote themselves (or anyone) to guild Leader. */
export function canTransferGuildLeadership(actor: GuildPermissionActor, guild: { creatorUserId?: string | null }, guildId: string): boolean {
  if (supervises(actor)) return true;
  if (guild.creatorUserId && guild.creatorUserId === actor.userId) return true;
  const membership = actor.guildMemberships.find(m => m.guildId === guildId);
  return membership?.role === 'Leader' && membership.status === 'Active';
}

/** A moderator is scoped to the guilds they were assigned to (plus platform supervisors). */
export function isGuildModerator(actor: GuildPermissionActor, guildId: string): boolean {
  if (moderatesAll(actor)) return true;
  if (actor.moderatorGuildIds.includes(guildId)) return true;
  const membership = actor.guildMemberships.find(m => m.guildId === guildId);
  return membership?.role === 'Leader' && membership.status === 'Active';
}

/** Members (Active) or guild leadership may post in the guild feed. */
export function canPostInGuild(actor: GuildPermissionActor, guildId: string): boolean {
  const membership = actor.guildMemberships.find(m => m.guildId === guildId);
  return membership?.status === 'Active' || isGuildAdmin(actor, {}, guildId);
}

/** Only platform staff may create official guilds. */
export function canCreateOfficialGuild(roles: readonly string[]): boolean {
  return roles.some(r => ['Owner', 'Co-owner', 'Admin'].includes(r));
}
