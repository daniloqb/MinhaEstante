import type { Book } from '../../types/book';
import type { HomeBookSection, ReadingPreferences } from './types';
import { ReadingPreferencesService } from './ReadingPreferencesService';
import { buildDiscoveryProfile, pickDiscoveryInterest, selectDiscovery, type DiscoveryInterest } from './DiscoveryProfile';
import { loadSubjectCandidates, usablePool, subjectPoolKey, type CandidatePool } from './DiscoveryCandidates';
import type { RecommendationLoad } from './PersonalRecommendations';
export interface GenreLoad extends RecommendationLoad {
    interest?: DiscoveryInterest;
}
export class GenreRecommendations {
    static pickStableGenre(books: Book[], preferences?: ReadingPreferences, now = Date.now()): string {
        const profile = buildDiscoveryProfile(books, preferences ?? ReadingPreferencesService.getPreferences(), [], now);
        return pickDiscoveryInterest(profile, now)?.name ?? '';
    }
    static section(pool: CandidatePool | undefined, books: Book[], prefs: ReadingPreferences, options: GenreLoad = {}): HomeBookSection {
        const now = options.now ?? Date.now(), profile = buildDiscoveryProfile(books, prefs, options.readingIds, now);
        const interest = options.interest ?? pickDiscoveryInterest(profile, now);
        const selected = interest ? selectDiscovery(pool?.items ?? [], profile, prefs, books, now, options.recent, options.limit ?? 10).map(item => ({ ...item, rankPosition: undefined, reason: `Destaque no gênero ${interest.name}` })) : [];
        return { id: 'section_genre', type: 'genre', title: interest ? `Porque você gosta de ${interest.name}` : 'Porque você gosta deste gênero',
            subtitle: interest ? `Seleção de obras de ${interest.name}` : undefined, source: interest ? `${pool?.items.some(i => i.searchResult?.origem === 'google') ? 'Google Books' : 'Open Library'} (${interest.name})` : undefined,
            genre: interest?.name, books: selected, state: selected.length ? 'ready' : 'empty', canViewAll: selected.length > 0, lastUpdated: pool?.fetchedAt || undefined, isCached: !!pool && pool.fetchedAt < now };
    }
    static cached(books: Book[], prefs: ReadingPreferences, options: GenreLoad = {}) {
        const interest = options.interest ?? pickDiscoveryInterest(buildDiscoveryProfile(books, prefs, options.readingIds, options.now), options.now ?? Date.now());
        return this.section(interest ? usablePool(subjectPoolKey(interest), options.now) : undefined, books, prefs, { ...options, interest });
    }
    static async getGenreSection(books: Book[], preferences?: ReadingPreferences, signal?: AbortSignal, options: GenreLoad = {}): Promise<HomeBookSection> {
        const prefs = preferences ?? ReadingPreferencesService.getPreferences(), now = options.now ?? Date.now();
        const interest = options.interest ?? pickDiscoveryInterest(buildDiscoveryProfile(books, prefs, options.readingIds, now), now);
        return this.section(interest ? await loadSubjectCandidates(interest, { ...options, signal }) : undefined, books, prefs, { ...options, interest });
    }
}
