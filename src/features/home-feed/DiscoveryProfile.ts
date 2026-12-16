import type { Book } from '../../types/book';
import type { ReadingPreferences, HomeBookItem } from './types';
import { GENRE_MAPPINGS } from './BookGenreNormalizer';
import { normalizeDiscoveryText, discoveryHash, discoveryDay, discoveryKeys, uniqueDiscovery } from './DiscoveryIdentity';
// Only translation/synonym equivalences. Subtopics (ethics, physics, architecture) stay distinct.
const synonyms: Record<string, string> = {
    'ficcao cientifica': 'science_fiction', 'science fiction': 'science_fiction', 'sci fi': 'science_fiction', 'scifi': 'science_fiction',
    filosofia: 'philosophy', philosophy: 'philosophy', psicologia: 'psychology', psychology: 'psychology',
    historia: 'history', history: 'history', fantasia: 'fantasy', fantasy: 'fantasy',
    'literatura classica': 'classic_literature', 'classic literature': 'classic_literature', classicos: 'classic_literature', classics: 'classic_literature',
    poesia: 'poetry', poetry: 'poetry', biografia: 'biography', biography: 'biography',
    sociologia: 'sociology', sociology: 'sociology', tecnologia: 'technology', technology: 'technology',
    ciencia: 'science', science: 'science', romance: 'romance', terror: 'horror', horror: 'horror',
};
export interface DiscoveryInterest {
    key: string;
    name: string;
    weight: number;
}
export interface DiscoveryProfile {
    interests: DiscoveryInterest[];
    authors: {
        name: string;
        weight: number;
    }[];
    genreWeights: Record<string, number>;
    authorWeights: Record<string, number>;
    topGenres: string[];
    topAuthors: string[];
    signature: string;
}
export function discoveryGenre(value: string): {
    key: string;
    name: string;
} {
    const norm = normalizeDiscoveryText(value);
    const exact = GENRE_MAPPINGS.find(m => normalizeDiscoveryText(m.googleBooksCategory) === norm || normalizeDiscoveryText(m.displayNamePt) === norm);
    const key = synonyms[norm] ?? exact?.openLibrarySubject ?? norm.replace(/ /g, '_');
    const known = GENRE_MAPPINGS.find(m => m.openLibrarySubject === key);
    return { key, name: known?.displayNamePt ?? value.trim() };
}
export function buildDiscoveryProfile(books: Book[], prefs: ReadingPreferences, readingIds: readonly number[] = [], now = Date.now()): DiscoveryProfile {
    const weights: Record<string, number> = {}, names: Record<string, string> = {}, authorWeights: Record<string, number> = {}, authorNames: Record<string, string> = {};
    const avoid = new Set(prefs.avoidGenres.map(g => discoveryGenre(g).key));
    const favorites = new Set(prefs.favoriteGenres.map(g => discoveryGenre(g).key));
    const reading = new Set(readingIds), year = new Date(now).getFullYear();
    for (const b of books) {
        let weight = reading.has(b.id) ? 1.8 : b.status_leitura === 'lido' ? 1.5 : b.status_leitura === 'quero_ler' ? 1.1 : 0.65;
        if (typeof b.nota === 'number')
            weight *= b.nota >= 9 ? 2.2 : b.nota >= 7 ? 1.6 : b.nota <= 4 ? 0.25 : 1;
        if (b.status_leitura === 'lido' && b.anoLeitura && b.anoLeitura <= year && year - b.anoLeitura <= 2)
            weight *= 1.25;
        const genres = new Map(b.generos.map(g => { const genre = discoveryGenre(g); return [genre.key, genre] as const; }));
        for (const { key, name } of genres.values())
            if (key && !avoid.has(key)) {
                weights[key] = (weights[key] ?? 0) + weight / Math.sqrt(genres.size);
                names[key] = name;
            }
        for (const name of new Set(b.autores.map(a => a.trim()).filter(Boolean))) {
            const key = normalizeDiscoveryText(name);
            authorWeights[key] = (authorWeights[key] ?? 0) + weight;
            authorNames[key] = name;
        }
    }
    for (const key of Object.keys(weights))
        if (favorites.has(key))
            weights[key] += 3;
    const interests = Object.entries(weights).filter(([, w]) => w >= 0.1).map(([key, weight]) => ({ key, name: names[key], weight })).sort((a, b) => b.weight - a.weight || a.key.localeCompare(b.key));
    const authors = Object.entries(authorWeights).filter(([, w]) => w >= 0.5).map(([key, weight]) => ({ name: authorNames[key], weight })).sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));
    // Keep names/metadata local. Signatures include identities and removals, never physical possession.
    const identity = books.map(b => [b.uuid ?? b.id, b.origem, b.idExterno, b.titulo, b.isbn13, b.isbn10, b.status_leitura, b.nota, b.anoLeitura, [...b.generos].sort(), [...b.autores].sort()]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    const signature = discoveryHash(JSON.stringify([identity, prefs.favoriteGenres, prefs.avoidGenres, prefs.preferredLanguages, prefs.fictionPreference, prefs.enableRecommendations, [...readingIds].sort()])).toString(16);
    return { interests, authors, genreWeights: weights, authorWeights, topGenres: interests.map(g => g.name.toLowerCase()), topAuthors: authors.map(a => a.name), signature };
}
export function pickDiscoveryInterest(profile: DiscoveryProfile, now: number, previous?: string): DiscoveryInterest | undefined {
    const eligible = profile.interests.slice(0, 8);
    if (!eligible.length)
        return undefined;
    let index = discoveryDay(now) % eligible.length;
    if (eligible.length > 1 && eligible[index].key === previous)
        index = (index + 1) % eligible.length;
    return eligible[index];
}
export function candidateAffinity(item: HomeBookItem, profile: DiscoveryProfile, prefs: ReadingPreferences): number {
    const genres = (item.generos ?? item.searchResult?.generos ?? []).map(g => discoveryGenre(g).key);
    if (prefs.avoidGenres.some(g => genres.includes(discoveryGenre(g).key)))
        return 0;
    const genreScore = Math.max(0, ...genres.map(g => profile.genreWeights[g] ?? 0));
    const authorScore = Math.max(0, ...item.autores.map(a => profile.authorWeights[normalizeDiscoveryText(a)] ?? 0));
    const language = item.searchResult?.idioma?.toLowerCase();
    const languageMatch = language && prefs.preferredLanguages.some(l => l === language || (l === 'pt' && language === 'por') || (l === 'en' && language === 'eng') || (l === 'es' && language === 'spa'));
    return genreScore * 3 + authorScore * 2 + (genreScore || authorScore ? languageMatch ? 0.25 : 0 : 0);
}
/** Relevance establishes tiers; history and daily order diversify only inside comparable tiers. */
export function selectDiscovery(items: HomeBookItem[], profile: DiscoveryProfile, prefs: ReadingPreferences, books: Book[], now: number, recent: readonly string[] = [], limit = 30) {
    const excluded = books.flatMap(discoveryKeys), seen = new Set(recent), day = discoveryDay(now);
    return uniqueDiscovery(items, excluded).map(item => ({ item, score: candidateAffinity(item, profile, prefs) })).filter(c => c.score > 0)
        .sort((a, b) => Math.floor(b.score / 3) - Math.floor(a.score / 3)
        || Number(discoveryKeys(a.item).some(k => seen.has(k))) - Number(discoveryKeys(b.item).some(k => seen.has(k)))
        || discoveryHash(`${day}:${a.item.id}`) - discoveryHash(`${day}:${b.item.id}`))
        .slice(0, limit).map(c => c.item);
}
export function queryCategory(interest: DiscoveryInterest) {
    // The general search normalizer intentionally groups related subtopics. Discovery must
    // preserve this proven interest rather than widen an unavailable subject to a broad field.
    return GENRE_MAPPINGS.find(mapping => mapping.openLibrarySubject === interest.key)?.googleBooksCategory ?? interest.name;
}
