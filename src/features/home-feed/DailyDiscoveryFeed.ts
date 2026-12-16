import type { Book } from '../../types/book';
import type { HomeBookSection, ReadingPreferences } from './types';
import { HomeFeedCache } from './HomeFeedCache';
import { TrendsFeed } from './TrendsFeed';
import { PersonalRecommendations, type RecommendationLoad } from './PersonalRecommendations';
import { GenreRecommendations } from './GenreRecommendations';
import { buildDiscoveryProfile, pickDiscoveryInterest } from './DiscoveryProfile';
import { discoveryDay, discoveryKeys, uniqueDiscovery } from './DiscoveryIdentity';
import { DISCOVERY_RETENTION, DISCOVERY_TTL } from './DiscoveryCandidates';
import { activeCatalogId } from '../../services/library/activeCatalog';
interface History {
    day: number;
    keys: string[];
    theme?: string;
}
interface Snapshot {
    version: 3;
    signature: string;
    day: number;
    checkedAt: number;
    sections: HomeBookSection[];
    history: History[];
    retryAt?: number;
    nextCheckAt?: number;
    theme?: string;
}
export interface DailyDiscoveryLoad extends RecommendationLoad {
    catalogId?: string;
}
const types = new Set(['trending', 'genre', 'recommended']);
/** Existing Home cache + feeds, coordinated as one daily snapshot to avoid order-dependent duplicates. */
export class DailyDiscoveryFeed {
    private static key(options: DailyDiscoveryLoad) { return 'dynamic-v3-snapshot-' + (options.catalogId ?? activeCatalogId()); }
    private static snapshot(options: DailyDiscoveryLoad): Snapshot | undefined {
        const value = HomeFeedCache.get<Snapshot>(this.key(options))?.section;
        if (value?.version !== 3 || !Array.isArray(value.sections) || !Array.isArray(value.history)) return undefined;
        const now = options.now ?? Date.now();
        return { ...value, sections: value.sections.map(section => section.lastUpdated && now - section.lastUpdated <= DISCOVERY_RETENTION
            ? section : { ...section, books: [], state: 'empty' }) };
    }
    static cached(books: Book[], prefs: ReadingPreferences, options: DailyDiscoveryLoad = {}): HomeBookSection[] {
        const now = options.now ?? Date.now(), profile = buildDiscoveryProfile(books, prefs, options.readingIds, now), snapshot = this.snapshot(options);
        if (snapshot && snapshot.signature === profile.signature && now - snapshot.checkedAt <= DISCOVERY_RETENTION)
            return snapshot.sections.map(s => ({ ...s, books: s.lastUpdated && now - s.lastUpdated <= DISCOVERY_RETENTION ? s.books : [], isCached: true }));
        const interest = pickDiscoveryInterest(profile, now);
        const used = new Set<string>();
        const sections = [TrendsFeed.cached(options), GenreRecommendations.cached(books, prefs, { ...options, interest, limit: 40 }), PersonalRecommendations.cached(books, prefs, { ...options, limit: 40 })].map(section => {
            const unique = uniqueDiscovery(section.books, used);
            const items = section.type === 'recommended' ? PersonalRecommendations.arrange(unique, profile, 10) : unique.slice(0, 10);
            items.flatMap(discoveryKeys).forEach(k => used.add(k));
            return { ...section, books: items, isCached: true };
        });
        return sections.some(s => s.books.length) ? sections : [];
    }
    static async load(books: Book[], prefs: ReadingPreferences, options: DailyDiscoveryLoad = {}): Promise<HomeBookSection[]> {
        if (options.signal?.aborted)
            throw new DOMException('Aborted', 'AbortError');
        // A finite shared job belongs to the catalog captured at entry. Subscribers cancel publication,
        // not the cache work another mounted Home may already be awaiting.
        options = { ...options, catalogId: options.catalogId ?? activeCatalogId(), signal: undefined };
        const now = options.now ?? Date.now(), day = discoveryDay(now), profile = buildDiscoveryProfile(books, prefs, options.readingIds, now);
        const snapshot = this.snapshot(options), sameProfile = snapshot?.signature === profile.signature;
        const history = (snapshot?.history ?? []).filter(h => h.day >= day - 7 && h.day <= day).slice(-7);
        if (sameProfile && snapshot.day === day && now < (snapshot.nextCheckAt ?? snapshot.retryAt ?? snapshot.checkedAt + DISCOVERY_TTL))
            return snapshot.sections.map(s => ({ ...s, isCached: true }));
        const flightKey = this.key(options) + ':' + profile.signature + ':' + day;
        const existing = HomeFeedCache.getInFlight<HomeBookSection[]>(flightKey);
        if (existing)
            return existing;
        return HomeFeedCache.setInFlight(flightKey, (async () => {
            const previous = history.find(h => h.day === day - 1)?.theme;
            const interest = pickDiscoveryInterest(profile, now, previous), recent = history.filter(h => h.day < day).flatMap(h => h.keys);
            const opts = { ...options, now, recent, limit: 40 };
            const results = await Promise.all([
                TrendsFeed.getTrendingSection(options.signal, { ...opts, limit: 10 }),
                GenreRecommendations.getGenreSection(books, prefs, options.signal, { ...opts, interest }),
                PersonalRecommendations.getRecommendedSection(books, prefs, options.signal, opts),
            ]);
            // Same-day refresh may update candidate pools, but leaves the already committed presentation stable.
            if (sameProfile && snapshot.day === day) {
                const used = new Set(snapshot.sections.flatMap(s => s.books.flatMap(discoveryKeys)));
                snapshot.sections = snapshot.sections.map((section, index) => {
                    if (section.books.length)
                        return section;
                    const items = uniqueDiscovery(results[index].books, used).slice(0, 10);
                    items.flatMap(discoveryKeys).forEach(k => used.add(k));
                    return { ...results[index], books: items, state: items.length ? 'ready' : 'empty' };
                });
                snapshot.checkedAt = now;
                snapshot.nextCheckAt = this.nextCheckAt(results, now);
                snapshot.retryAt = this.retryAt(snapshot.sections, !!interest, prefs.enableRecommendations && (profile.interests.length > 0 || profile.authors.length > 0), now);
                const today = snapshot.history.find(h => h.day === day);
                if (today)
                    today.keys = snapshot.sections.flatMap(s => s.books.flatMap(discoveryKeys)).slice(0, 120);
                HomeFeedCache.set(this.key(options), snapshot, DISCOVERY_TTL, undefined, now);
                return snapshot.sections;
            }
            const used = new Set<string>();
            const sections: HomeBookSection[] = results.map(section => {
                const unique = uniqueDiscovery(section.books, used);
                const items = section.type === 'recommended' ? PersonalRecommendations.arrange(unique, profile, 10) : unique.slice(0, 10);
                items.flatMap(discoveryKeys).forEach(k => used.add(k));
                return { ...section, books: items, state: items.length ? 'ready' as const : 'empty' as const, canViewAll: items.length > 0 };
            });
            // Never replace useful offline recommendations with emptiness caused solely by a failed source.
            for (let i = 0; i < sections.length; i++)
                if (!sections[i].books.length && sameProfile) {
                    const previousSection = snapshot.sections.find(s => s.type === sections[i].type);
                    const validTheme = sections[i].type !== 'genre' || snapshot.theme === interest?.key;
                    if (previousSection && validTheme && now - (previousSection.lastUpdated ?? 0) <= DISCOVERY_RETENTION) {
                        const items = uniqueDiscovery(previousSection.books, used).slice(0, 10);
                        items.flatMap(discoveryKeys).forEach(k => used.add(k));
                        if (items.length)
                            sections[i] = { ...previousSection, books: items, isCached: true };
                    }
                }
            const nextHistory = [...history.filter(h => h.day !== day), { day, theme: interest?.key, keys: [...used].slice(0, 120) }].slice(-7);
            const next: Snapshot = { version: 3, signature: profile.signature, day, checkedAt: now, sections, history: nextHistory, nextCheckAt: this.nextCheckAt(results, now), retryAt: this.retryAt(sections, !!interest, prefs.enableRecommendations && (profile.interests.length > 0 || profile.authors.length > 0), now), theme: interest?.key };
            HomeFeedCache.set(this.key(options), next, DISCOVERY_TTL, undefined, now);
            HomeFeedCache.trimFamily('dynamic-v3-', 32);
            return sections;
        })());
    }
    private static nextCheckAt(sections: HomeBookSection[], now: number) {
        const dates = sections.filter(s => s.books.length).map(s => (s.lastUpdated ?? now) + DISCOVERY_TTL);
        if (sections.some(s => !s.books.length))
            dates.push(now + 1800000);
        return Math.max(now + 1800000, dates.length ? Math.min(...dates) : now + 1800000);
    }
    private static retryAt(sections: HomeBookSection[], hasTheme: boolean, hasProfile: boolean, now: number) {
        return sections.some(s => !s.books.length && (s.type === 'trending' || (s.type === 'genre' && hasTheme) || (s.type === 'recommended' && hasProfile))) ? now + 1800000 : undefined;
    }
    static merge(current: HomeBookSection[], discovery: HomeBookSection[]) {
        return [...current.filter(s => !types.has(s.type)), ...discovery];
    }
}
