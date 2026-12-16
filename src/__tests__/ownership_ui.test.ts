import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { App } from '../App';
import { ManualBookScreen } from '../screens/ManualBookScreen';
import { BookEditModal } from '../components/BookEditModal';
import { BookDetailScreen } from '../screens/BookDetailScreen';
import { BookOwnershipToggle } from '../components/BookOwnershipToggle';
import { QuickActionModal } from '../components/QuickActionModal';
import { SearchScreen } from '../screens/SearchScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { LandingHomeScreen } from '../screens/LandingHomeScreen';
import { HomeQuickLinks } from '../components/home/HomeQuickLinks';
import { NavigationBottomBar } from '../components/NavigationBottomBar';
import { BookCoverView } from '../components/BookCoverView';
import { PaperCard } from '../components/PaperCard';
import { BookStorage } from '../services/storage';
import { Book, ReadingStatus } from '../types/book';
import { DarkWalnutPalette as palette } from '../theme/woodTheme';
import { AVAILABLE_LOCALES, LocaleId } from '../i18n/types';
import { TRANSLATIONS } from '../i18n/translations';

// Real React renderer: state, effects and layout effects follow React's lifecycle.
// Screen boundaries are isolated to exercise each screen's own controls and App callbacks.
const hooks = vi.hoisted(() => ({ locale: 'pt-BR' as LocaleId, target: '' }));
vi.mock('../i18n/I18nContext', async () => {
  const { TRANSLATIONS: translations } = await import('../i18n/translations');
  return { useI18n: () => ({ t: translations[hooks.locale] }) };
});

vi.mock('../screens/ManualBookScreen', async (original) => {
  const actual = await original<typeof import('../screens/ManualBookScreen')>();
  const React = await import('react');
  return { ManualBookScreen: function ManualBookScreen(props: any) {
    return hooks.target === 'ManualBookScreen' ? React.createElement(actual.ManualBookScreen, props) : null;
  } };
});
vi.mock('../components/BookEditModal', async (original) => {
  const actual = await original<typeof import('../components/BookEditModal')>();
  const React = await import('react');
  return { BookEditModal: function BookEditModal(props: any) {
    return hooks.target === 'BookEditModal' ? React.createElement(actual.BookEditModal, props) : null;
  } };
});
vi.mock('../screens/BookDetailScreen', async (original) => {
  const actual = await original<typeof import('../screens/BookDetailScreen')>();
  const React = await import('react');
  return { BookDetailScreen: function BookDetailScreen(props: any) {
    return hooks.target === 'BookDetailScreen' ? React.createElement(actual.BookDetailScreen, props) : null;
  } };
});
vi.mock('../screens/SearchScreen', async (original) => {
  const actual = await original<typeof import('../screens/SearchScreen')>();
  const React = await import('react');
  return { SearchScreen: function SearchScreen(props: any) {
    return hooks.target === 'SearchScreen' ? React.createElement(actual.SearchScreen, props) : null;
  } };
});
vi.mock('../screens/LandingHomeScreen', async (original) => {
  const actual = await original<typeof import('../screens/LandingHomeScreen')>();
  const React = await import('react');
  return { LandingHomeScreen: function LandingHomeScreen(props: any) {
    return hooks.target === 'LandingHomeScreen' ? React.createElement(actual.LandingHomeScreen, props) : null;
  } };
});
vi.mock('../screens/HomeScreen', async (original) => {
  const actual = await original<typeof import('../screens/HomeScreen')>();
  const React = await import('react');
  return { HomeScreen: function HomeScreen(props: any) {
    return hooks.target === 'HomeScreen' ? React.createElement(actual.HomeScreen, props) : null;
  } };
});
vi.mock('../services/nativeService', () => ({NativeService: {
  initNativeEnvironment: vi.fn(), registerBackButton: () => () => {},
}}));
vi.mock('../components/OfflineIndicator', () => ({OfflineIndicator: () => null}));
const mounted: ReactTestRenderer[] = [];
function mount(component: React.ElementType, props: any) {
  hooks.target = new Map<React.ElementType, string>([[ManualBookScreen, 'ManualBookScreen'], [BookEditModal, 'BookEditModal'], [BookDetailScreen, 'BookDetailScreen'], [SearchScreen, 'SearchScreen'], [LandingHomeScreen, 'LandingHomeScreen']]).get(component) ?? '';
  let renderer!: ReactTestRenderer;
  act(() => { renderer = create(React.createElement(component, props)); });
  mounted.push(renderer);
  return () => renderer.root;
}
function elements(node: ReactTestInstance | string): ReactTestInstance[] {
  return typeof node === 'string' ? [] : [node, ...node.children.flatMap(elements)];
}
function callbacks(props: any): any {
  return new Proxy({...props}, {get(target, key) {
    const value = target[key];
    if (typeof value !== 'function' || !String(key).startsWith('on')) return value;
    return (...args: any[]) => {
      let result: any;
      act(() => { result = value(...args); });
      return result;
    };
  }});
}
function componentProps(tree: ReactTestInstance, type: any): any {
  const element = elements(tree).find((e) => e.type === type);
  expect(element, `Componente ${type.name} disponível`).toBeDefined();
  return callbacks(element!.props);
}
function content(node: ReactTestInstance | string): string {
  return typeof node === 'string' ? node : node.children.map(content).join('');
}
function button(tree: ReactTestInstance, label: string): any {
  const found = elements(tree).find((e) => e.type === 'button' && content(e).trim() === label);
  expect(found, `Botão ${label} disponível`).toBeDefined();
  return callbacks(found!.props);
}
const sample: Book = {
  id: 1, uuid: 'synthetic-ui-book', origem: 'manual', titulo: 'Obra sintética', autores: ['Autor de teste'], generos: [],
  formato: 'ebook', formatos: ['ebook'], tenho_fisico: false, status_leitura: 'nenhum',
  nota: 8, anoLeitura: 2025, mesLeitura: 2, capaLocalPath: 'covers/synthetic.jpg',
  emprestimo: { nomePessoa: 'Pessoa de teste', dataEmprestimo: '2026-01-01', dataDevolucao: '2026-01-31' },
  dataCadastro: 1000, dataAtualizacao: 1000,
};

beforeEach(() => {
  hooks.locale = 'pt-BR';
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const events = new EventTarget();
  vi.stubGlobal('window', Object.assign(events, {
    scrollY: 0, scrollTo: vi.fn(), history: {pushState: vi.fn(), replaceState: vi.fn()},
    matchMedia: () => ({matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn()}),
  }));
  vi.stubGlobal('document', Object.assign(new EventTarget(), {querySelectorAll: () => [], visibilityState: 'visible'}));
  vi.spyOn(BookStorage, 'loadBooksFromDatabase').mockResolvedValue([]);
  vi.spyOn(BookStorage, 'shouldImportLegacyCatalog').mockResolvedValue(false);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() });
});
afterEach(() => { act(() => { mounted.splice(0).forEach(renderer => renderer.unmount()); }); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('Cadastro, edição e detalhes: callbacks reais de posse e modalidades', () => {
  it.each([
    { tab: undefined, owned: false }, { tab: 'lido', owned: false }, { tab: 'quero_ler', owned: false },
    { tab: 'todos', owned: true }, { tab: 'meus_livros', owned: true },
  ])('novo cadastro na origem $tab inicia posse=$owned e permite alterá-la', ({ tab, owned }) => {
    const render = mount(ManualBookScreen, { palette, initialTab: tab, onSave: vi.fn(), onBack: vi.fn() });
    expect(componentProps(render(), BookOwnershipToggle).owned).toBe(owned);
    componentProps(render(), BookOwnershipToggle).onChange();
    expect(componentProps(render(), BookOwnershipToggle).owned).toBe(!owned);
  });
  for (const [name, component, bookProp] of [
    ['cadastro', ManualBookScreen, 'initialBook'], ['edição', BookEditModal, 'book'],
  ] as const) {
    it.each([true, false])(`${name}: alternar modalidades preserva posse=%s; salvar sem posse/status é permitido`, async (owned) => {
      const onSave = vi.fn();
      const render = mount(component, {
        palette, [bookProp]: { ...sample, tenho_fisico: owned }, isOpen: true,
        onSave, onDismiss: vi.fn(), onBack: vi.fn(), onDelete: vi.fn(),
      });
      expect(componentProps(render(), BookOwnershipToggle).owned).toBe(owned);
      button(render(), 'Físico').onClick();
      expect(componentProps(render(), BookOwnershipToggle).owned).toBe(owned);
      button(render(), 'Físico').onClick();
      button(render(), 'Audiolivro').onClick();
      expect(componentProps(render(), BookOwnershipToggle).owned).toBe(owned);
      if (owned) componentProps(render(), BookOwnershipToggle).onChange();
      expect(componentProps(render(), BookOwnershipToggle).owned).toBe(false);
      if (name === 'cadastro') {
        componentProps(render(), (await import('../components/WoodTopAppBar')).WoodTopAppBar).actions.props.onClick();
      } else {
        button(render(), 'Salvar na Estante').onClick();
      }
      await Promise.resolve();
      expect(onSave).toHaveBeenCalledOnce();
      expect(onSave.mock.calls[0][0]).toMatchObject({
        uuid: sample.uuid, formatos: ['ebook', 'audiolivro'], tenho_fisico: false, status_leitura: 'nenhum',
        emprestimo: sample.emprestimo, capaLocalPath: sample.capaLocalPath,
      });
    });
  }

  it.each(['lendo', 'abandonado'] as ReadingStatus[])('edição preserva o status existente %s', async (status) => {
    const onSave = vi.fn();
    const render = mount(BookEditModal, { palette, book: { ...sample, status_leitura: status }, isOpen: true, onSave, onDismiss: vi.fn() });
    componentProps(render(), BookOwnershipToggle).onChange();
    button(render(), 'Salvar na Estante').onClick();
    await Promise.resolve();
    expect(onSave.mock.calls[0][0]).toMatchObject({ status_leitura: status, tenho_fisico: true, formatos: ['ebook'] });
  });

  it('detalhes alternam formato sem posse e oferecem o controle para audiolivros', () => {
    const onUpdateBook = vi.fn();
    const render = mount(BookDetailScreen, {
      palette, book: { ...sample, formato: 'audiolivro', formatos: ['audiolivro'] }, onUpdateBook,
      onBack: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn(), onTogglePosse: vi.fn(), onSetStatusLeitura: vi.fn(),
    });
    expect(componentProps(render(), BookOwnershipToggle).owned).toBe(false);
    const formatButton = elements(render()).find((e) => e.type === 'button' && content(e).trim() === 'Livro Físico');
    expect(formatButton).toBeDefined();
    callbacks(formatButton!.props).onClick();
    expect(onUpdateBook.mock.calls[0][0]).toMatchObject({ formatos: ['audiolivro', 'fisico'], tenho_fisico: false });
  });

  it.each(AVAILABLE_LOCALES)('controle de posse traduzido em $id', ({ id }) => {
    hooks.locale = id;
    const render = mount(BookOwnershipToggle, { palette, owned: true, onChange: vi.fn() });
    const toggle = elements(render()).find((e) => e.props.role === 'switch')!;
    expect(toggle.props['aria-label']).toBe(TRANSLATIONS[id].ownership.label);
    expect(toggle.props['aria-checked']).toBe(true);
    expect(content(render())).toContain(TRANSLATIONS[id].ownership.description);
  });
});

describe('Integração dos callbacks do App, Explorar e contadores', () => {
  async function app(books = [sample]) {
    const save = vi.spyOn(BookStorage, 'saveBookToDatabase').mockImplementation(async (book) => ({ ...book, id: book.id || 42 }));
    const remove = vi.spyOn(BookStorage, 'deleteBookFromDatabase');
    vi.spyOn(BookStorage, 'loadBooksFromDatabase').mockResolvedValue(books);
    const render = mount(App, {});
    await act(async () => {});
    return { render, save, remove };
  }

  it('remover posse não exclui registro sem status nem muda metadados', async () => {
    const owned = { ...sample, tenho_fisico: true };
    const { render, save, remove } = await app([owned]);
    componentProps(render(), QuickActionModal).onTogglePosse(owned);
    await Promise.resolve();
    expect(save.mock.calls[0][0]).toMatchObject({ ...owned, tenho_fisico: false, dataAtualizacao: expect.any(Number) });
    expect(remove).not.toHaveBeenCalled();
    expect(componentProps(render(), LandingHomeScreen).books).toHaveLength(1);
  });

  it.each(['lido', 'quero_ler', 'lendo', 'abandonado', 'nenhum'] as ReadingStatus[])('status %s mantém posse e modalidades', async (status) => {
    const { render, save } = await app();
    await componentProps(render(), QuickActionModal).onSetStatusLeitura(sample, status);
    expect(save.mock.calls[0][0]).toMatchObject({ tenho_fisico: false, formatos: ['ebook'], status_leitura: status });
  });

  it('ação rápida alterna apenas uma modalidade e mantém as demais', async () => {
    const { render, save } = await app();
    await componentProps(render(), QuickActionModal).onToggleFormato(sample, 'audiolivro');
    expect(save.mock.calls[0][0]).toMatchObject({ formatos: ['ebook', 'audiolivro'], tenho_fisico: false });
  });

  it('Explorar preserva posse em registros existentes ao trocar modalidades ou registrar leitura', async () => {
    const { render, save } = await app();
    componentProps(render(), LandingHomeScreen).onNavigateToTab('BUSCAR');
    componentProps(render(), SearchScreen).onSelectBookToAdd(sample, ['ebook', 'audiolivro']);
    await Promise.resolve();
    expect(save.mock.calls[0][0]).toMatchObject({ tenho_fisico: false, formatos: ['ebook', 'audiolivro'] });
    componentProps(render(), SearchScreen).onSelectBookToAdd(sample, ['ebook'], 'quero_ler');
    await Promise.resolve();
    expect(save.mock.calls[1][0]).toMatchObject({ tenho_fisico: false, status_leitura: 'quero_ler' });
  });

  it('alterar apenas modalidade de livro Lido não preenche datas ausentes', async () => {
    const book = { ...sample, status_leitura: 'lido' as const, anoLeitura: null, mesLeitura: null };
    const { render, save } = await app([book]);
    componentProps(render(), LandingHomeScreen).onNavigateToTab('BUSCAR');
    componentProps(render(), SearchScreen).onSelectBookToAdd(book, ['ebook', 'audiolivro']);
    await Promise.resolve();
    expect(save.mock.calls[0][0]).toMatchObject({ status_leitura: 'lido', anoLeitura: null, mesLeitura: null, tenho_fisico: false });
  });

  it('prévia externa exige confirmação editável ao marcar posse ou leitura', async () => {
    const { render, save } = await app([]);
    componentProps(render(), LandingHomeScreen).onSelectExternalBook(sample);
    componentProps(render(), BookDetailScreen).onTogglePosse();
    expect(componentProps(render(), BookEditModal).book.tenho_fisico).toBe(true);
    await componentProps(render(), BookDetailScreen).onSetStatusLeitura('quero_ler');
    expect(componentProps(render(), BookEditModal).book).toMatchObject({ tenho_fisico: false, status_leitura: 'quero_ler' });
    expect(save).not.toHaveBeenCalled();
  });

  it('cartão de Explorar separa seleção de modalidade, coleção e registro de leitura', () => {
    const onSelectBookToAdd = vi.fn();
    const onSelectBookDetail = vi.fn();
    const render = mount(SearchScreen, {
      palette, searchQuery: 'Obra', results: [sample], userBooks: [], isLoading: false, errorMessage: null,
      onQueryChange: vi.fn(), onSearch: vi.fn(), onSelectBookToAdd, onSelectBookDetail, onOpenManualRegister: vi.fn(),
    });
    const click = { stopPropagation: vi.fn() };
    button(render(), 'Audiolivro').onClick(click);
    expect(onSelectBookToAdd).not.toHaveBeenCalled();
    const card = elements(render()).find((e) => e.type === PaperCard && e.props.onClick)!;
    callbacks(card.props).onClick();
    expect(onSelectBookDetail.mock.calls[0][0]).toMatchObject({ formatos: ['ebook', 'audiolivro'], tenho_fisico: false });
    button(render(), TRANSLATIONS['pt-BR'].ownership.add).onClick(click);
    expect(onSelectBookToAdd.mock.calls[0]).toEqual([sample, ['ebook', 'audiolivro'], undefined, true]);
    button(render(), 'Quero Ler').onClick(click);
    expect(onSelectBookToAdd.mock.calls[1]).toEqual([sample, ['ebook', 'audiolivro'], 'quero_ler']);
  });

  it.each([
    { status: 'nenhum', owned: true }, { status: 'lido', owned: undefined }, { status: 'quero_ler', owned: undefined },
  ] as const)('nova inclusão $status / posse $owned permite confirmar a escolha no editor', async ({ status, owned }) => {
    const { render, save } = await app([]);
    componentProps(render(), LandingHomeScreen).onNavigateToTab('BUSCAR');
    componentProps(render(), SearchScreen).onSelectBookToAdd(sample, ['audiolivro'], status, owned);
    const pending = componentProps(render(), BookEditModal).book;
    expect(pending).toMatchObject({ id: 0, formatos: ['audiolivro'], tenho_fisico: owned === true, status_leitura: status });
    expect(save).not.toHaveBeenCalled();
  });

  it('Home, navegação, aba e filtro físico concordam sobre posse e modalidades', async () => {
    const books: Book[] = [
      sample, { ...sample, id: 2, tenho_fisico: true },
      { ...sample, id: 3, tenho_fisico: true, formato: 'audiolivro', formatos: ['audiolivro'] },
    ];
    const { render } = await app(books);
    const homeProps = componentProps(render(), LandingHomeScreen);
    expect(componentProps(render(), NavigationBottomBar).totalCount).toBe(2);
    homeProps.onOpenShelfWithStatus('todos');
    expect(componentProps(render(), HomeScreen).books.map((b: Book) => b.id)).toEqual([2, 3]);
    componentProps(render(), HomeScreen).onFormatFilterChange('fisico');
    expect(componentProps(render(), HomeScreen).books).toHaveLength(0);
    const renderLanding = mount(LandingHomeScreen, homeProps);
    expect(componentProps(renderLanding(), HomeQuickLinks).counts.meusLivros).toBe(2);
  });

  it.each(['ficha', 'voltar nativo'])('retorno por %s restaura a rolagem e preserva o filtro da Estante', async (route) => {
    const owned = {...sample, tenho_fisico: true};
    const {render} = await app([owned]);
    componentProps(render(), LandingHomeScreen).onOpenShelfWithStatus('todos');
    componentProps(render(), HomeScreen).onFormatFilterChange('ebook');
    Object.defineProperty(window, 'scrollY', {value: 640, configurable: true});
    componentProps(render(), HomeScreen).onSelectBook(owned);
    expect(componentProps(render(), BookDetailScreen).book.uuid).toBe(owned.uuid);
    Object.defineProperty(window, 'scrollY', {value: 0, configurable: true});
    vi.mocked(window.scrollTo).mockClear();
    if (route === 'ficha') componentProps(render(), BookDetailScreen).onBack();
    else act(() => { (window as any).onAndroidBackPressed(); });
    expect(window.scrollTo).toHaveBeenCalledExactlyOnceWith({top: 640, behavior: 'instant'});
    expect(componentProps(render(), HomeScreen).selectedFormat).toBe('ebook');
    expect(componentProps(render(), HomeScreen).books).toEqual([owned]);
    // A later render must not apply the consumed saved position again.
    componentProps(render(), HomeScreen).onFormatFilterChange(null);
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
  });

  it('capa de e-book possuído não exibe selo de modalidade física', () => {
    const render = mount(BookCoverView, { palette, book: { ...sample, tenho_fisico: true }, title: sample.titulo });
    expect(content(render())).not.toContain('Físico');
    expect(content(render())).toContain('E-book');
  });
});
