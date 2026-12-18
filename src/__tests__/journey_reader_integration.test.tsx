import React, { act } from 'react';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookEntriesSection } from '../components/journey/BookEntriesSection';
import { ContextualEntryProvider, useContextualEntry } from '../components/journey/ContextualEntryProvider';
import { PersonalEntryForm } from '../components/journey/PersonalEntryForm';
import { JourneyScreen } from '../screens/JourneyScreen';
import { DatabaseService, WebInMemoryDatabaseAdapter } from '../services/database/databaseService';
import { BookRepository } from '../services/database/bookRepository';
import { BookAttachmentRepository } from '../services/database/bookAttachmentRepository';
import { ReaderPositionRepository } from '../services/database/readerPositionRepository';
import { PersonalEntryService } from '../services/journey/PersonalEntryService';
import { formatEntryAnchor, type EntryContext } from '../services/journey/context';
import { captureAudioAnnotation, epubAnnotation, pdfAnnotation, listenForAnnotations, type ReaderAnnotationBridge, type ReaderAnnotationEvent } from '../services/reader/annotations';
import { openEpubReading, type EpubReaderBridge } from '../services/reader/epubAndroid';
import { openPdfReading, type PdfReaderBridge } from '../services/reader/android';
import { captureEpubAnnotation } from '../reader/epub/annotation';
import { TransactionalSqliteTestDatabase } from './helpers/TransactionalSqliteTestDatabase';
import { TRANSLATIONS } from '../i18n/translations';
import { DarkWalnutPalette as palette } from '../theme/woodTheme';
import type { ReadingAnchor } from '../types/personalEntry';
import type { AudioBridge } from '../services/reader/audioAndroid';

const scope = vi.hoisted(() => ({ catalog: 'original' }));
vi.mock('../services/library/activeCatalog', async original => ({ ...await original<typeof import('../services/library/activeCatalog')>(), activeCatalogId: () => scope.catalog }));
vi.mock('../i18n/I18nContext', async () => {
  const { TRANSLATIONS: values } = await import('../i18n/translations');
  return { useI18n: () => ({ t: values['pt-BR'], locale: 'pt-BR' }) };
});
const t = TRANSLATIONS['pt-BR'], j = t.journey;
const synthetic = (title = 'Origem sintética') => ({ uuid: crypto.randomUUID(), titulo: title, origem: 'manual' as const, autores: ['Autor sintético'], generos: [], tenho_fisico: false, status_leitura: 'quero_ler' as const, dataCadastro: 1, dataAtualizacao: 1 });
const mounted: ReactTestRenderer[] = [], databases: TransactionalSqliteTestDatabase[] = [];
function mount(element: React.ReactElement) {
  let renderer!: ReactTestRenderer;
  act(() => { renderer = create(element, { createNodeMock: node => node.type === 'dialog' ? { showModal: vi.fn(), close: vi.fn() } : { focus: vi.fn() } }); });
  mounted.push(renderer); return renderer;
}
function text(node: ReactTestInstance | string): string { return typeof node === 'string' ? node : node.children.map(text).join(''); }
async function click(root: ReactTestInstance, label: string) { await act(async () => { root.findAllByType('button').find(node => text(node) === label)!.props.onClick(); }); }
async function change(node: ReactTestInstance, value: string) { await act(async () => { node.props.onChange({ target: { value } }); }); }
async function submit(root: ReactTestInstance) { await act(async () => { root.findByType('form').props.onSubmit({ preventDefault() {} }); await new Promise(resolve => setImmediate(resolve)); }); }
function defer<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { resolve, promise }; }
beforeEach(() => {
  scope.catalog = 'original'; vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('window', new EventTarget()); vi.stubGlobal('document', { activeElement: null }); vi.stubGlobal('HTMLElement', class {});
});
afterEach(async () => {
  act(() => { mounted.splice(0).forEach(renderer => renderer.unmount()); });
  for (const db of databases.splice(0)) await db.close();
  vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});
function annotationBridge() {
  let emit: (event: ReaderAnnotationEvent) => void = () => {};
  const resumed = defer<void>();
  const bridge: ReaderAnnotationBridge = { addListener: async (_name, listener) => { emit = listener; return { remove: vi.fn(async () => {}) }; }, resumeAnnotation: vi.fn(async () => { resumed.resolve(); }) };
  return { bridge, emit: (event: ReaderAnnotationEvent) => emit(event), resumed };
}
const readingState = (db: TransactionalSqliteTestDatabase) => ['books', 'book_attachments', 'reader_positions', 'reading_tracking', 'reading_sessions', 'reading_progress'].map(table => db.sql.prepare("SELECT name FROM sqlite_master WHERE name = ?").get(table) ? db.sql.prepare(`SELECT * FROM ${table}`).all() : null);

// Native viewer/clock contracts are doubled. SQLite here is desktop, not Android.
describe('Journey reader context', () => {
  it.each(['epub', 'pdf'] as const)('captures live %s location separately from reading checkpoints and persists it atomically', async format => {
    const db = new TransactionalSqliteTestDatabase(); databases.push(db);
    const book = await new BookRepository(db).insert(synthetic());
    const attachment = await new BookAttachmentRepository(db).create({ bookId: book.id, type: 'ebook', format, filename: `synthetic.${format}`, sizeBytes: 1, storageProvider: 'saf_document', storageReference: 'synthetic-owned' });
    const positions = new ReaderPositionRepository(db), service = new PersonalEntryService(db);
    await positions.savePosition({ attachmentId: attachment.id, locationType: format === 'epub' ? 'epub_cfi' : 'pdf_page', location: format === 'epub' ? 'epubcfi(/6/2!/4/2)' : '2' });
    const annotations = annotationBridge();
    const expected: ReadingAnchor = format === 'epub' ? { type: 'epub_cfi', value: 'epubcfi(/6/8!/4/2/1:9)', chapter: 'Capítulo atual' } : { type: 'pdf_page', value: 7 };
    const onAnnotation = async (anchor: ReadingAnchor | null) => {
      expect(anchor).toEqual(expected);
      const before = readingState(db);
      await service.saveWithBooks(null, { type: 'note', body: 'Registro contextual\n\n🌳', readingAnchor: anchor }, [book.uuid!], book.uuid!, { bookId: book.id, bookUuid: book.uuid! });
      expect(readingState(db)).toEqual(before);
    };
    if (format === 'epub') {
      const bridge: EpubReaderBridge = { addListener: async () => ({ remove: async () => {} }), close: vi.fn(async () => {}), open: vi.fn(async request => {
        expect(request.initialCfi).toBe('epubcfi(/6/2!/4/2)'); expect(request.annotationsEnabled).toBe(true);
        annotations.emit({ readerId: request.readerId, requestId: crypto.randomUUID(), cfi: expected.value as string, chapter: 'Capítulo atual' });
        await annotations.resumed.promise; return null;
      }) };
      await openEpubReading({ db, catalog: () => scope.catalog, bookId: book.id, bookUuid: book.uuid!, labels: {}, bridge, annotationBridge: annotations.bridge, onAnnotation });
      expect(bridge.close).not.toHaveBeenCalled();
      expect((await positions.getByAttachmentId(attachment.id))?.location).toBe('epubcfi(/6/2!/4/2)');
    } else {
      let visit!: (event: { readerId: string; kind: 'ready'; page: number; total: number }) => void;
      const bridge: PdfReaderBridge = { addListener: async (_name, listener) => { visit = listener; return { remove: async () => {} }; }, savingState: async () => {}, close: vi.fn(async () => {}), open: vi.fn(async request => {
        await visit({ readerId: request.readerId, kind: 'ready', page: 6, total: 20 });
        annotations.emit({ readerId: request.readerId, requestId: crypto.randomUUID(), page: 7, total: 20 });
        await annotations.resumed.promise; return { page: 6, total: 20 };
      }) };
      await openPdfReading({ db, catalog: () => scope.catalog, bookId: book.id, bookUuid: book.uuid!, readerId: crypto.randomUUID(), labels: {}, colors: {}, bridge, annotationBridge: annotations.bridge, onAnnotation });
      expect(bridge.close).not.toHaveBeenCalled(); expect((await positions.getByAttachmentId(attachment.id))?.location).toBe('6');
    }
    expect((await service.list())[0].readingAnchor).toEqual(expected);
    expect((await new BookRepository(db).getById(book.id))?.status_leitura).toBe('quero_ler');
  });
  it('snapshots the EPUB engine at the click, including chapter, without changing its location', () => {
    const current = { start: { cfi: 'epubcfi(/6/8!/4/2)', href: 'chapter-4.xhtml#p2' } }, before = structuredClone(current);
    expect(captureEpubAnnotation(current, [{ href: 'chapter-4.xhtml', label: 'Capítulo IV' }])).toEqual({ cfi: current.start.cfi, chapter: 'Capítulo IV' });
    expect(current).toEqual(before);
    expect(epubAnnotation({ cfi: 'invalid' })).toBeNull(); expect(pdfAnnotation({ page: 0, total: 10 })).toBeNull(); expect(pdfAnnotation({ page: 11, total: 10 })).toBeNull();
    expect(captureEpubAnnotation(null, [])).toEqual({ cfi: null, chapter: '' });
  });
  it('captures the live audio clock once, preserves seconds and formats the reference without control calls', async () => {
    const status = vi.fn(async () => ({ active: true, catalogId: 'original', bookId: 1, attachmentId: 'audio', position: 5075.25, speed: 1.5, playing: true }));
    const bridge = { status, control: vi.fn() }, identity = { catalogId: 'original', bookId: 1, bookUuid: 'book', attachmentId: 'audio' };
    const anchor = await captureAudioAnnotation(bridge, identity, () => scope.catalog);
    expect(anchor).toEqual({ type: 'audio_seconds', value: 5075.25 }); expect(formatEntryAnchor(anchor, j)).toContain('1:24:35'); expect(bridge.control).not.toHaveBeenCalled();
    scope.catalog = 'other'; await expect(captureAudioAnnotation(bridge, identity, () => scope.catalog)).rejects.toThrow('CONTEXT_CHANGED'); expect(status).toHaveBeenCalledTimes(1);
    const delayed = defer<Awaited<ReturnType<AudioBridge['status']>>>(); scope.catalog = 'original';
    const capture = captureAudioAnnotation({ status: () => delayed.promise }, identity, () => scope.catalog); scope.catalog = 'other';
    delayed.resolve({ active: true, catalogId: 'original', bookId: 1, attachmentId: 'audio', position: 20 }); await expect(capture).rejects.toThrow('CONTEXT_CHANGED');
  });
  it('resumes the same native instance after cancel/error and refuses late/duplicate requests from other scopes', async () => {
    const viewer = annotationBridge(), pending = defer<void>(), onAnnotation = vi.fn(() => pending.promise);
    const readerId = crypto.randomUUID(), event = { readerId, requestId: crypto.randomUUID(), page: 4, total: 10 };
    const listener = await listenForAnnotations(viewer.bridge, readerId, () => scope.catalog, 'original', pdfAnnotation, onAnnotation);
    viewer.emit(event); viewer.emit(event); expect(onAnnotation).toHaveBeenCalledTimes(1); expect(viewer.bridge.resumeAnnotation).not.toHaveBeenCalled();
    pending.resolve(); await viewer.resumed.promise; viewer.emit(event); expect(onAnnotation).toHaveBeenCalledTimes(1);
    scope.catalog = 'other'; viewer.emit({ ...event, requestId: crypto.randomUUID() }); await new Promise(resolve => setImmediate(resolve)); expect(onAnnotation).toHaveBeenCalledTimes(1);
    await listener.remove();
  });
});

describe('Book context and reusable form', () => {
  async function catalog() {
    const db = Object.assign(new WebInMemoryDatabaseAdapter(), { beginLibraryInteraction: vi.fn(() => vi.fn()) });
    vi.spyOn(DatabaseService, 'getInstance').mockReturnValue(db as unknown as DatabaseService);
    const books = new BookRepository(db), a = await books.insert(synthetic()), b = await books.insert(synthetic('Outra obra'));
    return { db, a, b, service: new PersonalEntryService(db) };
  }
  it('creates from the book card, links a second book without duplication, and reuses filtered Journey for CRUD', async () => {
    const { db, a, b, service } = await catalog();
    const renderer = mount(<ContextualEntryProvider palette={palette} books={[a, b]}><BookEntriesSection book={a} palette={palette} /></ContextualEntryProvider>);
    await act(async () => { await new Promise(resolve => setImmediate(resolve)); });
    expect(text(renderer.root)).toContain(j.noBookEntries);
    await click(renderer.root, j.addEntry);
    expect(text(renderer.root.findByType(PersonalEntryForm))).toContain(a.titulo);
    await change(renderer.root.findByType('textarea'), 'Ideia em duas obras\n\n🌳');
    await click(renderer.root, j.bookSearch);
    const candidate = renderer.root.findAllByType('button').find(node => text(node).includes(b.titulo))!;
    await act(async () => { candidate.props.onClick(); }); await submit(renderer.root);
    const [entry] = await service.list(); expect(await service.list({ bookUuid: a.uuid })).toEqual([entry]); expect(await service.list({ bookUuid: b.uuid })).toEqual([entry]);
    expect(await service.listBooks(entry.uuid)).toHaveLength(2);
    await click(renderer.root, j.viewBookEntries);
    expect(renderer.root.findByType(JourneyScreen).props.bookContext).toEqual(a);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 210)); });
    expect(renderer.root.findAllByProps({role:'tablist'})).toHaveLength(0);
    await act(async () => { renderer.root.findAllByType('button').find(node => node.props['aria-label']?.startsWith(j.readMore))!.props.onClick(); });
    await click(renderer.root, t.common.edit); await change(renderer.root.findByType('textarea'), 'Texto editado'); await submit(renderer.root);
    expect((await service.list({ bookUuid: b.uuid }))[0].body).toBe('Texto editado');
    expect((await new BookRepository(db).getById(a.id))?.status_leitura).toBe('quero_ler');
  });
  it('preselects current location/source, preserves failed text and cancels without a write; stale library cannot open a form', async () => {
    const { a, b, service } = await catalog();
    let open!: (request: EntryContext) => Promise<'saved' | 'cancelled'>;
    function Trigger() { open = useContextualEntry()!.createEntry; return null; }
    const renderer = mount(<ContextualEntryProvider palette={palette} books={[a, b]}><Trigger /></ContextualEntryProvider>);
    const context: EntryContext = { catalogId: 'original', bookId: a.id, bookUuid: a.uuid!, source: 'audio', readingAnchor: { type: 'audio_seconds', value: 5075.25 } };
    let result!: ReturnType<typeof open>; await act(async () => { result = open(context); });
    expect(text(renderer.root)).toContain('1:24:35');
    expect(renderer.root.findAllByType('select').find(node => node.props.value === a.uuid)!.props.disabled).toBe(true);
    await change(renderer.root.findByType('textarea'), 'Rascunho conservado\n🌳');
    vi.spyOn(PersonalEntryService.prototype, 'saveWithBooks').mockRejectedValueOnce(new Error('Synthetic persistence failure'));
    await submit(renderer.root); expect(text(renderer.root)).toContain(j.saveError); expect(renderer.root.findByType('textarea').props.value).toBe('Rascunho conservado\n🌳');
    await click(renderer.root, t.common.cancel); await click(renderer.root, j.discard); expect(await result).toBe('cancelled'); expect(await service.list()).toEqual([]);
    scope.catalog = 'other'; await expect(open(context)).rejects.toThrow('CONTEXT_CHANGED'); expect(renderer.root.findAllByType(PersonalEntryForm)).toHaveLength(0);
  });
  it('rejects a changed source identity and an ambiguous contextual anchor in the existing transaction', async () => {
    const { a, b, service } = await catalog();
    const input = { type:'note' as const, body:'Texto', readingAnchor:{type:'pdf_page' as const, value:3} };
    await expect(service.saveWithBooks(null, input, [a.uuid!, b.uuid!], b.uuid!, { bookId:a.id, bookUuid:a.uuid! })).rejects.toThrow('INVALID_REFERENCE');
    await expect(service.saveWithBooks(null, input, [a.uuid!], a.uuid!, { bookId:b.id, bookUuid:a.uuid! })).rejects.toThrow('INVALID_REFERENCE');
    expect(await service.list()).toEqual([]);
  });
});
