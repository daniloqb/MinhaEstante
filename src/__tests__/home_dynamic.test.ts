import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { GoogleBooksProvider } from '../features/book-discovery/providers/GoogleBooksProvider';
import { ReadingPreferencesService } from '../features/home-feed/ReadingPreferencesService';
import { HomeFeedCache } from '../features/home-feed/HomeFeedCache';
import { HomeDiscoveryHttp, DiscoveryRequestError } from '../features/home-feed/HomeDiscoveryHttp';
import { TrendsFeed } from '../features/home-feed/TrendsFeed';
import { PersonalRecommendations } from '../features/home-feed/PersonalRecommendations';
import { GenreRecommendations } from '../features/home-feed/GenreRecommendations';
import { DailyDiscoveryFeed } from '../features/home-feed/DailyDiscoveryFeed';
import { buildDiscoveryProfile, pickDiscoveryInterest, discoveryGenre, selectDiscovery, queryCategory } from '../features/home-feed/DiscoveryProfile';
import { DISCOVERY_TTL, loadSubjectCandidates, loadCandidatePool, usablePool } from '../features/home-feed/DiscoveryCandidates';
import { discoveryKeys, uniqueDiscovery } from '../features/home-feed/DiscoveryIdentity';
import type { Book } from '../types/book';
import type { HomeBookItem, ReadingPreferences, HomeBookSection } from '../features/home-feed/types';
class Store {
    rows = new Map<string, string>();
    get length() { return this.rows.size; }
    key(i: number) { return [...this.rows.keys()][i] ?? null; }
    getItem(k: string) { return this.rows.get(k) ?? null; }
    setItem(k: string, v: string) { this.rows.set(k, v); }
    removeItem(k: string) { this.rows.delete(k); }
    clear() { this.rows.clear(); }
}
const NOW = new Date(2026, 11, 16, 12).getTime();
const prefs: ReadingPreferences = { favoriteGenres: [], avoidGenres: [], preferredLanguages: ['pt', 'en'], fictionPreference: 'all', enableRecommendations: true, hasCompletedOnboarding: true, updatedAt: 1 };
function book(id: number, genres = ['Filosofia'], extra: Partial<Book> = {}): Book { return { id, uuid: `synthetic-${id}`, origem: 'manual', titulo: `Registered ${id}`, autores: ['Known author'], generos: genres, status_leitura: 'nenhum', tenho_fisico: false, dataCadastro: 1, dataAtualizacao: 1, ...extra }; }
function item(id: number, genre = 'Filosofia', extra: Partial<HomeBookItem> = {}): HomeBookItem {
    const result = { origem: 'openlibrary' as const, idExterno: `/works/OL${id}W`, titulo: `Candidate ${id}`, autores: ['Candidate author'], generos: [genre] };
    return { id: `discovery_${id}`, isLocal: false, searchResult: result, titulo: result.titulo, autores: result.autores, generos: result.generos, ...extra };
}
function works(start = 1, count = 40) { return Array.from({ length: count }, (_, i) => ({ key: `/works/OL${start + i}W`, title: `Candidate ${start + i}`, authors: [{ name: 'Candidate author' }], author_name: ['Candidate author'], cover_i: start + i })); }
beforeEach(() => { vi.stubGlobal('localStorage', new Store()); vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Synthetic test: unexpected network'))); HomeFeedCache.clear(); HomeDiscoveryHttp.resetForTests(); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
describe('Daily discovery: real-source candidates and daily presentation', () => {
    it('refreshes an expired source, reuses it within 24 hours, and retains original ranking gaps', async () => {
        const request = vi.spyOn(HomeDiscoveryHttp, 'json').mockResolvedValue({ days: 1, works: [{ title: 'Invalid without author' }, ...works()] });
        const first = await TrendsFeed.getTrendingSection(undefined, { now: NOW });
        expect(first.books[0].rankPosition).toBe(2);
        expect(first.books[0].reason).toContain('#2');
        await TrendsFeed.getTrendingSection(undefined, { now: NOW + 3600000 });
        expect(request).toHaveBeenCalledOnce();
        request.mockResolvedValue({ days: 1, works: works(101) });
        const next = await TrendsFeed.getTrendingSection(undefined, { now: NOW + DISCOVERY_TTL + 1 });
        expect(request).toHaveBeenCalledTimes(2);
        expect(next.books[0].titulo).toBe('Candidate 101');
    });
    it('uses the weekly source only as a labelled fallback and never fabricates trends', async () => {
        vi.spyOn(HomeDiscoveryHttp, 'json').mockImplementation(async (url) => url.includes('daily') ? { days: 1, works: [] } : { days: 7, works: works() });
        const section = await TrendsFeed.getTrendingSection(undefined, { now: NOW });
        expect(section.referenceDate).toContain('Semanais');
        expect(section.books[0].reason).toContain('semana');
    });
    it('diversifies the displayed trends across days using only the actual source pool', async () => {
        vi.spyOn(HomeDiscoveryHttp, 'json').mockResolvedValue({ days: 1, works: works() });
        const first = await TrendsFeed.getTrendingSection(undefined, { now: NOW });
        const pool = await TrendsFeed.candidates({ now: NOW });
        const a = TrendsFeed.section(pool, { now: NOW + DISCOVERY_TTL, recent: first.books.flatMap(discoveryKeys) });
        const b = TrendsFeed.section(pool, { now: NOW + DISCOVERY_TTL, recent: first.books.flatMap(discoveryKeys) });
        expect(a.books).toEqual(b.books);
        expect(a.books.map(i => i.id)).not.toEqual(first.books.map(i => i.id));
        expect(a.books.every(i => pool.items.some(p => p.id === i.id))).toBe(true);
        expect(a.books.slice(0, 3).map(i => i.rankPosition)).toEqual([1, 2, 3]);
    });
    it('uses only real library themes, translates reliable synonyms and rotates without adjacent repeats', () => {
        expect(discoveryGenre('Ficção científica').key).toBe(discoveryGenre('Science Fiction').key);
        expect(discoveryGenre('Física').key).not.toBe(discoveryGenre('Filosofia').key);
        expect(discoveryGenre('Tecnologia').key).not.toBe(discoveryGenre('Ciência').key);
        expect(queryCategory({ ...discoveryGenre('Física'), weight: 1 })).toBe('Física');
        expect(queryCategory({ ...discoveryGenre('Ficção Científica'), weight: 1 })).toBe('Fiction / Science Fiction');
        expect(GenreRecommendations.pickStableGenre([], prefs, NOW)).toBe('');
        const profile = buildDiscoveryProfile([book(1, ['Filosofia', 'História', 'Psicologia'])], { ...prefs, favoriteGenres: ['Fantasia'] }, [], NOW);
        const one = pickDiscoveryInterest(profile, NOW)!, two = pickDiscoveryInterest(profile, NOW + DISCOVERY_TTL, one.key)!;
        expect(one.key).not.toBe(two.key);
        expect(profile.interests.map(g => g.key)).not.toContain('fantasy');
        expect(pickDiscoveryInterest(profile, NOW)).toEqual(one);
    });
    it('never invents onboarding genres for an empty library and prefers only proven Portuguese editions', async () => {
        expect(ReadingPreferencesService.suggestGenresFromLibrary([])).toEqual([]);
        ReadingPreferencesService.clear();
        expect(ReadingPreferencesService.completeOnboarding([]).favoriteGenres).toEqual([]);
        vi.spyOn(HomeDiscoveryHttp, 'json').mockResolvedValue({ days: 1, works: [
                { key: '/works/OL1W', title: 'Original title', author_name: ['Author'], language: ['por', 'eng'], cover_i: 1 },
                { key: '/works/OL2W', title: 'Another original', author_name: ['Other'], cover_i: 2, editions: { docs: [{ key: '/books/OL3M', title: 'Edição em português', language: ['por'], cover_i: 3 }] } }
            ] });
        const section = await TrendsFeed.getTrendingSection(undefined, { now: NOW });
        expect(section.books[0].titulo).toBe('Original title');
        expect(section.books[0].searchResult?.idioma).toBeUndefined();
        expect(section.books[1].titulo).toBe('Edição em português');
        expect(section.books[1].rankPosition).toBe(2);
    });
    it('weights rating, reading status and tracking distinctly while ignoring possession', () => {
        const library = [book(1, ['Filosofia'], { status_leitura: 'lido', nota: 10 }), book(2, ['História'], { status_leitura: 'quero_ler' }), book(3, ['Psicologia'])];
        const profile = buildDiscoveryProfile(library, prefs, [3], NOW);
        expect(profile.genreWeights.philosophy).toBeGreaterThan(profile.genreWeights.psychology);
        expect(profile.genreWeights.psychology).toBeGreaterThan(profile.genreWeights.history);
        expect(buildDiscoveryProfile(library.map(b => ({ ...b, tenho_fisico: true })), prefs, [3], NOW).signature).toBe(profile.signature);
    });
    it('keeps relevance above rotation and excludes registered works even when ISBN editions differ', () => {
        const library = [book(1, ['Filosofia'], { titulo: 'A Work', autores: ['Same Author'], isbn13: '9780141036144', status_leitura: 'lido', nota: 10 }), book(2, ['História'])];
        const duplicate = item(99, 'Filosofia', { titulo: 'A Work', autores: ['Same Author'], searchResult: { origem: 'google', titulo: 'A Work', autores: ['Same Author'], isbn13: '9780141439518', generos: [] } });
        const profile = buildDiscoveryProfile(library, prefs, [], NOW);
        const selected = selectDiscovery([item(2, 'História'), item(1), duplicate, item(3, 'Tema ausente')], profile, prefs, library, NOW, ['ol:OL1W']);
        expect(selected[0].id).toBe('discovery_1');
        expect(selected.map(i => i.id)).not.toContain(duplicate.id);
        expect(selected.map(i => i.id)).not.toContain('discovery_3');
    });
    it('combines different demonstrated interests while keeping leading relevance', () => {
        const profile = buildDiscoveryProfile([book(1, ['Filosofia'], { nota: 10, status_leitura: 'lido' }), book(2, ['História'])], prefs, [], NOW);
        const candidates = [...Array.from({ length: 20 }, (_, i) => item(i + 1)), item(100, 'História')];
        const ordered = selectDiscovery(candidates, profile, prefs, [], NOW);
        const arranged = PersonalRecommendations.arrange(ordered, profile, 10);
        expect(arranged[0].generos).toContain('Filosofia');
        expect(arranged.some(i => i.generos?.includes('História'))).toBe(true);
    });
    it('deduplicates across work identifiers and title/author aliases without excluding unrelated works of the same author', () => {
        const a = item(1), alias = item(9, 'Filosofia', { titulo: a.titulo, autores: a.autores, searchResult: { origem: 'google', idExterno: 'other-edition', titulo: a.titulo, autores: a.autores, generos: [] } });
        expect(uniqueDiscovery([a, alias, item(2)])).toHaveLength(2);
    });
    it('varies real pagination and uses optional Google Books only as bibliographic fallback', async () => {
        const request = vi.spyOn(HomeDiscoveryHttp, 'json').mockResolvedValue({ works: works() });
        const interest = { key: 'philosophy', name: 'Filosofia', weight: 1 };
        await loadSubjectCandidates(interest, { now: NOW });
        const first = String(request.mock.calls[0][0]);
        await loadSubjectCandidates(interest, { now: NOW + DISCOVERY_TTL + 1 });
        const second = String(request.mock.calls[1][0]);
        expect(first).not.toBe(second);
        expect(first).toContain('offset=');
    });
    it('preserves valid offline bytes and source timestamp, suppresses immediate retries and expires unusable old data', async () => {
        const request = vi.spyOn(HomeDiscoveryHttp, 'json').mockResolvedValue({ days: 1, works: works() });
        const first = await TrendsFeed.getTrendingSection(undefined, { now: NOW });
        const savedPool = usablePool(TrendsFeed.poolKey, NOW)!.items;
        request.mockRejectedValue(new DiscoveryRequestError(503, NOW + 2 * DISCOVERY_TTL));
        const offline = await TrendsFeed.getTrendingSection(undefined, { now: NOW + DISCOVERY_TTL + 1 });
        expect(usablePool(TrendsFeed.poolKey, NOW + DISCOVERY_TTL + 1)!.items).toEqual(savedPool);
        expect(offline.books.every(i => savedPool.some(p => p.id === i.id))).toBe(true);
        expect(offline.lastUpdated).toBe(first.lastUpdated);
        const calls = request.mock.calls.length;
        await TrendsFeed.getTrendingSection(undefined, { now: NOW + DISCOVERY_TTL + 60000 });
        expect(request).toHaveBeenCalledTimes(calls);
        const expired = await TrendsFeed.getTrendingSection(undefined, { now: NOW + 9 * DISCOVERY_TTL });
        expect(expired.books).toEqual([]);
    });
    it('shares an in-flight source without allowing one abandoned subscriber to discard a successful cache', async () => {
        let finish!: (value: {
            items: HomeBookItem[];
        }) => void;
        const load = vi.fn(() => new Promise<{
            items: HomeBookItem[];
        }>(resolve => { finish = resolve; }));
        const controller = new AbortController();
        const a = loadCandidatePool('dynamic-v3-shared', load, { now: NOW, signal: controller.signal });
        const b = loadCandidatePool('dynamic-v3-shared', load, { now: NOW });
        controller.abort();
        finish({ items: [item(1)] });
        expect((await a).items).toHaveLength(1);
        expect((await b).items).toHaveLength(1);
        expect(load).toHaveBeenCalledOnce();
    });
    it('commits distinct blocks atomically and preserves same-day selection, cache and local sections across reopen', async () => {
        vi.spyOn(HomeDiscoveryHttp, 'json').mockImplementation(async (url) => url.includes('trending') ? { days: 1, works: works(1, 40) } : url.includes('subjects') ? { works: works(1, 40) } : { docs: [] });
        // The author fallback is intentionally empty without touching the public API.
        vi.spyOn(GoogleBooksProvider.prototype, 'search').mockResolvedValue({ providerId: 'google', books: [], hasMore: false });
        const library = [book(1)];
        const first = await DailyDiscoveryFeed.load(library, prefs, { now: NOW, catalogId: 'synthetic' });
        const keys = first.flatMap(s => s.books.flatMap(discoveryKeys));
        expect(new Set(keys).size).toBe(keys.length);
        expect(first.every(s => s.books.length > 0)).toBe(true);
        const cached = DailyDiscoveryFeed.cached(library, prefs, { now: NOW, catalogId: 'synthetic' });
        expect(cached.map(s => s.books)).toEqual(first.map(s => s.books));
        const same = await DailyDiscoveryFeed.load(library, prefs, { now: NOW + 3600000, catalogId: 'synthetic' });
        expect(same.map(s => s.books)).toEqual(first.map(s => s.books));
        const local: HomeBookSection = { id: 'local', type: 'personal-shelf', title: 'Sua Estante', books: [], state: 'empty' };
        expect(DailyDiscoveryFeed.merge([local], same)[0]).toBe(local);
        expect(DailyDiscoveryFeed.cached([], prefs, { now: NOW, catalogId: 'other-library' }).filter(s => s.type !== 'trending').every(s => s.books.length === 0)).toBe(true);
    });
    it('uses the existing optional Google key as bibliographic fallback without AI, login or sending the catalog', async () => {
        localStorage.setItem('minha_estante_google_books_api_key', 'synthetic-test-key');
        vi.spyOn(HomeDiscoveryHttp, 'json').mockRejectedValue(new DiscoveryRequestError(503));
        const request = vi.spyOn(HomeDiscoveryHttp, 'request').mockResolvedValue(new Response(JSON.stringify({ items: [{ id: 'confirmed-volume', volumeInfo: { title: 'Real candidate from source', authors: ['Author'], categories: ['Philosophy'], language: 'pt' } }] })));
        const pool = await loadSubjectCandidates({ key: 'philosophy', name: 'Filosofia', weight: 1 }, { now: NOW });
        expect(pool.items[0].searchResult?.origem).toBe('google');
        const url = String(request.mock.calls[0][0]);
        expect(url).toContain('key=synthetic-test-key');
        expect(url).toContain('subject');
        expect(url).not.toMatch(/Registered|synthetic-1|gemini|generativelanguage|\/api\//);
    });
    it('retries missing sections after cooldown while keeping already visible same-day books stable', async () => {
        let online = false;
        vi.spyOn(HomeDiscoveryHttp, 'json').mockImplementation(async (url) => { if (!online)
            throw new DiscoveryRequestError(503); return url.includes('trending') ? { days: 1, works: works() } : { works: works(101) }; });
        vi.spyOn(GoogleBooksProvider.prototype, 'search').mockResolvedValue({ providerId: 'google', books: [], hasMore: false });
        const empty = await DailyDiscoveryFeed.load([], prefs, { now: NOW, catalogId: 'retry' });
        expect(empty.every(s => s.books.length === 0)).toBe(true);
        online = true;
        const next = await DailyDiscoveryFeed.load([], prefs, { now: NOW + 1800001, catalogId: 'retry' });
        expect(next[0].books.length).toBeGreaterThan(0);
        const stable = await DailyDiscoveryFeed.load([], prefs, { now: NOW + 3600000, catalogId: 'retry' });
        expect(stable[0].books).toEqual(next[0].books);
    });
    it('bounds discovery storage without removing other feature records', () => {
        HomeFeedCache.set('unrelated-home', { books: [] }, 1000);
        for (let i = 0; i < 45; i++)
            HomeFeedCache.set('dynamic-v3-test-' + i, { items: [] }, 1000, undefined, NOW + i);
        HomeFeedCache.trimFamily('dynamic-v3-', 32);
        expect([...((localStorage as unknown) as Store).rows.keys()].filter(k => k.includes('dynamic-v3-'))).toHaveLength(32);
        expect(HomeFeedCache.get('unrelated-home')).not.toBeNull();
    });
});
describe('Public API transport: timeout, rate and backoff', () => {
    beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
    it('paces concurrent Open Library requests and respects Retry-After without a request storm', async () => {
        const starts: number[] = [];
        const network = vi.fn(async () => { starts.push(Date.now()); return new Response('{}', { status: 200 }); });
        vi.stubGlobal('fetch', network);
        const a = HomeDiscoveryHttp.json('https://openlibrary.org/one'), b = HomeDiscoveryHttp.json('https://openlibrary.org/two');
        await vi.advanceTimersByTimeAsync(2500);
        await Promise.all([a, b]);
        expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(1100);
        network.mockImplementation(async () => new Response('{}', { status: 429, headers: { 'Retry-After': '120' } }));
        const limited = HomeDiscoveryHttp.json('https://openlibrary.org/limited').catch(e => e);
        await vi.advanceTimersByTimeAsync(1200);
        expect(await limited).toBeInstanceOf(DiscoveryRequestError);
        const count = network.mock.calls.length;
        await expect(HomeDiscoveryHttp.json('https://openlibrary.org/blocked')).rejects.toBeInstanceOf(DiscoveryRequestError);
        expect(network).toHaveBeenCalledTimes(count);
        await vi.advanceTimersByTimeAsync(121000);
        network.mockImplementation(async () => new Response('{}'));
        const retry = HomeDiscoveryHttp.json('https://openlibrary.org/retry');
        await vi.advanceTimersByTimeAsync(1200);
        await retry;
        expect(network.mock.calls.length).toBe(count + 1);
    });
    it('closes a timed-out request and preserves a finite retry window for later Home access', async () => {
        vi.stubGlobal('fetch', vi.fn((_url, init) => new Promise((_resolve, reject) => { init.signal.addEventListener('abort', () => reject(new DOMException('timeout', 'AbortError'))); })));
        const pending = HomeDiscoveryHttp.json('https://openlibrary.org/slow').catch(e => e);
        await vi.advanceTimersByTimeAsync(10000);
        const failure = await pending;
        expect(failure).toBeInstanceOf(DiscoveryRequestError);
        expect(failure.retryAt).toBeGreaterThan(Date.now());
    });
    it('rejects 503 and invalid JSON without replacing a valid candidate cache', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 503, headers: { 'Retry-After': '60' } })));
        const pending = HomeDiscoveryHttp.json('https://openlibrary.org/unavailable').catch(e => e);
        await vi.advanceTimersByTimeAsync(1200);
        expect((await pending).status).toBe(503);
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('invalid json')));
        const malformed = HomeDiscoveryHttp.json('https://www.googleapis.com/invalid').catch(e => e);
        await vi.advanceTimersByTimeAsync(1200);
        expect(await malformed).toBeInstanceOf(SyntaxError);
    });
});
describe('Home integration and persistent daily state', () => {
    it('expires offline displayed data at the retention limit even within a committed day', async () => {
        const profile = buildDiscoveryProfile([], prefs, [], NOW);
        const section = TrendsFeed.section({ items: [item(1)], fetchedAt: NOW - 7 * DISCOVERY_TTL + 1000, retryAt: 0, day: 0 }, { now: NOW });
        HomeFeedCache.set('dynamic-v3-snapshot-expiry', { version: 3, signature: profile.signature, day: Math.floor(Date.UTC(2026, 11, 16) / DISCOVERY_TTL), checkedAt: NOW, nextCheckAt: NOW + 1800000, sections: [section], history: [] }, DISCOVERY_TTL);
        expect(DailyDiscoveryFeed.cached([], prefs, { now: NOW, catalogId: 'expiry' })[0].books).toHaveLength(1);
        expect((await DailyDiscoveryFeed.load([], prefs, { now: NOW + 2000, catalogId: 'expiry' }))[0].books).toEqual([]);
    });
    it('keeps a shared daily refresh when the first Home subscriber leaves', async () => {
        let finish!: (data: {
            days: number;
            works: ReturnType<typeof works>;
        }) => void;
        vi.spyOn(HomeDiscoveryHttp, 'json').mockImplementation(() => new Promise(resolve => { finish = resolve; }));
        const controller = new AbortController();
        const first = DailyDiscoveryFeed.load([], prefs, { now: NOW, catalogId: 'shared-day', signal: controller.signal });
        const second = DailyDiscoveryFeed.load([], prefs, { now: NOW, catalogId: 'shared-day' });
        controller.abort();
        finish({ days: 1, works: works() });
        expect((await first)[0].books).toHaveLength(10);
        expect((await second)[0].books).toHaveLength(10);
        expect(DailyDiscoveryFeed.cached([], prefs, { now: NOW, catalogId: 'shared-day' })[0].books).toHaveLength(10);
        expect(HomeDiscoveryHttp.json).toHaveBeenCalledOnce();
    });
    it('publishes local content immediately and keeps the other remote blocks when discovery resolves later', async () => {
        const { HomeFeedService } = await import('../features/home-feed/HomeFeedService');
        const { BestSellersFeed } = await import('../features/home-feed/BestSellersFeed');
        const { NewReleasesFeed } = await import('../features/home-feed/NewReleasesFeed');
        const section = (type: HomeBookSection['type']): HomeBookSection => ({ id: type, type, title: type, books: [item(999)], state: 'ready' });
        vi.spyOn(BestSellersFeed, 'getAppleBooksSection').mockResolvedValue(section('apple-books'));
        vi.spyOn(BestSellersFeed, 'getBestSellersSection').mockResolvedValue(section('bestsellers'));
        vi.spyOn(NewReleasesFeed, 'getNewReleasesSection').mockResolvedValue(section('new-releases'));
        vi.spyOn(DailyDiscoveryFeed, 'cached').mockReturnValue([]);
        let complete!: (sections: HomeBookSection[]) => void;
        vi.spyOn(DailyDiscoveryFeed, 'load').mockImplementation(() => new Promise(resolve => { complete = resolve; }));
        const received: HomeBookSection[] = [], discovery = vi.fn();
        const loading = HomeFeedService.loadAllProgressive([book(1)], prefs, { onDiscoveryReady: discovery }, s => received.push(s));
        expect(received.map(s => s.type)).toEqual(['personal-shelf', 'reading-journey']);
        complete([section('trending'), section('genre'), section('recommended')]);
        await loading;
        expect(discovery).toHaveBeenCalledOnce();
        expect(received.map(s => s.type)).toEqual(expect.arrayContaining(['personal-shelf', 'reading-journey', 'apple-books', 'bestsellers', 'new-releases']));
    });
    it('restores the same daily snapshot from persistent storage after module reload', async () => {
        vi.spyOn(HomeDiscoveryHttp, 'json').mockResolvedValue({ days: 1, works: works() });
        const before = await DailyDiscoveryFeed.load([], prefs, { now: NOW, catalogId: 'persisted-synthetic' });
        vi.resetModules();
        const { DailyDiscoveryFeed: reopened } = await import('../features/home-feed/DailyDiscoveryFeed');
        expect(reopened.cached([], prefs, { now: NOW + 1000, catalogId: 'persisted-synthetic' }).map(s => s.books)).toEqual(before.map(s => s.books));
    });
    it('keeps the daily theme through a reopen and selects another actual theme the next day', async () => {
        vi.spyOn(HomeDiscoveryHttp, 'json').mockImplementation(async (url) => url.includes('trending') ? { days: 1, works: works(1) } : url.includes('subjects') ? { works: works(101) } : { docs: [] });
        vi.spyOn(GoogleBooksProvider.prototype, 'search').mockResolvedValue({ providerId: 'google', books: [], hasMore: false });
        const library = [book(1, ['Filosofia', 'História', 'Psicologia'])];
        const first = await DailyDiscoveryFeed.load(library, prefs, { now: NOW, catalogId: 'theme' });
        const same = await DailyDiscoveryFeed.load(library, prefs, { now: NOW + 3600000, catalogId: 'theme' });
        const tomorrow = await DailyDiscoveryFeed.load(library, prefs, { now: NOW + DISCOVERY_TTL + 1, catalogId: 'theme' });
        expect(same.find(s => s.type === 'genre')?.genre).toBe(first.find(s => s.type === 'genre')?.genre);
        expect(tomorrow.find(s => s.type === 'genre')?.genre).not.toBe(first.find(s => s.type === 'genre')?.genre);
    });
});
