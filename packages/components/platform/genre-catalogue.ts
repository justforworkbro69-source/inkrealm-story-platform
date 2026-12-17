/**
 * INKREALM central genre catalogue — shared by both apps and the server layer.
 *
 * The database `GenreCatalogue` table is the live catalogue (admins can add,
 * rename, merge and deactivate entries). These helpers resolve stored story
 * genre values (catalogue keys, labels or legacy free text) against the live
 * catalogue with the built-in required map as fallback, so Readers, search,
 * filtering, submission, Studio, recommendations, Guild Hall and admin all
 * agree on the same genres — without a database read on every keystroke.
 */
import {
  GENRE_CATALOGUE,
  LEGACY_GENRE_ALIASES,
  buildCatalogue,
  genreDisplayName,
  genreFilterForms,
  isKnownGenre,
  normaliseGenreKey,
  normaliseGenreList,
  parentGenreKeyOf,
  resolvePrimaryGenre,
  slugifyGenre,
  type FlatGenre,
  type GenreParent,
} from '../genres/catalogue';

export {
  GENRE_CATALOGUE,
  LEGACY_GENRE_ALIASES,
  buildCatalogue,
  genreDisplayName,
  genreFilterForms,
  isKnownGenre,
  normaliseGenreKey,
  normaliseGenreList,
  parentGenreKeyOf,
  resolvePrimaryGenre,
  slugifyGenre,
};
export type { FlatGenre, GenreParent };

export type CatalogueRow = {
  id?: string;
  genreKey?: string | null;
  genreName?: string | null;
  parentGenreKey?: string | null;
  genreAliases?: string | null;
  genreDescription?: string | null;
  genreStatus?: string | null;
  genreOrder?: number | null;
  mergedIntoKey?: string | null;
};

/**
 * Turns live `GenreCatalogue` rows into the flat catalogue shape. Inactive or
 * merged rows are omitted from selection but remain resolvable by alias so
 * existing stories keep a sensible display name.
 */
export function catalogueFromRows(rows: readonly CatalogueRow[] | null | undefined): FlatGenre[] {
  const usable = (rows ?? []).filter(r => Boolean(r.genreKey));
  if (!usable.length) return buildCatalogue();
  const active = usable.filter(r => (r.genreStatus ?? 'Active') === 'Active' && !r.mergedIntoKey);
  if (!active.length) return buildCatalogue();
  const nameByKey = new Map<string, string>();
  for (const r of active) nameByKey.set(String(r.genreKey), String(r.genreName || r.genreKey));
  const out: FlatGenre[] = [];
  const sorted = active.slice().sort((a, b) => Number(a.genreOrder ?? 0) - Number(b.genreOrder ?? 0));
  for (const r of sorted) {
    const key = String(r.genreKey);
    const parentKey = r.parentGenreKey ? String(r.parentGenreKey) : null;
    const aliases = [key, String(r.genreName || key).toLowerCase()];
    for (const alias of String(r.genreAliases ?? '').split(/[,\n;|]+/)) {
      const a = alias.trim().toLowerCase();
      if (a) aliases.push(a);
    }
    out.push({
      key,
      name: nameByKey.get(key) || key,
      parentKey: parentKey && nameByKey.has(parentKey) ? parentKey : null,
      parentName: parentKey && nameByKey.has(parentKey) ? nameByKey.get(parentKey)! : null,
      order: Number(r.genreOrder ?? out.length),
      aliases,
    });
  }
  return out;
}

/**
 * Resolves a stored genre value against a live catalogue first, then the
 * built-in map. Unknown values return their slug and stay selectable as custom
 * values rather than being dropped.
 */
export function resolveGenreKey(value: string, catalogue: readonly FlatGenre[]): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const lower = raw.toLowerCase();
  for (const g of catalogue) {
    if (g.key === lower || g.name.toLowerCase() === lower || g.aliases.includes(lower)) return g.key;
  }
  const slug = slugifyGenre(raw);
  for (const g of catalogue) {
    if (g.key === slug || g.aliases.includes(slug)) return g.key;
  }
  return normaliseGenreKey(raw);
}

export function genreNameFrom(value: string, catalogue: readonly FlatGenre[]): string {
  const key = resolveGenreKey(value, catalogue);
  const found = catalogue.find(g => g.key === key);
  if (found) return found.name;
  return genreDisplayName(value, catalogue as FlatGenre[]);
}

/**
 * Maps a story's stored genres onto the live catalogue and returns
 * `{ genres, primaryGenre }`. Unknown legacy values are kept as custom keys so
 * no existing assignment is ever lost.
 */
export function mapStoryGenres(
  genres: readonly string[] | null | undefined,
  primaryGenre: string | null | undefined,
  catalogue: readonly FlatGenre[],
): { genres: string[]; primaryGenre: string } {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of genres ?? []) {
    const key = resolveGenreKey(value, catalogue);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  const picked = primaryGenre ? resolveGenreKey(primaryGenre, catalogue) : '';
  return { genres: out, primaryGenre: picked && out.includes(picked) ? picked : out[0] ?? '' };
}
