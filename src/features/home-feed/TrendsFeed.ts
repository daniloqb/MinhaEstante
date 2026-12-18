import type { HomeBookSection } from './types';
import { loadCandidatePool, usablePool, openLibraryItems, enrichTrendMetadata, type DiscoveryLoad, type CandidatePool } from './DiscoveryCandidates';
import { HomeDiscoveryHttp } from './HomeDiscoveryHttp';
import { discoveryDay, discoveryHash, discoveryKeys, uniqueDiscovery } from './DiscoveryIdentity';
export interface TrendLoad extends DiscoveryLoad {
    recent?: readonly string[];
    limit?: number;
}
export class TrendsFeed {
    static readonly poolKey = 'dynamic-v3-trending';
    static async candidates(options: DiscoveryLoad = {}): Promise<CandidatePool> {
        return loadCandidatePool(this.poolKey, async (signal) => {
            for (const period of ['daily', 'weekly'] as const) {
                try {
                    const data = await HomeDiscoveryHttp.json(`https://openlibrary.org/trending/${period}.json?limit=40`, signal);
                    if (data?.days != null && data.days !== (period === 'daily' ? 1 : 7))
                        continue;
                    const items = openLibraryItems(data?.works);
                    if (items.length)
                        return { items: await enrichTrendMetadata(items, signal), period };
                }
                catch (error) {
                    if (signal?.aborted)
                        throw error;
                }
            }
            return { items: [] };
        }, options);
    }
    static section(pool: CandidatePool | undefined, options: TrendLoad = {}): HomeBookSection {
        const now = options.now ?? Date.now(), recent = new Set(options.recent ?? []), limit = options.limit ?? 10, day = discoveryDay(now);
        const candidates = uniqueDiscovery(pool?.items ?? []);
        // Keep leading ranks; diversify the remaining places only among source-confirmed trends.
        const leading = candidates.slice(0, Math.min(3, limit));
        const remaining = candidates.slice(leading.length).map(item => ({ item, score: 1 / ((item.rankPosition ?? 40) + 5)
                - (discoveryKeys(item).some(k => recent.has(k)) ? 0.08 : 0) + (discoveryHash(`${day}:${item.id}`) % 1000) / 25000 }));
        remaining.sort((a, b) => b.score - a.score);
        const selected = [...leading, ...remaining.slice(0, Math.max(0, limit - leading.length)).map(c => c.item)].sort((a, b) => (a.rankPosition ?? 40) - (b.rankPosition ?? 40));
        const period = pool?.period ?? 'daily', reference = period === 'daily' ? 'Tendências Diárias' : 'Tendências Semanais';
        return { id: 'section_trending', type: 'trending', title: 'Em alta entre leitores',
            subtitle: 'Interesse recente na comunidade internacional Open Library', source: 'Open Library Community Trends',
            referenceDate: pool?.fetchedAt ? `${reference} · ${new Date(pool.fetchedAt).toISOString().slice(0, 10)}` : reference,
            books: selected.map(item => ({ ...item, reason: `#${item.rankPosition} na Open Library · ${period === 'daily' ? 'dia' : 'semana'}` })),
            state: selected.length ? 'ready' : 'empty', canViewAll: selected.length > 0, lastUpdated: pool?.fetchedAt || undefined,
            isCached: !!pool && pool.fetchedAt < now,
            discoveryContext: { source: 'home', mode: 'trending', title: 'Em alta entre leitores', sourceName: 'Open Library Trends', type: 'trending', referenceDate: reference, searchTerm: 'trending' } };
    }
    static cached(options: TrendLoad = {}) { return this.section(usablePool(this.poolKey, options.now), options); }
    static async getTrendingSection(signal?: AbortSignal, options: TrendLoad = {}) {
        return this.section(await this.candidates({ ...options, signal: signal ?? options.signal }), options);
    }
}
