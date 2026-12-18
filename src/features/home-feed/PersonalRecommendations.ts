import type { Book } from '../../types/book';
import type { HomeBookSection, ReadingPreferences, HomeBookItem } from './types';
import { ReadingPreferencesService } from './ReadingPreferencesService';
import { buildDiscoveryProfile, selectDiscovery, discoveryGenre, type DiscoveryProfile } from './DiscoveryProfile';
import { loadSubjectCandidates, loadAuthorCandidates, usablePool, subjectPoolKey, authorPoolKey, type DiscoveryLoad } from './DiscoveryCandidates';
import { discoveryDay } from './DiscoveryIdentity';
export interface RecommendationLoad extends DiscoveryLoad {
    readingIds?: readonly number[];
    recent?: readonly string[];
    limit?: number;
}
export class PersonalRecommendations {
    static buildUserProfile(books: Book[], preferences?: ReadingPreferences, readingIds: readonly number[] = [], now = Date.now()) {
        return buildDiscoveryProfile(books, preferences ?? ReadingPreferencesService.getPreferences(), readingIds, now);
    }
    static plan(profile: DiscoveryProfile, now: number) {
        const genres = profile.interests.slice(0, 4), authors = profile.authors.slice(0, 3), day = discoveryDay(now);
        return { genres: genres.length ? [genres[day % genres.length], ...(genres.length > 1 ? [genres[(day + 1) % genres.length]] : [])] : [], author: authors[day % authors.length]?.name };
    }
    static arrange(items: HomeBookItem[], profile: DiscoveryProfile, limit: number) {
        if (limit <= 5)
            return items.slice(0, limit);
        const primary = (item: HomeBookItem) => profile.interests.find(g => item.generos?.some(value => discoveryGenre(value).key === g.key))?.key ?? 'author';
        let explorationCount = 0;
        const first = items.slice(0, 5), represented = new Set(first.map(primary)), selected = new Set(first.map(i => i.id));
        // A small exploration share deepens other demonstrated interests; leading relevance stays intact.
        const exploration = items.filter(item => { const key = primary(item); if (explorationCount >= 2 || represented.has(key) || selected.has(item.id))
            return false; represented.add(key); selected.add(item.id); explorationCount++; return true; }).slice(0, 2);
        return [...first, ...exploration, ...items.filter(i => !selected.has(i.id))].slice(0, limit);
    }
    static section(items: HomeBookItem[], books: Book[], prefs: ReadingPreferences, profile: DiscoveryProfile, options: RecommendationLoad = {}, fetchedAt?: number): HomeBookSection {
        const now = options.now ?? Date.now();
        const selected = prefs.enableRecommendations ? this.arrange(selectDiscovery(items, profile, prefs, books, now, options.recent, 60), profile, options.limit ?? 10).map(item => ({ ...item, rankPosition: undefined, reason: 'Afinidade com seus gêneros e autores' })) : [];
        return { id: 'section_recommended', type: 'recommended', title: 'Recomendados para você', subtitle: 'Descobertas personalizadas com base em seu perfil de leitura',
            source: 'Algoritmo de Afinidade MinhaEstante', books: selected, state: selected.length ? 'ready' : 'empty', canViewAll: selected.length > 0, lastUpdated: fetchedAt, isCached: !!fetchedAt && fetchedAt < now };
    }
    static cached(books: Book[], preferences: ReadingPreferences, options: RecommendationLoad = {}) {
        const now = options.now ?? Date.now(), profile = this.buildUserProfile(books, preferences, options.readingIds, now), plan = this.plan(profile, now);
        const pools = [...plan.genres.map(g => usablePool(subjectPoolKey(g), now)), ...(plan.author ? [usablePool(authorPoolKey(plan.author), now)] : [])].filter(p => p != null);
        return this.section(pools.flatMap(p => p.items), books, preferences, profile, options, pools.length ? Math.min(...pools.map(p => p.fetchedAt)) : undefined);
    }
    static async getRecommendedSection(books: Book[], preferences?: ReadingPreferences, signal?: AbortSignal, options: RecommendationLoad = {}): Promise<HomeBookSection> {
        const prefs = preferences ?? ReadingPreferencesService.getPreferences(), now = options.now ?? Date.now();
        const profile = this.buildUserProfile(books, prefs, options.readingIds, now), plan = this.plan(profile, now);
        if (!prefs.enableRecommendations)
            return this.section([], books, prefs, profile, options);
        const loaded = await Promise.allSettled([...plan.genres.map(g => loadSubjectCandidates(g, { ...options, signal })), ...(plan.author ? [loadAuthorCandidates(plan.author, { ...options, signal })] : [])]);
        const pools = loaded.flatMap(r => r.status === 'fulfilled' ? [r.value] : []);
        return this.section(pools.flatMap(p => p.items), books, prefs, profile, options, pools.some(p => p.items.length) ? Math.min(...pools.filter(p => p.items.length).map(p => p.fetchedAt)) : undefined);
    }
}
