import type { SearchResultBook } from '../../types/book';
import type { HomeBookItem } from './types';
import type { DiscoveryInterest } from './DiscoveryProfile';
import { HomeFeedCache } from './HomeFeedCache';
import { HomeDiscoveryHttp, DiscoveryRequestError } from './HomeDiscoveryHttp';
import { GoogleBooksProvider } from '../book-discovery/providers/GoogleBooksProvider';
import { BookStorage } from '../../services/storage';
import { discoveryHash, discoveryDay, uniqueDiscovery, normalizeDiscoveryText } from './DiscoveryIdentity';
import { queryCategory } from './DiscoveryProfile';
export const DISCOVERY_TTL = 24 * 60 * 60 * 1000;
export const DISCOVERY_RETENTION = 7 * DISCOVERY_TTL;
export interface CandidatePool {
    items: HomeBookItem[];
    fetchedAt: number;
    retryAt: number;
    period?: 'daily' | 'weekly';
    day: number;
}
export interface DiscoveryLoad {
    now?: number;
    signal?: AbortSignal;
}
export function usablePool(key: string, now = Date.now()): CandidatePool | undefined {
    const pool = HomeFeedCache.get<CandidatePool>(key)?.section;
    return pool && Array.isArray(pool.items) && Number.isFinite(pool.fetchedAt) && now - pool.fetchedAt <= DISCOVERY_RETENTION ? pool : undefined;
}
/** A failed/empty response preserves the prior bytes and their original source timestamp. */
export async function loadCandidatePool(key: string, load: (signal?: AbortSignal) => Promise<Omit<CandidatePool, 'fetchedAt' | 'retryAt' | 'day'>>, options: DiscoveryLoad = {}): Promise<CandidatePool> {
    const now = options.now ?? Date.now(), old = HomeFeedCache.get<CandidatePool>(key)?.section;
    const cached = usablePool(key, now);
    if (cached && cached.items.length && now - cached.fetchedAt < DISCOVERY_TTL)
        return cached;
    if (old && old.retryAt > now)
        return cached ?? { items: [], fetchedAt: 0, retryAt: old.retryAt, day: discoveryDay(now) };
    if (options.signal?.aborted)
        throw new DOMException('Aborted', 'AbortError');
    const flight = HomeFeedCache.getInFlight<CandidatePool>(key);
    if (flight)
        return flight;
    return HomeFeedCache.setInFlight(key, (async () => {
        let pool: CandidatePool;
        try {
            const loaded = await load();
            if (!loaded.items.length)
                throw new DiscoveryRequestError(0, now + 1800000);
            pool = { ...loaded, items: uniqueDiscovery(loaded.items).slice(0, 60), fetchedAt: now, retryAt: 0, day: discoveryDay(now) };
        }
        catch (error) {
            pool = { ...(cached ?? { items: [], fetchedAt: 0, day: discoveryDay(now) }), retryAt: Math.max(now + 1800000, error instanceof DiscoveryRequestError ? error.retryAt : 0) };
        }
        HomeFeedCache.set(key, pool, DISCOVERY_TTL, undefined, now);
        HomeFeedCache.trimFamily('dynamic-v3-', 32);
        return pool;
    })());
}
const strings = (value: unknown, max = 12) => Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string').slice(0, max).map(v => v.trim().slice(0, 300)).filter(Boolean) : [];
export function openLibraryItems(works: unknown, genre?: DiscoveryInterest): HomeBookItem[] {
    if (!Array.isArray(works))
        return [];
    return works.slice(0, 40).flatMap((w, index) => {
        if (!w || typeof w.title !== 'string' || !w.title.trim() || typeof w.key !== 'string')
            return [];
        const authors = strings(w.author_name ?? (Array.isArray(w.authors) ? w.authors.map((a: {
            name?: string;
        }) => a?.name) : []));
        if (!authors.length)
            return [];
        const editions = Array.isArray(w.editions?.docs) ? w.editions.docs : [];
        const portuguese = editions.find((edition: any) => typeof edition.title === 'string' && strings(edition.language).some(l => l === 'por' || l === 'pt'));
        const edition = portuguese ?? editions.find((e: any) => typeof e.title === 'string' && normalizeDiscoveryText(e.title) === normalizeDiscoveryText(w.title));
        const title = (portuguese?.title ?? w.title).trim().slice(0, 300), cover = Number(portuguese?.cover_i ?? w.cover_i ?? w.cover_id);
        const capaUrl = Number.isSafeInteger(cover) && cover > 0 ? `https://covers.openlibrary.org/b/id/${cover}-M.jpg` : undefined;
        const isbn = strings(edition?.isbn ?? (edition?.availability?.isbn ? [edition.availability.isbn] : w.isbn), 12), generos = [...new Set([...(genre ? [genre.name] : []), ...strings(w.subject, 12)])];
        const result: SearchResultBook = { origem: 'openlibrary', idExterno: w.key, titulo: title, autores: authors, capaUrl,
            anoPublicacao: typeof w.first_publish_year === 'number' ? w.first_publish_year : null, generos,
            isbn13: isbn.find(i => i.replace(/[-\s]/g, '').length === 13), isbn10: isbn.find(i => i.replace(/[-\s]/g, '').length === 10),
            idioma: strings(edition?.language, 1)[0], fontes: ['Open Library'] };
        return [{ id: `discovery_${w.key}`, isLocal: false, searchResult: result, titulo: title, autores: authors, capaUrl,
                generos, isbn13: result.isbn13, isbn10: result.isbn10, anoPublicacao: result.anoPublicacao,
                rankPosition: genre ? undefined : index + 1 }];
    });
}
function googleProvider() { let key = ''; try {
    key = BookStorage.loadGoogleBooksApiKey();
}
catch { /* Key remains optional. */ } return new GoogleBooksProvider(key, (input, init) => HomeDiscoveryHttp.request(input, init)); }
function googleItems(results: SearchResultBook[], genre?: DiscoveryInterest): HomeBookItem[] {
    return results.filter(r => r.titulo.trim() && r.autores.length).slice(0, 30).map(r => {
        const result: SearchResultBook = { origem: r.origem, idExterno: r.idExterno?.slice(0, 128), titulo: r.titulo.slice(0, 300),
            autores: strings(r.autores, 5), generos: [...new Set([...(genre ? [genre.name] : []), ...strings(r.generos, 8)])],
            isbn13: r.isbn13?.slice(0, 20), isbn10: r.isbn10?.slice(0, 20), idioma: r.idioma?.slice(0, 20),
            anoPublicacao: r.anoPublicacao, paginas: r.paginas, editora: r.editora?.slice(0, 200),
            descricao: r.descricao?.slice(0, 400), capaUrl: r.capaUrl?.slice(0, 1024), fontes: ['Google Books'] };
        return { id: `discovery_google_${r.idExterno}`, isLocal: false, searchResult: result, titulo: result.titulo, autores: result.autores, capaUrl: result.capaUrl,
            generos: result.generos, isbn13: r.isbn13, isbn10: r.isbn10, anoPublicacao: r.anoPublicacao };
    });
}
export function subjectPoolKey(interest: DiscoveryInterest) { return 'dynamic-v3-subject-' + discoveryHash(interest.key).toString(16); }
export async function loadSubjectCandidates(interest: DiscoveryInterest, options: DiscoveryLoad = {}): Promise<CandidatePool> {
    const now = options.now ?? Date.now(), offset = ((discoveryDay(now) + discoveryHash(interest.key)) % 3) * 20;
    return loadCandidatePool(subjectPoolKey(interest), async (signal) => {
        let items: HomeBookItem[] = [];
        try {
            const data = await HomeDiscoveryHttp.json(`https://openlibrary.org/subjects/${encodeURIComponent(interest.key)}.json?limit=30&offset=${offset}`, signal);
            items = openLibraryItems(data?.works, interest);
            if (!items.length && offset) {
                const first = await HomeDiscoveryHttp.json(`https://openlibrary.org/subjects/${encodeURIComponent(interest.key)}.json?limit=30&offset=0`, signal);
                items = openLibraryItems(first?.works, interest);
            }
        }
        catch (error) {
            if (signal?.aborted)
                throw error;
        }
        if (!items.length) {
            const result = await googleProvider().search({ raw: `subject:"${queryCategory(interest)}"`, intent: 'general' }, String(offset), signal, { allowBackend: false, maxResults: 20 });
            items = googleItems(result.books, interest);
        }
        return { items };
    }, options);
}
export function authorPoolKey(author: string) { return 'dynamic-v3-author-' + discoveryHash(normalizeDiscoveryText(author)).toString(16); }
export async function loadAuthorCandidates(author: string, options: DiscoveryLoad = {}): Promise<CandidatePool> {
    const now = options.now ?? Date.now(), page = 1 + (discoveryDay(now) + discoveryHash(author)) % 3;
    return loadCandidatePool(authorPoolKey(author), async (signal) => {
        let items: HomeBookItem[] = [];
        try {
            const data = await HomeDiscoveryHttp.json(`https://openlibrary.org/search.json?author=${encodeURIComponent(author)}&page=${page}&limit=20&fields=key,title,author_name,cover_i,first_publish_year,isbn,subject,language`, signal);
            items = openLibraryItems(data?.docs).map(i => ({ ...i, rankPosition: undefined }));
        }
        catch (error) {
            if (signal?.aborted)
                throw error;
        }
        if (!items.length) {
            const result = await googleProvider().search({ raw: author, intent: 'author', author }, String((page - 1) * 20), signal, { allowBackend: false, maxResults: 20 });
            items = googleItems(result.books);
        }
        return { items: items.filter(i => i.autores.some(a => normalizeDiscoveryText(a) === normalizeDiscoveryText(author))) };
    }, options);
}
/** At most one strong-identifier enrichment per refreshed trend pool; never creates a ranking. */
export async function enrichTrendMetadata(items: HomeBookItem[], signal?: AbortSignal) {
    const candidate = items.find(i => !i.capaUrl && (i.isbn13 || i.isbn10));
    if (!candidate)
        return items;
    const isbn = candidate.isbn13 ?? candidate.isbn10!;
    const result = await googleProvider().getByISBN(isbn, signal);
    if (!result || ![result.isbn13, result.isbn10].includes(isbn))
        return items;
    return items.map(i => i !== candidate ? i : { ...i, capaUrl: result.capaUrl ?? i.capaUrl, searchResult: { ...i.searchResult!,
            capaUrl: result.capaUrl ?? i.capaUrl, descricao: result.descricao?.slice(0, 400), idioma: result.idioma ?? i.searchResult?.idioma, fontes: [...(i.searchResult?.fontes ?? []), 'Google Books'] } });
}
