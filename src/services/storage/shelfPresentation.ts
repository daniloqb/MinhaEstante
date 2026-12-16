import type {BookFormat, GroupByMode, ShelfTab, SortOption, ViewMode} from '../../types/book';

export interface ShelfPresentation {
  groupBy: GroupByMode;
  sortBy: SortOption;
  viewMode: ViewMode;
  textQuery: string;
  selectedYear: number | null;
  selectedGenre: string | null;
  selectedRatingMin: number | null;
  selectedFormat: BookFormat | null;
}
export interface LoanPresentation {activeTab: 'ativos' | 'historico'; searchQuery: string}
export const shelfPresentationTabs = ['todos', 'lido', 'quero_ler', 'ebook'] as const;
export type PresentationTab = typeof shelfPresentationTabs[number];
export function presentationTab(tab: ShelfTab): PresentationTab {return tab === 'meus_livros' ? 'todos' : tab;}
export function defaultShelfPresentation(tab: ShelfTab): ShelfPresentation {
  return {groupBy: tab === 'lido' ? 'ANO' : 'NENHUM', sortBy: tab === 'lido' ? 'DATA_LEITURA' : 'TITULO',
    viewMode: 'CAPAS', textQuery: '', selectedYear: null, selectedGenre: null, selectedRatingMin: null, selectedFormat: null};
}
export function validateShelfPresentation(value: unknown, tab: ShelfTab): ShelfPresentation {
  const defaults = defaultShelfPresentation(tab);
  if (!value || typeof value !== 'object') return defaults;
  const row = value as Partial<ShelfPresentation>;
  return {
    groupBy: ['NENHUM', 'ANO', 'AUTOR', 'GENERO'].includes(row.groupBy!) ? row.groupBy! : defaults.groupBy,
    sortBy: ['DATA_LEITURA', 'TITULO', 'AUTOR', 'NOTA', 'DATA_CADASTRO'].includes(row.sortBy!) ? row.sortBy! : defaults.sortBy,
    viewMode: row.viewMode === 'LISTA' ? 'LISTA' : 'CAPAS',
    textQuery: typeof row.textQuery === 'string' ? row.textQuery.slice(0, 2000) : '',
    selectedGenre: typeof row.selectedGenre === 'string' && row.selectedGenre ? row.selectedGenre.slice(0, 300) : null,
    selectedYear: Number.isInteger(row.selectedYear) && row.selectedYear! >= 1900 && row.selectedYear! <= new Date().getFullYear() ? row.selectedYear! : null,
    selectedRatingMin: typeof row.selectedRatingMin === 'number' && Number.isFinite(row.selectedRatingMin) && row.selectedRatingMin >= 0 && row.selectedRatingMin <= 10 ? row.selectedRatingMin : null,
    selectedFormat: ['fisico', 'ebook', 'audiolivro'].includes(row.selectedFormat!) ? row.selectedFormat! : null,
  };
}
