import React, { act } from 'react';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JourneyScreen } from '../screens/JourneyScreen';
import { PersonalEntryForm } from '../components/journey/PersonalEntryForm';
import { JourneyDialog } from '../components/journey/JourneyDialog';
import { StatsScreen } from '../screens/StatsScreen';
import { PersonalEntryService } from '../services/journey/PersonalEntryService';
import { BookRepository } from '../services/database/bookRepository';
import { WebInMemoryDatabaseAdapter } from '../services/database/databaseService';
import { WebPersistentDatabaseAdapter } from '../services/database/webPersistentDatabaseAdapter';
import { BookStorage } from '../services/storage';
import { TransactionalSqliteTestDatabase } from './helpers/TransactionalSqliteTestDatabase';
import { TestRecords, testLocks } from './helpers/OpfsTestBackend';
import { TRANSLATIONS } from '../i18n/translations';
import { DarkWalnutPalette as palette } from '../theme/woodTheme';
import type { Book } from '../types/book';
import type { PersonalEntry, PersonalEntryType } from '../types/personalEntry';

const scope = vi.hoisted(() => ({ catalog: 'original' }));
vi.mock('../services/library/activeCatalog', () => ({ activeCatalogId: () => scope.catalog }));
vi.mock('../i18n/I18nContext', async () => {
  const { TRANSLATIONS: translations } = await import('../i18n/translations');
  return { useI18n: () => ({ t: translations['pt-BR'], locale: 'pt-BR' }) };
});
const t = TRANSLATIONS['pt-BR'], j = t.journey;
const sample = (title = 'Obra sintética'): Omit<Book, 'id'> => ({ uuid: crypto.randomUUID(), titulo: title, autores: ['Autoria de teste'], generos: [], origem: 'manual', tenho_fisico: false, status_leitura: 'nenhum', dataCadastro: 1, dataAtualizacao: 1 });
let renders: ReactTestRenderer[] = [];
function mount(element: React.ReactElement) {
  let renderer!: ReactTestRenderer;
  act(() => { renderer = create(element, { createNodeMock: node => node.type === 'dialog' ? { showModal: vi.fn(), close: vi.fn() } : { focus: vi.fn() } }); });
  renders.push(renderer); return renderer;
}
function text(node: ReactTestInstance | string): string { return typeof node === 'string' ? node : node.children.map(text).join(''); }
function button(root: ReactTestInstance, label: string) {
  return root.findAllByType('button').find(node => text(node) === label)!;
}
async function click(root: ReactTestInstance, label: string) { await act(async () => { button(root, label).props.onClick(); }); }
async function change(node: ReactTestInstance, value: string | boolean) { await act(async () => { node.props.onChange({ target: { value, checked: value } }); }); }
async function flushList() { await act(async () => { await vi.advanceTimersByTimeAsync(200); }); }
async function submit(root: ReactTestInstance) { await act(async () => { root.findByType('form').props.onSubmit({ preventDefault() {} }); await new Promise(resolve => setImmediate(resolve)); }); }
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
beforeEach(() => {
  scope.catalog = 'original';
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', { activeElement: null });
  vi.stubGlobal('HTMLElement', class {});
  vi.stubGlobal('window', new EventTarget());
});
afterEach(() => {
  act(() => { renders.forEach(renderer => renderer.unmount()); }); renders = [];
  vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});

// Short directed transaction checks on the same repositories used by the UI.
// Desktop SQLite and Web CAS are not native Android tests.
describe.each(['SQLite desktop', 'Web CAS'] as const)('Atomic form saves — %s', kind => {
  it('saves books and primary together; preserves link identity, dates, connections and clears primary', async () => {
    const db = kind === 'SQLite desktop' ? new TransactionalSqliteTestDatabase() : new WebPersistentDatabaseAdapter(new TestRecords(), testLocks());
    try {
      const service = new PersonalEntryService(db), books = new BookRepository(db);
      const a = await books.insert(sample()), b = await books.insert(sample('Segunda obra'));
      const entry = await service.saveWithBooks(null, { type: 'quote', body: '  Ação 漢字 🌳\n\nParágrafo  '.repeat(1000) }, [a.uuid!, b.uuid!], b.uuid!);
      expect(entry.homeEligible).toBe(false);
      const before = await service.listBooks(entry.uuid);
      const related = await service.create({ type: 'free', body: 'Outro registro' });
      await service.connect(entry.uuid, related.uuid, 'related');
      const edited = await service.saveWithBooks(entry.uuid, { type: 'reflection', body: entry.body, homeEligible: false, sourceAttribution: null, openQuestion: true }, [b.uuid!], null);
      expect(edited.createdAt).toBe(entry.createdAt); expect(edited.body).toBe(entry.body);
      expect(await service.listBooks(entry.uuid)).toEqual([{ ...before.find(link => link.bookUuid === b.uuid)!, isPrimary: false }]);
      expect(await service.listConnections(entry.uuid)).toHaveLength(1);
      await service.delete(entry.uuid);
      expect(await books.getById(a.id)).toBeTruthy(); expect(await books.getById(b.id)).toBeTruthy();
      expect(await service.get(related.uuid)).toBeTruthy();
    } finally { await db.close(); }
  });
  it('rolls back text and associations after an invalid book on create and edit', async () => {
    const db = kind === 'SQLite desktop' ? new TransactionalSqliteTestDatabase() : new WebPersistentDatabaseAdapter(new TestRecords(), testLocks());
    try {
      const service = new PersonalEntryService(db), book = await new BookRepository(db).insert(sample());
      await expect(service.saveWithBooks(null, { type: 'note', body: 'Novo' }, [book.uuid!, 'missing-book'], null)).rejects.toThrow();
      expect(await service.list()).toEqual([]);
      const entry = await service.saveWithBooks(null, { type: 'note', body: 'Original' }, [book.uuid!], book.uuid!);
      const links = await service.listBooks(entry.uuid);
      await expect(service.saveWithBooks(entry.uuid, { type: 'note', body: 'Alterado' }, ['missing-book'], null)).rejects.toThrow();
      expect(await service.get(entry.uuid)).toEqual(entry); expect(await service.listBooks(entry.uuid)).toEqual(links);
    } finally { await db.close(); }
  });
});

describe('Minha Jornada interface', () => {
  it('creates all four types with long Unicode, manual books, quote opt-in and reflection-only question', async () => {
    const db = new WebInMemoryDatabaseAdapter(), service = new PersonalEntryService(db);
    const book = await new BookRepository(db).insert(sample());
    const onOpenBook = vi.fn();
    const renderer = mount(<JourneyScreen palette={palette} books={[book]} stats={BookStorage.computeStats([book])} catalogId="original" service={service} onOpenBook={onOpenBook} />);
    await flushList();
    for (const type of ['note', 'quote', 'reflection', 'free'] as PersonalEntryType[]) {
      await click(renderer.root, j.newEntry);
      let form = renderer.root.findByType(PersonalEntryForm);
      await change(form.findAllByType('select')[0], type);
      await change(form.findByType('textarea'), `  ${type} · ação 漢字 🌳\n\nOutra linha  `.repeat(200));
      form = renderer.root.findByType(PersonalEntryForm);
      expect(text(form).includes(j.homeEligible)).toBe(type === 'quote');
      expect(text(form).includes(j.openQuestion)).toBe(type === 'reflection');
      if (type === 'quote') {
        const option = form.findAllByType('label').find(node => text(node) === j.homeEligible)!.findByType('input');
        expect(option.props.checked).toBe(false);
        await change(option, true);
      }
      if (type === 'reflection') await change(form.findAllByType('label').find(node => text(node) === j.openQuestion)!.findByType('input'), true);
      await click(form, j.bookSearch);
      await change(form.findAllByType('input').find(node => node.props.type === 'search')!, 'Autoria de teste');
      const bookButton = form.findAllByType('button').find(node => text(node).includes(book.titulo))!;
      await act(async () => { bookButton.props.onClick(); });
      await submit(renderer.root);
      await flushList();
      const saved = (await service.list({ type }))[0];
      expect(saved.body).toBe(`  ${type} · ação 漢字 🌳\n\nOutra linha  `.repeat(200));
      expect((await service.listBooks(saved.uuid))[0].bookUuid).toBe(book.uuid);
      expect(saved.homeEligible).toBe(type === 'quote');
      expect(saved.openQuestion).toBe(type === 'reflection');
    }
    expect(await service.list()).toHaveLength(4);
    await click(renderer.root, j.quotes); await flushList();
    expect(renderer.root.findAllByType('button').filter(node => node.props['aria-label']?.startsWith(j.readMore))).toHaveLength(1);
    await click(renderer.root, j.reflections); await flushList();
    expect(text(renderer.root)).toContain(j.onlyOpen);
    await change(renderer.root.findAllByType('label').find(node => text(node) === j.onlyOpen)!.findByType('input'), true);
    await flushList();
    expect(renderer.root.findAllByType('button').filter(node => node.props['aria-label']?.startsWith(j.readMore))).toHaveLength(1);
    await click(renderer.root, j.trajectory);
    expect(renderer.root.findByType(StatsScreen).props.stats).toEqual(BookStorage.computeStats([book]));
    expect(renderer.root.findAllByType('header')).toHaveLength(1);
    await db.close();
  });
  it('opens full text, navigates to a book, edits, confirms deletion and preserves books', async () => {
    const db = new WebInMemoryDatabaseAdapter(), service = new PersonalEntryService(db);
    const book = await new BookRepository(db).insert(sample());
    const entry = await service.saveWithBooks(null, { type: 'quote', body: 'Longo\n'.repeat(1000), homeEligible: true }, [book.uuid!], book.uuid!);
    const onOpenBook = vi.fn();
    const renderer = mount(<JourneyScreen palette={palette} books={[book]} stats={BookStorage.computeStats([book])} catalogId="original" service={service} onOpenBook={onOpenBook} />);
    await flushList();
    expect(text(renderer.root)).not.toContain(entry.body);
    await act(async () => { renderer.root.findAllByType('button').find(node => node.props['aria-label']?.startsWith(j.readMore))!.props.onClick(); });
    expect(text(renderer.root.findByType(JourneyDialog))).toContain(entry.body);
    await click(renderer.root, `${book.titulo} · ${j.primary}`); expect(onOpenBook).toHaveBeenCalledWith(book);
    await click(renderer.root, t.common.edit);
    await change(renderer.root.findByType('textarea'), 'Editado\n\ncom acentuação');
    await submit(renderer.root); await flushList();
    expect((await service.get(entry.uuid))?.createdAt).toBe(entry.createdAt);
    await act(async () => { renderer.root.findAllByType('button').find(node => node.props['aria-label']?.startsWith(j.readMore))!.props.onClick(); });
    await click(renderer.root, t.common.delete);
    expect(await service.get(entry.uuid)).not.toBeNull();
    await click(renderer.root.findAllByType('dialog')[1], t.common.delete); await flushList();
    expect(await service.get(entry.uuid)).toBeNull(); expect(await new BookRepository(db).getById(book.id)).toBeTruthy();
    await db.close();
  });
  it('keeps a failed draft, prevents duplicate submissions and confirms back/cancel with unsaved edits', async () => {
    const pending = deferred<void>();
    const onSave = vi.fn().mockRejectedValueOnce(new Error('synthetic persistence failure')).mockImplementation(() => pending.promise);
    const onCancel = vi.fn();
    const renderer = mount(<PersonalEntryForm palette={palette} books={[]} entry={null} links={[]} defaultType="free" onSave={onSave} onCancel={onCancel} />);
    await change(renderer.root.findByType('textarea'), 'Texto preservado\n\n🌳');
    await submit(renderer.root);
    expect(text(renderer.root)).toContain(j.saveError);
    expect(renderer.root.findByType('textarea').props.value).toBe('Texto preservado\n\n🌳');
    await act(async () => { renderer.root.findByType(JourneyDialog).props.onCancel(); });
    expect(onCancel).not.toHaveBeenCalled(); expect(text(renderer.root)).toContain(j.discardTitle);
    await click(renderer.root, j.keepEditing);
    await act(async () => {
      const form = renderer.root.findByType('form'); form.props.onSubmit({preventDefault(){}}); form.props.onSubmit({preventDefault(){}});
    });
    expect(onSave).toHaveBeenCalledTimes(2);
    await act(async () => { pending.resolve(); });
    await click(renderer.root, t.common.cancel); await click(renderer.root, j.discard);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
  it('renders 20 previews progressively, filters via service and rejects late responses after catalog change', async () => {
    const db = new WebInMemoryDatabaseAdapter(), service = new PersonalEntryService(db);
    const entry = await service.create({ type: 'note', body: 'Texto grande\n'.repeat(100) });
    const entries = Array.from({length: 25}, (_, i) => ({ ...entry, uuid: crypto.randomUUID(), createdAt: entry.createdAt + i }));
    const late = deferred<PersonalEntry[]>();
    const list = vi.spyOn(service, 'list').mockResolvedValue(entries);
    const renderer = mount(<JourneyScreen palette={palette} books={[]} stats={BookStorage.computeStats([])} catalogId="original" service={service} onOpenBook={vi.fn()} />);
    await flushList();
    const cards = () => renderer.root.findAllByType('button').filter(node => node.props['aria-label']?.startsWith(j.readMore));
    expect(cards()).toHaveLength(20);
    await click(renderer.root, j.loadMore); expect(cards()).toHaveLength(25);
    list.mockReturnValueOnce(late.promise);
    await change(renderer.root.findByProps({ 'aria-label': j.search }), 'Busca'); await flushList();
    expect(list).toHaveBeenLastCalledWith({ query:'Busca' });
    scope.catalog = 'other-library';
    await act(async () => { renderer.update(<JourneyScreen palette={palette} books={[]} stats={BookStorage.computeStats([])} catalogId="other-library" service={service} onOpenBook={vi.fn()} />); });
    expect(cards()).toHaveLength(0);
    await act(async () => { late.resolve(entries); });
    expect(cards()).toHaveLength(0);
    await db.close();
  });
  it('supplies complete new labels in all six existing locales', () => {
    for (const translations of Object.values(TRANSLATIONS)) {
      expect(Object.keys(translations.journey).sort()).toEqual(Object.keys(j).sort());
      expect(Object.values(translations.journey).every(value => value.trim().length > 0)).toBe(true);
      expect(translations.nav.stats).toBe(translations.journey.title);
    }
  });
});
