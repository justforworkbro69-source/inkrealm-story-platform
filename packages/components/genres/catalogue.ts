/**
 * INKREALM central genre catalogue.
 *
 * Single source of truth for every genre surfaced by Readers, discovery, search,
 * story submission, Writer's Studio editing, recommendations, Guild Hall and
 * administration. The platform database mirrors this catalogue in the
 * `GenreCatalogue` table (admins can add, edit, merge and deactivate entries),
 * and the database wins at runtime whenever it has rows; this module is the
 * seed, the offline fallback and the legacy-value mapper.
 *
 * Values stored on stories are genre KEYS (stable, lowercase, kebab-case) plus,
 * for pre-catalogue stories, legacy free-text labels. `normaliseGenreKey`
 * resolves either form to a current catalogue key so filtering stays consistent
 * across old and new records.
 */

export type GenreParent = {
  key: string;
  name: string;
  description: string;
  children: { key: string; name: string }[];
};

/** The required catalogue: parent genre -> child genres (brief section 6). */
export const REQUIRED_GENRE_CATALOGUE: GenreParent[] = [
  {
    key: 'fantasy',
    name: 'Fantasy',
    description: 'Magic, imagined worlds and epic quests.',
    children: [
      { key: 'epic-fantasy', name: 'Epic Fantasy' },
      { key: 'high-fantasy', name: 'High Fantasy' },
      { key: 'dark-fantasy', name: 'Dark Fantasy' },
      { key: 'urban-fantasy', name: 'Urban Fantasy' },
      { key: 'cozy-fantasy', name: 'Cozy Fantasy' },
      { key: 'sword-and-sorcery', name: 'Sword and Sorcery' },
      { key: 'mythological', name: 'Mythological' },
      { key: 'fairy-tale', name: 'Fairy Tale' },
      { key: 'portal-fantasy', name: 'Portal Fantasy' },
      { key: 'progression-fantasy', name: 'Progression Fantasy' },
      { key: 'litrpg', name: 'LitRPG' },
      { key: 'isekai', name: 'Isekai' },
    ],
  },
  {
    key: 'eastern-fantasy-and-martial-arts',
    name: 'Eastern Fantasy and Martial Arts',
    description: 'Cultivation, wuxia and eastern-inspired fantasy.',
    children: [
      { key: 'wuxia', name: 'Wuxia' },
      { key: 'xianxia', name: 'Xianxia' },
      { key: 'xuanhuan', name: 'Xuanhuan' },
      { key: 'cultivation', name: 'Cultivation' },
      { key: 'martial-arts', name: 'Martial Arts' },
      { key: 'historical-martial-arts', name: 'Historical Martial Arts' },
    ],
  },
  {
    key: 'science-fiction',
    name: 'Science Fiction',
    description: 'Futures, machines and speculative science.',
    children: [
      { key: 'space-opera', name: 'Space Opera' },
      { key: 'cyberpunk', name: 'Cyberpunk' },
      { key: 'steampunk', name: 'Steampunk' },
      { key: 'biopunk', name: 'Biopunk' },
      { key: 'military-sci-fi', name: 'Military Science Fiction' },
      { key: 'hard-sci-fi', name: 'Hard Science Fiction' },
      { key: 'soft-sci-fi', name: 'Soft Science Fiction' },
      { key: 'time-travel', name: 'Time Travel' },
      { key: 'alternate-history', name: 'Alternate History' },
      { key: 'dystopian', name: 'Dystopian' },
      { key: 'post-apocalyptic', name: 'Post-Apocalyptic' },
    ],
  },
  {
    key: 'romance',
    name: 'Romance',
    description: 'Love stories across every setting.',
    children: [
      { key: 'contemporary-romance', name: 'Contemporary Romance' },
      { key: 'historical-romance', name: 'Historical Romance' },
      { key: 'fantasy-romance', name: 'Fantasy Romance' },
      { key: 'paranormal-romance', name: 'Paranormal Romance' },
      { key: 'romantic-comedy', name: 'Romantic Comedy' },
      { key: 'slow-burn', name: 'Slow Burn' },
      { key: 'young-adult-romance', name: 'Young Adult Romance' },
    ],
  },
  {
    key: 'mystery-and-suspense',
    name: 'Mystery and Suspense',
    description: 'Clues, crimes and page-turning tension.',
    children: [
      { key: 'mystery', name: 'Mystery' },
      { key: 'detective', name: 'Detective' },
      { key: 'crime', name: 'Crime' },
      { key: 'psychological-thriller', name: 'Psychological Thriller' },
      { key: 'suspense', name: 'Suspense' },
      { key: 'legal-thriller', name: 'Legal Thriller' },
      { key: 'political-thriller', name: 'Political Thriller' },
    ],
  },
  {
    key: 'horror-and-supernatural',
    name: 'Horror and Supernatural',
    description: 'Dread, ghosts and things beyond the veil.',
    children: [
      { key: 'gothic', name: 'Gothic' },
      { key: 'psychological-horror', name: 'Psychological Horror' },
      { key: 'supernatural', name: 'Supernatural' },
      { key: 'paranormal', name: 'Paranormal' },
      { key: 'ghost-stories', name: 'Ghost Stories' },
      { key: 'monster', name: 'Monster' },
      { key: 'dark-supernatural', name: 'Dark Supernatural' },
    ],
  },
  {
    key: 'action-and-adventure',
    name: 'Action and Adventure',
    description: 'High stakes, danger and journeys.',
    children: [
      { key: 'action', name: 'Action' },
      { key: 'adventure', name: 'Adventure' },
      { key: 'military-fiction', name: 'Military Fiction' },
      { key: 'survival', name: 'Survival' },
      { key: 'exploration', name: 'Exploration' },
      { key: 'treasure-hunting', name: 'Treasure Hunting' },
      { key: 'espionage', name: 'Espionage' },
    ],
  },
  {
    key: 'drama-and-general-fiction',
    name: 'Drama and General Fiction',
    description: 'Character-driven stories of ordinary and extraordinary lives.',
    children: [
      { key: 'contemporary-fiction', name: 'Contemporary Fiction' },
      { key: 'literary', name: 'Literary' },
      { key: 'slice-of-life', name: 'Slice of Life' },
      { key: 'coming-of-age', name: 'Coming of Age' },
      { key: 'family-drama', name: 'Family Drama' },
      { key: 'school-life', name: 'School Life' },
      { key: 'workplace', name: 'Workplace' },
      { key: 'social-drama', name: 'Social Drama' },
      { key: 'tragedy', name: 'Tragedy' },
      { key: 'comedy', name: 'Comedy' },
      { key: 'satire', name: 'Satire' },
    ],
  },
  {
    key: 'other',
    name: 'Other',
    description: 'Everything else, from fandom to short fiction.',
    children: [
      { key: 'historical-fiction', name: 'Historical Fiction' },
      { key: 'western', name: 'Western' },
      { key: 'sports-fiction', name: 'Sports Fiction' },
      { key: 'war-fiction', name: 'War Fiction' },
      { key: 'childrens', name: 'Children’s' },
      { key: 'young-adult', name: 'Young Adult' },
      { key: 'new-adult', name: 'New Adult' },
      { key: 'short-stories', name: 'Short Stories' },
      { key: 'anthology', name: 'Anthology' },
      { key: 'fan-fiction', name: 'Fan Fiction' },
    ],
  },
];

export type FlatGenre = {
  key: string;
  name: string;
  parentKey: string | null;
  parentName: string | null;
  order: number;
  /** Lower-cased lookup forms (label, key, legacy aliases). */
  aliases: string[];
  legacy?: boolean;
};

/** Turns a human label into a stable catalogue key. */
export function slugifyGenre(label: string): string {
  return String(label ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Legacy free-text genre values already present on INKREALM stories and the
 * essay-style choices the old submission form offered, mapped to catalogue
 * keys. Keys absent from this map still resolve through a normalised label
 * match, and unknown values stay usable (never destroyed) as custom keys.
 */
export const LEGACY_GENRE_ALIASES: Record<string, string> = {
  // Old submission choices and data duplicates
  'sci-fi': 'science-fiction',
  scifi: 'science-fiction',
  'science-fiction': 'science-fiction',
  lord: 'eastern-fantasy-and-martial-arts',
  system: 'litrpg',
  fanfiction: 'fan-fiction',
  'fan-fiction': 'fan-fiction',
  cultivation: 'cultivation',
  mystery: 'mystery',
  adventure: 'adventure',
  romance: 'romance',
  fantasy: 'fantasy',
  // Common variants seen in free-text entries
  'high fantasy': 'high-fantasy',
  'high-fantasy': 'high-fantasy',
  'epic fantasy': 'epic-fantasy',
  'epic-fantasy': 'epic-fantasy',
  'dark fantasy': 'dark-fantasy',
  'dark-fantasy': 'dark-fantasy',
  'urban fantasy': 'urban-fantasy',
  'urban-fantasy': 'urban-fantasy',
  'cozy fantasy': 'cozy-fantasy',
  'cosy fantasy': 'cozy-fantasy',
  'sword and sorcery': 'sword-and-sorcery',
  'sword & sorcery': 'sword-and-sorcery',
  mythology: 'mythological',
  'fairy tale': 'fairy-tale',
  fairytale: 'fairy-tale',
  portal: 'portal-fantasy',
  'portal fantasy': 'portal-fantasy',
  progression: 'progression-fantasy',
  'progression fantasy': 'progression-fantasy',
  litrpg: 'litrpg',
  'lit-rpg': 'litrpg',
  isekai: 'isekai',
  wuxia: 'wuxia',
  xianxia: 'xianxia',
  xuanhuan: 'xuanhuan',
  'martial arts': 'martial-arts',
  'eastern fantasy': 'eastern-fantasy-and-martial-arts',
  'space opera': 'space-opera',
  cyberpunk: 'cyberpunk',
  steampunk: 'steampunk',
  biopunk: 'biopunk',
  'military sci-fi': 'military-sci-fi',
  'military science fiction': 'military-sci-fi',
  'hard sci-fi': 'hard-sci-fi',
  'hard science fiction': 'hard-sci-fi',
  'soft sci-fi': 'soft-sci-fi',
  'soft science fiction': 'soft-sci-fi',
  'time travel': 'time-travel',
  'alternate history': 'alternate-history',
  dystopia: 'dystopian',
  'post apocalyptic': 'post-apocalyptic',
  'post-apocalypse': 'post-apocalyptic',
  'contemporary romance': 'contemporary-romance',
  'historical romance': 'historical-romance',
  'fantasy romance': 'fantasy-romance',
  'paranormal romance': 'paranormal-romance',
  'romantic comedy': 'romantic-comedy',
  romcom: 'romantic-comedy',
  'slow burn': 'slow-burn',
  'young adult romance': 'young-adult-romance',
  detective: 'detective',
  crime: 'crime',
  'psychological thriller': 'psychological-thriller',
  thriller: 'suspense',
  suspense: 'suspense',
  'legal thriller': 'legal-thriller',
  'political thriller': 'political-thriller',
  gothic: 'gothic',
  'psychological horror': 'psychological-horror',
  supernatural: 'supernatural',
  paranormal: 'paranormal',
  'ghost stories': 'ghost-stories',
  'ghost story': 'ghost-stories',
  monster: 'monster',
  'dark supernatural': 'dark-supernatural',
  action: 'action',
  'military fiction': 'military-fiction',
  survival: 'survival',
  exploration: 'exploration',
  'treasure hunting': 'treasure-hunting',
  espionage: 'espionage',
  'contemporary fiction': 'contemporary-fiction',
  contemporary: 'contemporary-fiction',
  literary: 'literary',
  'slice of life': 'slice-of-life',
  'coming of age': 'coming-of-age',
  'family drama': 'family-drama',
  'school life': 'school-life',
  workplace: 'workplace',
  'social drama': 'social-drama',
  tragedy: 'tragedy',
  comedy: 'comedy',
  satire: 'satire',
  'historical fiction': 'historical-fiction',
  historical: 'historical-fiction',
  western: 'western',
  'sports fiction': 'sports-fiction',
  sports: 'sports-fiction',
  'war fiction': 'war-fiction',
  war: 'war-fiction',
  children: 'childrens',
  "children's": 'childrens',
  kids: 'childrens',
  'young adult': 'young-adult',
  ya: 'young-adult',
  'new adult': 'new-adult',
  'short stories': 'short-stories',
  'short story': 'short-stories',
  shortstory: 'short-stories',
  anthology: 'anthology',
  'fan fiction': 'fan-fiction',
  fanfic: 'fan-fiction',
  other: 'other',
};

/** Flat catalogue derived from the required map plus legacy aliases. */
export function buildCatalogue(): FlatGenre[] {
  const flat: FlatGenre[] = [];
  let order = 0;
  for (const parent of REQUIRED_GENRE_CATALOGUE) {
    flat.push({
      key: parent.key,
      name: parent.name,
      parentKey: null,
      parentName: null,
      order: order++,
      aliases: [parent.key, parent.name.toLowerCase()],
    });
    for (const child of parent.children) {
      flat.push({
        key: child.key,
        name: child.name,
        parentKey: parent.key,
        parentName: parent.name,
        order: order++,
        aliases: [child.key, child.name.toLowerCase()],
      });
    }
  }
  return flat;
}

const byKey = new Map<string, FlatGenre>();
const byAlias = new Map<string, string>();
function indexCatalogue() {
  if (byKey.size) return;
  for (const g of buildCatalogue()) {
    byKey.set(g.key, g);
    byAlias.set(g.key, g.key);
    byAlias.set(g.name.toLowerCase(), g.key);
  }
  for (const [alias, target] of Object.entries(LEGACY_GENRE_ALIASES)) {
    const slug = slugifyGenre(alias);
    if (!byAlias.has(slug)) byAlias.set(slug, target);
  }
}

/**
 * Resolves any stored genre value (catalogue key, display label, or legacy
 * free text) to a catalogue key. Unknown values return their slug so the
 * caller can keep them as a custom genre rather than dropping data.
 */
export function normaliseGenreKey(value: string): string {
  indexCatalogue();
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const lower = raw.toLowerCase();
  if (byAlias.has(lower)) return byAlias.get(lower)!;
  const slug = slugifyGenre(raw);
  if (byAlias.has(slug)) return byAlias.get(slug)!;
  if (byKey.has(slug)) return slug;
  if (LEGACY_GENRE_ALIASES[slug]) return LEGACY_GENRE_ALIASES[slug];
  return slug;
}

/** Human display name for a stored genre value (catalogue name, else the raw text). */
export function genreDisplayName(value: string, catalogue?: FlatGenre[]): string {
  const key = normaliseGenreKey(value);
  const fromArg = catalogue?.find(g => g.key === key);
  if (fromArg && !fromArg.legacy) return fromArg.name;
  indexCatalogue();
  const known = byKey.get(key);
  if (known) return known.name;
  return String(value ?? '').trim() || key;
}

/**
 * Normalises a list of stored genres into deduplicated catalogue keys while
 * preserving the original order. Never drops unknown/custom entries.
 */
export function normaliseGenreList(values: readonly string[] | null | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of values ?? []) {
    const key = normaliseGenreKey(value);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

/**
 * Picks the primary genre: an explicitly chosen value when valid, else the
 * first genre in the list, else empty. Primary genre is always one of the
 * story's secondary genres.
 */
export function resolvePrimaryGenre(
  genres: readonly string[] | null | undefined,
  explicit?: string | null,
): string {
  const normalised = normaliseGenreList(genres);
  const picked = explicit ? normaliseGenreKey(explicit) : '';
  if (picked && normalised.includes(picked)) return picked;
  return normalised[0] ?? '';
}

/** True when the value is a catalogue genre (parent or child) currently in the required map. */
export function isKnownGenre(value: string): boolean {
  indexCatalogue();
  return byKey.has(normaliseGenreKey(value));
}

/** Parent genre key for a genre value, or null for a top-level/unknown genre. */
export function parentGenreKeyOf(value: string): string | null {
  indexCatalogue();
  return byKey.get(normaliseGenreKey(value))?.parentKey ?? null;
}

export const GENRE_ALIASES = LEGACY_GENRE_ALIASES;
export const GENRE_CATALOGUE = REQUIRED_GENRE_CATALOGUE;

/**
 * Returns the accepted stored forms for a genre filter: the value itself, and
 * when it is a parent genre, every child genre's key and label. Used so that
 * filtering by "Fantasy" also matches stories tagged with its children, and
 * filtering by a child also matches legacy label spellings.
 */
export function genreFilterForms(value: string): string[] {
  indexCatalogue();
  const key = normaliseGenreKey(value);
  if (!key) return [];
  const out = new Set<string>();
  const add = (g: FlatGenre) => {
    out.add(g.key);
    out.add(g.name);
    for (const alias of g.aliases) out.add(alias);
  };
  const self = byKey.get(key);
  if (self) add(self);
  // Children of this key
  for (const g of byKey.values()) {
    if (g.parentKey === key) add(g);
  }
  // Legacy aliases that map to this key or its children
  const childKeys = new Set([key, ...[...byKey.values()].filter(g => g.parentKey === key).map(g => g.key)]);
  for (const [alias, target] of Object.entries(LEGACY_GENRE_ALIASES)) {
    if (childKeys.has(target)) out.add(alias);
  }
  // If the value is a child, include its parent label as a fallback match
  if (self?.parentKey) {
    const parent = byKey.get(self.parentKey);
    if (parent) out.add(parent.name);
  }
  if (!out.size) out.add(String(value ?? '').trim());
  return [...out].filter(Boolean);
}
