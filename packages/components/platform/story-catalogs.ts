/**
 * INKREALM world story catalogs.
 *
 * One shared source of truth for every classification choice an author makes
 * and every filter / label a reader, reviewer or moderator sees:
 *   - audience ratings (all standard content-rating scales in the world)
 *   - story content warnings (the full standard warning set)
 *   - story tags (world-scale tropes, themes and setting tags)
 *   - genre browsing helpers over the 92-entry world genre catalogue
 *
 * Values are plain labels on purpose: the database select fields store the
 * label text, and display layers already resolve keys, labels and legacy
 * spellings defensively. Everything here is UI-side data only — no schema.
 */

export type CatalogGroup = { group: string; items: string[] };

/* ─────────────────────────────  AUDIENCE RATINGS  ───────────────────────────── */

export type AudienceRatingEntry = {
  label: string;
  /** Blunt description shown next to the rating while choosing. */
  guidance: string;
  /** The everyday equivalent on major world scales. */
  equivalents: string;
};

/** Every commonly used content rating scale, ordered mild → explicit. */
export const AUDIENCE_RATING_CATALOGUE: AudienceRatingEntry[] = [
  { label: 'General Audience', guidance: 'Suitable for readers of all ages. No explicit content.', equivalents: 'G · ESRB E · PEGI 3' },
  { label: 'Everyone', guidance: 'Light peril or humor young readers can handle.', equivalents: 'PG · ESRB E10+ · PEGI 7' },
  { label: 'Teen', guidance: 'Teen-level themes: mild violence, mild language, light romance.', equivalents: 'PG-13 · ESRB T · PEGI 12' },
  { label: 'Teen (13+)', guidance: 'Stronger teen themes: moderate violence or emotional intensity.', equivalents: 'PG-13+ · PEGI 13' },
  { label: 'Teen (15+)', guidance: 'Older-teen themes: darker conflict, non-graphic mature topics.', equivalents: 'TV-14 · PEGI 15' },
  { label: 'Mature (16+)', guidance: 'Mature themes: strong violence, strong language, mature romance.', equivalents: 'R · ESRB M · PEGI 16' },
  { label: 'Mature (18+)', guidance: 'Adult themes handled on-page. Not intended for minors.', equivalents: 'NC-17 · ESRB M+ · PEGI 18' },
  { label: 'Explicit (18+)', guidance: 'Explicit adult content. Adults only.', equivalents: 'X · ESRB AO' },
];

export const AUDIENCE_RATING_LABELS: string[] = AUDIENCE_RATING_CATALOGUE.map((r) => r.label);

/** Ratings that must never appear for accounts flagged as under 18. */
export const ADULT_ONLY_RATINGS = ['Mature (18+)', 'Explicit (18+)'];

export function audienceRatingGuidance(label: string): string {
  return AUDIENCE_RATING_CATALOGUE.find((r) => r.label === label)?.guidance ?? '';
}

/* ────────────────────────────  CONTENT WARNINGS  ───────────────────────────── */

/**
 * World-standard story content warnings, grouped for fast picking.
 * The first group is the historical INKREALM default set (kept first so
 * existing stories keep their exact labels).
 */
export const CONTENT_WARNING_CATALOGUE: CatalogGroup[] = [
  {
    group: 'Standard warnings',
    items: [
      'Profanity', 'Violence', 'Graphic Violence', 'Disturbing Themes', 'Sexual Themes',
      'Mature Romance', 'Substance-Related Themes', 'Abuse', 'Discrimination',
      'Psychological Distress', 'Death and Grief', 'Other',
    ],
  },
  {
    group: 'Violence & harm',
    items: ['Gore', 'Torture', 'Body Horror', 'Kidnapping', 'Stalking', 'Human Trafficking', 'Bullying', 'War & Military Trauma', 'Animal Harm', 'Self-Harm', 'Suicide'],
  },
  {
    group: 'Sexual content',
    items: ['Graphic Sexual Content', 'Non-Con / Dubious Consent', 'Cheating / Infidelity', 'Sexual Violence'],
  },
  {
    group: 'Substances & habits',
    items: ['Drug Use', 'Alcohol Use', 'Smoking', 'Gambling'],
  },
  {
    group: 'Mental & emotional',
    items: ['Eating Disorders', 'Mental Illness', 'Gaslighting', 'Panic & Anxiety', 'PTSD'],
  },
  {
    group: 'Abuse & injustice',
    items: ['Child Abuse', 'Domestic Abuse', 'Slavery', 'Racism', 'Sexism', 'Classism', 'Religious Persecution', 'Cults'],
  },
  {
    group: 'Life & loss',
    items: ['Pregnancy & Childbirth', 'Medical Content', 'Terminal Illness', 'Death of a Loved One', 'Grief'],
  },
];

export const CONTENT_WARNING_LABELS: string[] = Array.from(
  new Set(CONTENT_WARNING_CATALOGUE.flatMap((g) => g.items)),
);

/* ──────────────────────────────────  TAGS  ─────────────────────────────────── */

/**
 * World-scale story tags (tropes, themes, settings, tone and structure),
 * grouped for browsing. Covers the full common webnovel tag vocabulary.
 */
export const TAG_CATALOGUE: CatalogGroup[] = [
  {
    group: 'Protagonist & identity',
    items: [
      'Anti-Hero', 'Villain Protagonist', 'Female Lead', 'Male Lead', 'Non-Human Lead', 'Multiple Leads',
      'Amnesiac', 'Shapeshifter', 'Cursed', 'Chosen One', 'Reluctant Hero', 'Secret Identity', 'Orphan',
      'Single Parent', 'Genius Protagonist', 'Overpowered MC', 'Weak to Strong', 'Competent MC', 'Unreliable Narrator',
    ],
  },
  {
    group: 'Relationships',
    items: [
      'Found Family', 'Slow Burn', 'Enemies to Lovers', 'Friends to Lovers', 'Second Chance Romance',
      'Love Triangle', 'Arranged Marriage', 'Forbidden Love', 'Childhood Friends', 'Soulmates',
      'Harem', 'Reverse Harem', 'Polyamory', 'LGBTQ+', 'Age Gap', 'Royalty Romance', 'Office Romance',
      'Rivals to Lovers', 'Marriage of Convenience', 'Possessive Love Interest',
    ],
  },
  {
    group: 'Plot & structure',
    items: [
      'Academy', 'Tournament', 'Revenge', 'Redemption', 'Conspiracy', 'Heist', 'Quest', 'Escape',
      'Survival', 'Mystery', 'Court Intrigue', 'War Story', 'Conquest', 'Rags to Riches', 'Regression',
      'Time Loop', 'Second Chance', 'Reincarnation', 'Transported to Another World', 'Return to Earth',
      'Betrayal', 'Coming of Age', 'Underdog Story', 'Tournament Arc', 'Training Arc', 'Power Struggle',
    ],
  },
  {
    group: 'World & setting',
    items: [
      'Kingdom Building', 'LitRPG', 'GameLit', 'System Apocalypse', 'Dungeon', 'Tower Climbing',
      'Cultivation', 'Xianxia', 'Wuxia', 'Isekai', 'Portal Fantasy', 'Portal Romance',
      'Steampunk', 'Cyberpunk', 'Post-Apocalypse', 'Space Opera', 'Time Travel', 'Multiverse',
      'Virtual Reality', 'Hidden World', 'Small Town', 'Big City', 'School Life', 'Workplace',
      'Military Academy', 'Pirate Ship', 'Space Colony', 'Wild West', 'Feudal Japan', 'Ancient Empire',
    ],
  },
  {
    group: 'Magic & power',
    items: [
      'Magic', 'Divine Powers', 'Necromancy', 'Blood Magic', 'Elemental Magic', 'Summoning',
      'Familiar', 'Magic Items', 'Alchemy', 'Sword & Sorcery', 'Superpowers', 'Mutants',
      'Psionics', 'Kaiju & Monsters', 'Dragons', 'Angels & Demons', 'Fae', 'Vampires',
      'Werewolves', 'Ghosts', 'Gods & Pantheons', 'Curses', 'Prophecy', 'Forbidden Knowledge',
    ],
  },
  {
    group: 'Tone & style',
    items: [
      'Dark', 'Gritty', 'Cozy', 'Wholesome', 'Comedy', 'Satire', 'Tragedy', 'Horror',
      'Psychological', 'Thriller', 'Slice of Life', 'Inspirational', 'Epic', 'Melodrama',
      'Feel-Good', 'Bittersweet', 'Suspense', 'Action Heavy', 'Romance Heavy', 'World Building Heavy',
    ],
  },
  {
    group: 'Themes & tropes',
    items: [
      'Found Family Themes', 'Identity & Belonging', 'Fate vs Free Will', 'Power & Corruption',
      'Loyalty', 'Sacrifice', 'Hope', 'Justice', 'Survival of the Fittest', 'Found Courage',
      'Music', 'Cooking & Food', 'Crafting', 'Sports', 'Politics', 'Economics & Trade',
      'Scheming', 'Criminal Underworld', 'Detective Work', 'Espionage', 'Rebellion', 'Exploration',
    ],
  },
  {
    group: 'Pacing & ending',
    items: [
      'Fast Paced', 'Slow Paced', 'Cliffhangers', 'Episodic', 'Serialized', 'Completed',
      'Happy Ending', 'Open Ending', 'Cliffhanger Ending', 'Dual Timeline', 'Epilogue-Rich',
    ],
  },
];

export const TAG_LABELS: string[] = Array.from(new Set(TAG_CATALOGUE.flatMap((g) => g.items)));

/* ────────────────────────────  GENRE BROWSING  ─────────────────────────────── */

export const GENRE_GROUP_ORDER = [
  'Fantasy', 'Science Fiction', 'Romance', 'Mystery & Thriller', 'Horror', 'Historical',
  'Adventure & Action', 'Contemporary & Literary', 'Young Adult & Children', 'Nonfiction',
  'Other Fiction',
];

/** Human label for a genre catalogue parent key. */
export function genreGroupLabel(parentKey: string): string {
  const entry = GENRE_GROUP_ORDER.find((g) => g.toLowerCase().replace(/[^a-z0-9]+/g, '-') === parentKey);
  return entry ?? parentKey.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Split a flat genre list into {group, items} buckets by parent for pickers. */
export function groupFlatGenres<T extends { parentKey?: string | null }>(
  flat: T[],
  toLabel: (g: T) => string,
): CatalogGroup[] {
  const buckets = new Map<string, string[]>();
  for (const g of flat) {
    const key = g.parentKey && g.parentKey.length ? g.parentKey : 'other-fiction';
    const list = buckets.get(key) ?? [];
    list.push(toLabel(g));
    buckets.set(key, list);
  }
  const order = GENRE_GROUP_ORDER.map((g) => g.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  return [...buckets.entries()]
    .sort((a, b) => {
      const ai = order.indexOf(a[0]);
      const bi = order.indexOf(b[0]);
      return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
    })
    .map(([key, items]) => ({ group: genreGroupLabel(key), items }));
}

/** Case-insensitive search over any group list; empty query returns everything. */
export function searchCatalog(groups: CatalogGroup[], query: string): CatalogGroup[] {
  const q = query.trim().toLowerCase();
  if (!q) return groups;
  return groups
    .map((g) => ({ ...g, items: g.items.filter((i) => i.toLowerCase().includes(q)) }))
    .filter((g) => g.items.length);
}
