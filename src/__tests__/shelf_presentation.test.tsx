import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {beforeEach, afterEach, describe, it, expect, vi} from 'vitest';
import {BookStorage} from '../services/storage';
import {defaultShelfPresentation} from '../services/storage/shelfPresentation';
import {selectShelfBooks, groupShelfBooks} from '../features/shelf/presentation';
import {HomeScreen, type HomeScreenProps} from '../screens/HomeScreen';
import {ShelfTabs} from '../components/ShelfTabs';
import {ShelfTabButton} from '../components/ShelfTabButton';
import ReadingArea from '../components/ReadingArea';
import {FilterModal} from '../components/FilterModal';
import {I18nProvider} from '../i18n/I18nContext';
import {TRANSLATIONS} from '../i18n/translations';
import {DarkWalnutPalette as palette} from '../theme/woodTheme';
import type {Book, ShelfTab} from '../types/book';

// Only the native gate is replaced for the navigation order test. No native claims.
vi.mock('../components/ReadingFeatureGate', () => ({ReadingFeatureGate: () =>
  <ShelfTabButton palette={palette} label="Lendo" count={3}/> }));
class Store {
  data = new Map<string, string>();
  getItem(key: string) {return this.data.get(key) ?? null;}
  setItem(key: string, value: string) {this.data.set(key, value);}
  removeItem(key: string) {this.data.delete(key);}
}
const book = (id: number, titulo: string, extra: Partial<Book> = {}): Book => ({
  id, titulo, origem: 'manual', autores: ['Synthetic author'], generos: ['Romance'],
  tenho_fisico: true, status_leitura: 'lido', dataCadastro: id, dataAtualizacao: id, ...extra,
});
beforeEach(() => vi.stubGlobal('localStorage', new Store()));
afterEach(() => {vi.unstubAllGlobals();vi.restoreAllMocks();});
const render = (element: React.ReactNode) => renderToStaticMarkup(<I18nProvider>{element}</I18nProvider>);

describe('Shelf presentation preferences in the existing storage', () => {
  it('uses the requested initial grouping and order without global choices', () => {
    for (const tab of ['todos', 'meus_livros', 'quero_ler'] as ShelfTab[])
      expect(BookStorage.loadShelfPresentation(tab)).toMatchObject({groupBy: 'NENHUM', sortBy: 'TITULO', viewMode: 'CAPAS'});
    expect(BookStorage.loadShelfPresentation('lido')).toMatchObject({groupBy: 'ANO', sortBy: 'DATA_LEITURA'});
  });
  it('persists all applicable filters independently across tabs and reopening', () => {
    const owned = {...defaultShelfPresentation('todos'), groupBy: 'GENERO' as const, sortBy: 'NOTA' as const,
      viewMode: 'LISTA' as const, textQuery: 'Synthetic', selectedYear: 2025, selectedGenre: 'Romance', selectedRatingMin: 8, selectedFormat: 'ebook' as const};
    BookStorage.saveShelfPresentation('todos', owned, 'isolated-a');
    BookStorage.saveShelfPresentation('lido', {...defaultShelfPresentation('lido'), groupBy: 'AUTOR'}, 'isolated-a');
    expect(BookStorage.loadShelfPresentation('todos', 'isolated-a')).toEqual(owned);
    expect(BookStorage.loadShelfPresentation('meus_livros', 'isolated-a')).toEqual(owned);
    expect(BookStorage.loadShelfPresentation('quero_ler', 'isolated-a')).toEqual(defaultShelfPresentation('quero_ler'));
  });
  it('keeps catalog preferences isolated, including loan search and active/history choice', () => {
    BookStorage.saveShelfPresentation('todos', {...defaultShelfPresentation('todos'), groupBy: 'AUTOR'}, 'catalog-a');
    BookStorage.saveLoanPresentation({activeTab: 'historico', searchQuery: 'Synthetic borrower'}, 'catalog-a');
    expect(BookStorage.loadShelfPresentation('todos', 'catalog-b')).toEqual(defaultShelfPresentation('todos'));
    expect(BookStorage.loadLoanPresentation('catalog-b')).toEqual({activeTab: 'ativos', searchQuery: ''});
    expect(BookStorage.loadLoanPresentation('catalog-a')).toEqual({activeTab: 'historico', searchQuery: 'Synthetic borrower'});
  });
  it('transitions legacy global choices only once to original/Meus Livros without changing old keys', () => {
    BookStorage.saveGroupBy('AUTOR');BookStorage.saveSortBy('NOTA');BookStorage.saveViewMode('LISTA');
    expect(BookStorage.loadShelfPresentation('todos')).toMatchObject({groupBy: 'AUTOR', sortBy: 'NOTA', viewMode: 'LISTA'});
    expect(BookStorage.loadShelfPresentation('lido')).toEqual(defaultShelfPresentation('lido'));
    expect(BookStorage.loadShelfPresentation('todos', 'restored-synthetic')).toEqual(defaultShelfPresentation('todos'));
    BookStorage.saveShelfPresentation('todos', defaultShelfPresentation('todos'));
    BookStorage.saveGroupBy('GENERO');
    expect(BookStorage.loadShelfPresentation('todos')).toEqual(defaultShelfPresentation('todos'));
    expect(BookStorage.loadGroupBy()).toBe('GENERO');
  });
  it('ignores invalid preference fields and keeps the shelf usable when storage fails', () => {
    localStorage.setItem('minha_estante_shelf_v1:original:lido', JSON.stringify({version: 1, preferences: {
      groupBy: 'UNKNOWN', sortBy: 'UNKNOWN', selectedYear: -1, selectedRatingMin: 99, selectedFormat: 'mp4', textQuery: 9}}));
    expect(BookStorage.loadShelfPresentation('lido')).toEqual(defaultShelfPresentation('lido'));
    localStorage.setItem('minha_estante_shelf_v1:original:todos', 'invalid json');
    expect(BookStorage.loadShelfPresentation('todos')).toEqual(defaultShelfPresentation('todos'));
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {throw new Error('Synthetic quota');});
    expect(() => BookStorage.saveShelfPresentation('todos', defaultShelfPresentation('todos'))).not.toThrow();
  });
  it('reopens persisted choices without in-memory state', async () => {
    const value = {...defaultShelfPresentation('quero_ler'), groupBy: 'AUTOR' as const, sortBy: 'DATA_CADASTRO' as const};
    BookStorage.saveShelfPresentation('quero_ler', value, 'persistent-synthetic');
    vi.resetModules();
    const {BookStorage: reopened} = await import('../services/storage');
    expect(reopened.loadShelfPresentation('quero_ler', 'persistent-synthetic')).toEqual(value);
    const {bindStartupCatalog} = await import('../services/library/activeCatalog');
    bindStartupCatalog('persistent-synthetic');
    expect(reopened.loadShelfPresentation('quero_ler')).toEqual(value);
    expect(reopened.loadShelfPresentation('quero_ler', 'original')).toEqual(defaultShelfPresentation('quero_ler'));
  });
});

describe('Existing selection, whole-collection sorting and grouping', () => {
  it('sorts the whole ungrouped collection and updates additions/removals without mutating books', () => {
    const input = [book(3, 'Zulu'), book(1, 'Alfa'), book(2, 'Beta')], saved = JSON.stringify(input);
    const prefs = defaultShelfPresentation('todos');
    expect(selectShelfBooks(input, 'todos', prefs).map(b => b.titulo)).toEqual(['Alfa', 'Beta', 'Zulu']);
    expect(selectShelfBooks([...input, book(4, 'Delta')], 'todos', prefs).map(b => b.titulo)).toEqual(['Alfa', 'Beta', 'Delta', 'Zulu']);
    expect(selectShelfBooks(input.filter(b => b.id !== 1), 'todos', prefs).map(b => b.titulo)).toEqual(['Beta', 'Zulu']);
    expect(groupShelfBooks(input, 'NENHUM', 'todos')).toEqual([]);
    expect(JSON.stringify(input)).toBe(saved);
  });
  it('preserves membership, modality and the combined text/year/genre/rating predicates', () => {
    const input = [book(1, 'A', {formatos: ['ebook'], anoLeitura: 2025, nota: 9, observacoes: 'Synthetic match'}),
      book(2, 'B', {formatos: ['fisico'], anoLeitura: 2025, nota: 9, observacoes: 'Synthetic match'}),
      book(3, 'C', {tenho_fisico: false, status_leitura: 'quero_ler'})];
    const filters = {...defaultShelfPresentation('todos'), selectedFormat: 'ebook' as const, selectedYear: 2025,
      selectedRatingMin: 8, selectedGenre: 'romance', textQuery: 'synthetic match'};
    expect(selectShelfBooks(input, 'todos', filters).map(b => b.id)).toEqual([1]);
    expect(selectShelfBooks(input, 'quero_ler', defaultShelfPresentation('quero_ler')).map(b => b.id)).toEqual([3]);
  });
  it('preserves descending year groups, first author/genre, missing dates and the existing month-first reading order', () => {
    const input = [book(1, 'March', {anoLeitura: 2025, mesLeitura: 3, autores: ['Z', 'A'], generos: ['Z', 'A']}),
      book(2, 'No date'), book(3, 'January', {anoLeitura: 2024, mesLeitura: 1}),
      book(4, 'Year only', {anoLeitura: 2026})];
    const selected = selectShelfBooks(input, 'lido', defaultShelfPresentation('lido'));
    expect(selected.map(b => b.titulo)).toEqual(['January', 'March', 'No date', 'Year only']);
    expect(groupShelfBooks(selected, 'ANO', 'lido').map(([key]) => key)).toEqual([2026, 2025, 2024, null]);
    expect(groupShelfBooks([input[0]], 'AUTOR', 'lido')[0][0]).toBe('Z');
    expect(groupShelfBooks([input[0]], 'GENERO', 'lido')[0][0]).toBe('Z');
    expect(groupShelfBooks([book(5, 'Published', {anoPublicacao: 2000})], 'ANO', 'todos')[0][0]).toBe(2000);
    expect(groupShelfBooks([book(5, 'Published', {anoPublicacao: 2000})], 'ANO', 'lido')[0][0]).toBeNull();
  });
});

describe('Shelf components preserve the existing appearance outside the allowed changes', () => {
  const props: HomeScreenProps = {
    palette, books: [book(1, 'Synthetic cover')], allBooks: [book(1, 'Synthetic cover')], statusTab: 'todos',
    onStatusTabChange: () => {}, viewMode: 'CAPAS', onViewModeChange: () => {}, groupBy: 'NENHUM',
    onGroupByChange: () => {}, sortOption: 'TITULO', onSortChange: () => {}, searchQuery: '', onSearchQueryChange: () => {},
    selectedYear: null, onYearFilterChange: () => {}, selectedGenre: null, onGenreFilterChange: () => {},
    selectedRatingMin: null, onRatingFilterChange: () => {}, onClearFilters: () => {}, onSelectBook: () => {},
    onOpenQuickAction: () => {}, onOpenFiltersModal: () => {}, onAddBookClick: () => {},
  };
  it('renders the five tabs in the requested sequence with the same counter markup', () => {
    const html = render(<ShelfTabs palette={palette} books={props.books} selected="todos" onSelect={() => {}}/>);
    const labels = ['Meus Livros', 'Lendo', 'Lido', 'Quero Ler', 'Emprestado'];
    let position = -1;
    for (const label of labels) {const next = html.indexOf('>'+label+'<', position + 1);expect(next).toBeGreaterThan(position);position = next;}
    expect(html.match(/tabular-nums/g)).toHaveLength(5);
    expect(html).not.toMatch(/Lendo\s*\(/);
    const reading = render(<ReadingArea mode="navigation" palette={palette}/>);
    expect(reading).toContain('tabular-nums');expect(reading).toContain('>0</span>');expect(reading).not.toContain('(0)');
  });
  it('adds None with translations and keeps the existing grouping choices', () => {
    for (const translation of Object.values(TRANSLATIONS)) expect(translation.home.groupNone).toBeTruthy();
    const html = render(<FilterModal palette={palette} isOpen onDismiss={() => {}} groupBy="NENHUM"
      onGroupByChange={() => {}} sortOption="TITULO" onSortChange={() => {}} selectedRatingMin={null}
      onRatingFilterChange={() => {}} selectedYear={null} onYearFilterChange={() => {}} onClearFilters={() => {}}/>);
    for (const label of ['Nenhum', 'Ano de leitura', 'Autor', 'Gênero']) expect(html).toContain('>'+label+'<');
  });
  it('uses the existing actionable 108 × 160 covers in the responsive grid without group headings', () => {
    const html = render(<HomeScreen {...props}/>);
    expect(html).toContain('repeat(auto-fill, minmax(108px, 1fr))');
    expect(html).toContain('width:108px');expect(html).toContain('height:160px');
    expect(html).toContain('role="button"');expect(html).not.toContain('1 título');
    for (const groupBy of ['ANO', 'AUTOR', 'GENERO'] as const) {
      const grouped = render(<HomeScreen {...props} groupBy={groupBy}/>);
      expect(grouped).toContain('1 título');expect(grouped).toContain('overflow-x-auto');
      expect(grouped).not.toContain('grid-template-columns');
    }
  });
});
