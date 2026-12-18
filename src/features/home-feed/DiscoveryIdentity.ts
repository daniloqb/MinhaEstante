import type { Book, SearchResultBook } from '../../types/book';
import type { HomeBookItem } from './types';
import { validateIsbn } from '../book-discovery/core/ISBNValidator';
export function normalizeDiscoveryText(value: string) {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
/** Work-level comparison: differing edition ISBNs do not defeat title + author equality. */
export function discoveryKeys(item: HomeBookItem | Partial<Book> | SearchResultBook): string[] {
    const result = 'searchResult' in item ? item.searchResult : undefined;
    const row = result ?? item;
    const keys: string[] = [];
    const external = 'idExterno' in row ? row.idExterno : undefined;
    if ('origem' in row && row.origem === 'openlibrary' && external?.match(/(?:\/works\/)?OL\d+W$/))
        keys.push('ol:' + external.split('/').pop());
    for (const isbn of [row.isbn13, row.isbn10]) {
        if (!isbn)
            continue;
        const validated = validateIsbn(isbn);
        if (validated.isValid)
            keys.push('isbn:' + (validated.isbn13 ?? validated.cleanIsbn));
    }
    const title = normalizeDiscoveryText(row.titulo || '');
    for (const author of row.autores ?? [])
        if (title && normalizeDiscoveryText(author))
            keys.push(`work:${title}:${normalizeDiscoveryText(author)}`);
    return keys;
}
export function uniqueDiscovery(items: HomeBookItem[], excluded: Iterable<string> = []): HomeBookItem[] {
    const seen = new Set(excluded);
    return items.filter(item => {
        const keys = discoveryKeys(item);
        if (!keys.length || keys.some(k => seen.has(k)))
            return false;
        keys.forEach(k => seen.add(k));
        return true;
    });
}
export function discoveryHash(value: string) {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) {
        hash ^= value.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}
/** Civil calendar day, without DST-length arithmetic or changing the device clock. */
export function discoveryDay(now: number) {
    const d = new Date(now);
    return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}
