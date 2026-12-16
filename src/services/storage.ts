import { assertActiveCover } from './library/coverOwnership';
import { activeCatalogId, restoredCatalogActive } from './library/activeCatalog';
import { Capacitor } from '@capacitor/core';
import { Book, EstanteStats, ReadingStatus, BookFormat, getBookFormats, hasBookFormat, isBookOwned } from '../types/book';
import { bookRepository, BookRepository } from './database/bookRepository';
import { hasPersistedWebCatalog } from './database/webPersistentDatabaseAdapter';
import { DatabaseService } from './database/databaseService';
import { CoverStorageService } from './storage/coverStorageService';
import {defaultShelfPresentation, presentationTab, validateShelfPresentation, type ShelfPresentation, type LoanPresentation} from './storage/shelfPresentation';
import type {ShelfTab, GroupByMode} from '../types/book';

export const STORAGE_KEY_BOOKS = 'minha_estante_livros_v1';
export const STORAGE_KEY_SCHEMA_VERSION = 'minha_estante_schema_version';
export const STORAGE_KEY_BACKUP_PRE_MIGRATION = 'minha_estante_backup_pre_migration_v1';
const STORAGE_KEY_THEME = 'minha_estante_light_oak';
const STORAGE_KEY_VIEW_MODE = 'minha_estante_view_mode';
const STORAGE_KEY_GROUP_BY = 'minha_estante_group_by';
const STORAGE_KEY_SORT_BY = 'minha_estante_sort_by';
export const STORAGE_KEY_API_KEY = 'minha_estante_google_api_key';
export const STORAGE_KEY_GOOGLE_BOOKS_API_KEY = 'minha_estante_google_books_api_key';
export const STORAGE_KEY_GEMINI_API_KEY = 'minha_estante_gemini_api_key';

export const CURRENT_SCHEMA_VERSION = 2;

export const INITIAL_SEED_BOOKS: Book[] = [];

/**
 * Normaliza string para comparação de duplicados
 */
function normalizeString(val?: string | null): string {
  if (!val) return '';
  return val
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

/**
 * Identifica se dois livros são duplicados
 */
export function areBooksDuplicate(a: Partial<Book>, b: Partial<Book>): boolean {
  const cleanIsbn = (s?: string | null) => (s ? s.replace(/[-\s]/g, '').trim() : '');

  const a13 = cleanIsbn(a.isbn13);
  const b13 = cleanIsbn(b.isbn13);
  const a10 = cleanIsbn(a.isbn10);
  const b10 = cleanIsbn(b.isbn10);

  const aHasIsbn = Boolean(a13 || a10);
  const bHasIsbn = Boolean(b13 || b10);

  // Se ambos possuem ISBNs identificados
  if (aHasIsbn && bHasIsbn) {
    if (a13 && b13 && a13 === b13) return true;
    if (a10 && b10 && a10 === b10) return true;
    if (a13 && b10 && a13 === b10) return true;
    if (a10 && b13 && a10 === b13) return true;
    // Se ambos possuem ISBNs e são diferentes, são edições distintas
    return false;
  }

  const normTitleA = normalizeString(a.titulo);
  const normTitleB = normalizeString(b.titulo);
  if (normTitleA && normTitleB && normTitleA === normTitleB) {
    const normAuthorA = normalizeString(a.autores?.[0]);
    const normAuthorB = normalizeString(b.autores?.[0]);
    if (!normAuthorA || !normAuthorB || normAuthorA === normAuthorB) {
      const normPubA = normalizeString(a.editora);
      const normPubB = normalizeString(b.editora);
      if (normPubA && normPubB && normPubA !== normPubB) {
        return false;
      }
      return true;
    }
  }

  return false;
}

/**
 * Mescla dois registros duplicados em um único registro preservando informações
 */
export function mergeDuplicateBooks(a: Book, b: Book): Book {
  // Combina declarações de posse apenas na mesclagem explícita de registros
  const combinedTenhoFisico = isBookOwned(a) || isBookOwned(b);

  // Mantém a precedência de Lido e preserva também os estados Lendo e Abandonado.
  let combinedStatus: ReadingStatus = 'nenhum';
  if (a.status_leitura === 'lido' || b.status_leitura === 'lido') {
    combinedStatus = 'lido';
  } else if (a.status_leitura === 'lendo' || b.status_leitura === 'lendo') {
    combinedStatus = 'lendo';
  } else if (a.status_leitura === 'quero_ler' || b.status_leitura === 'quero_ler') {
    combinedStatus = 'quero_ler';
  } else if (a.status_leitura === 'abandonado' || b.status_leitura === 'abandonado') {
    combinedStatus = 'abandonado';
  }

  // Preserva nota, ano e mês de leitura
  const nota = a.nota != null ? a.nota : b.nota != null ? b.nota : null;
  const anoLeitura = a.anoLeitura != null ? a.anoLeitura : b.anoLeitura != null ? b.anoLeitura : null;
  const mesLeitura = a.mesLeitura != null ? a.mesLeitura : b.mesLeitura != null ? b.mesLeitura : null;

  // Mescla observações
  let observacoes = a.observacoes || null;
  if (b.observacoes && b.observacoes !== a.observacoes) {
    observacoes = a.observacoes ? `${a.observacoes}\n\n${b.observacoes}` : b.observacoes;
  }

  // Mescla gêneros únicos
  const generosSet = new Set<string>([...(a.generos || []), ...(b.generos || [])]);

  // Autores
  const autores = (a.autores && a.autores.length > 0) ? a.autores : (b.autores || []);

  return {
    ...b,
    ...a,
    id: Math.min(a.id, b.id),
    titulo: a.titulo || b.titulo,
    subtitulo: a.subtitulo || b.subtitulo || null,
    autores,
    editora: a.editora || b.editora || null,
    anoPublicacao: a.anoPublicacao != null ? a.anoPublicacao : b.anoPublicacao != null ? b.anoPublicacao : null,
    paginas: a.paginas != null ? a.paginas : b.paginas != null ? b.paginas : null,
    isbn10: a.isbn10 || b.isbn10 || null,
    isbn13: a.isbn13 || b.isbn13 || null,
    generos: Array.from(generosSet),
    descricao: a.descricao || b.descricao || null,
    capaUrl: a.capaUrl || b.capaUrl || null,
    formato: a.formato || b.formato || 'fisico',
    formatos: Array.from(new Set([...getBookFormats(a), ...getBookFormats(b)])),
    tenho_fisico: combinedTenhoFisico,
    status_leitura: combinedStatus,
    emprestimo: a.emprestimo || b.emprestimo || null,
    nota,
    anoLeitura,
    mesLeitura,
    observacoes,
    dataCadastro: Math.min(a.dataCadastro || Date.now(), b.dataCadastro || Date.now()),
    dataAtualizacao: Math.max(a.dataAtualizacao || Date.now(), b.dataAtualizacao || Date.now()),
  };
}

/**
 * Migra lista de livros antigos para a nova regra de negócio independente
 */
export function migrateLegacyBooks(rawBooks: any[], deduplicate = true): Book[] {
  if (!Array.isArray(rawBooks)) return [];

  // 1. Converte campos individuais para cada livro
  const converted: Book[] = rawBooks.map((raw, idx) => {
    const legacyIndicator = String(raw.status_leitura || raw.status || raw.categoria || '').toLowerCase().trim();
    // Um booleano histórico explícito tem precedência sobre qualquer categoria antiga.
    const tenho_fisico = typeof raw.tenho_fisico === 'boolean'
      ? raw.tenho_fisico
      : ['meus_livros', 'meus livros', 'tenho', 'possui'].includes(legacyIndicator);
    const legacyStatuses: Record<string, ReadingStatus> = {
      lido: 'lido', lidos: 'lido', quero_ler: 'quero_ler', desejo: 'quero_ler',
      lendo: 'lendo', abandonado: 'abandonado', nenhum: 'nenhum',
    };
    const status_leitura = legacyStatuses[legacyIndicator] || 'nenhum';

    const rawFormato: BookFormat =
      raw.formato === 'audiolivro' ? 'audiolivro' : raw.formato === 'ebook' ? 'ebook' : 'fisico';

    let formatos: BookFormat[] = Array.isArray(raw.formatos)
      ? raw.formatos.filter((f: any) => f === 'fisico' || f === 'ebook' || f === 'audiolivro')
      : [];
    if (formatos.length === 0) {
      formatos = getBookFormats({ formato: rawFormato, tenho_fisico });
    }

    const uuid = raw.uuid || (typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `book-${raw.id || idx + 1}-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`);

    return {
      id: raw.id || idx + 1,
      uuid,
      origem: raw.origem || 'manual',
      idExterno: raw.idExterno || null,
      titulo: raw.titulo || 'Sem título',
      subtitulo: raw.subtitulo || null,
      autores: Array.isArray(raw.autores) ? raw.autores : [],
      editora: raw.editora || null,
      anoPublicacao: raw.anoPublicacao != null ? parseInt(raw.anoPublicacao, 10) || null : null,
      paginas: raw.paginas != null ? parseInt(raw.paginas, 10) || null : null,
      isbn10: raw.isbn10 || null,
      isbn13: raw.isbn13 || null,
      generos: Array.isArray(raw.generos) ? raw.generos : [],
      descricao: raw.descricao || null,
      capaUrl: raw.capaUrl || null,
      capaLocalPath: raw.capaLocalPath || raw.capa_local_path || null,
      formato: rawFormato,
      formatos,
      tenho_fisico,
      status_leitura,
      emprestimo: raw.emprestimo || null,
      mesLeitura: raw.mesLeitura != null ? parseInt(raw.mesLeitura, 10) || null : null,
      anoLeitura: raw.anoLeitura != null ? parseInt(raw.anoLeitura, 10) || null : null,
      nota: raw.nota != null ? parseInt(raw.nota, 10) || null : null,
      observacoes: raw.observacoes || null,
      dataCadastro: raw.dataCadastro ?? Date.now(),
      dataAtualizacao: raw.dataAtualizacao ?? Date.now(),
    };
  });

  // 2. Se não foi solicitada deduplicação (padrão seguro para restaurações e backups), retorna todos
  if (!deduplicate) {
    return converted;
  }

  // 3. Mescla registros duplicados apenas quando explicitamente solicitado (ex.: migração legado v1)
  const merged: Book[] = [];
  for (const book of converted) {
    const existingIdx = merged.findIndex((m) => areBooksDuplicate(m, book));
    if (existingIdx >= 0) {
      merged[existingIdx] = mergeDuplicateBooks(merged[existingIdx], book);
    } else {
      merged.push(book);
    }
  }

  return merged;
}

export const BookStorage = {
  async shouldImportLegacyCatalog(): Promise<boolean> {
    if (restoredCatalogActive()) return false;
    if (Capacitor.isNativePlatform() || typeof window === 'undefined') return true;
    return !await hasPersistedWebCatalog();
  },
  loadBooks(): Book[] {
    try {
      let data = localStorage.getItem(STORAGE_KEY_BOOKS);
      if (!data) {
        // Fallback para chaves de versões legadas caso existam
        const legacyData = localStorage.getItem('minha_estante_livros');
        if (legacyData) {
          data = legacyData;
        } else {
          return [];
        }
      }

      const parsed = JSON.parse(data);
      if (!Array.isArray(parsed)) {
        return [];
      }

      const schemaVersion = parseInt(localStorage.getItem(STORAGE_KEY_SCHEMA_VERSION) || '1', 10);
      const needsMigration =
        schemaVersion < CURRENT_SCHEMA_VERSION ||
        parsed.some((b) => typeof b.tenho_fisico !== 'boolean' || !b.status_leitura);

      if (needsMigration) {
        // Antes da migração, gerar backup JSON automático
        try {
          localStorage.setItem(STORAGE_KEY_BACKUP_PRE_MIGRATION, data);
        } catch (e) {
          console.warn('Não foi possível salvar backup pré-migração no localStorage', e);
        }

        const migrated = migrateLegacyBooks(parsed);
        this.saveAllBooks(migrated);
        localStorage.setItem(STORAGE_KEY_SCHEMA_VERSION, String(CURRENT_SCHEMA_VERSION));
        return migrated;
      }

      return parsed;
    } catch (err) {
      console.error('Erro ao carregar livros do storage', err);
      return INITIAL_SEED_BOOKS;
    }
  },

  /**
   * Carrega a biblioteca diretamente do SQLite nativo e pré-aquece o cache de capas
   */
  async loadBooksFromDatabase(): Promise<Book[]> {
    try {
      await bookRepository.initialize();
      const books = await bookRepository.getAll();
      await CoverStorageService.warmDisplayCache(books);
      return books;
    } catch (err) {
      console.error('Falha ao acessar a biblioteca persistida.');
      throw err;
    }
  },

  /**
   * Salva ou atualiza um único livro no banco SQLite de forma pontual (sem regravar tudo)
   */
  async saveBookToDatabase(book: Book): Promise<Book> {
    await bookRepository.initialize();
    if (book.id && book.id > 0) {
      return await bookRepository.update(book);
    } else {
      return await bookRepository.insert(book);
    }
  },

  /**
   * Remove um livro do banco SQLite
   */
  async deleteBookFromDatabase(id: number): Promise<boolean> {
    await bookRepository.initialize();
    return await bookRepository.delete(id);
  },

  /**
   * Persiste lote de livros no SQLite com transação atômica (usado em restauração de backup)
   */
  async saveAllBooksToDatabase(books: Book[]): Promise<number> {
    // Preserve the pre-existing native batch flow; this phase changes Web durability only.
    if (Capacitor.isNativePlatform() && !restoredCatalogActive()) {
      return DatabaseService.getInstance().withLibraryOperation(async db => {
        const repo = new BookRepository(db);
        await repo.clearAll();
        return repo.bulkInsert(books);
      });
    }
    // Non-destructive Web upsert. Removal belongs to the explicit delete/restore flows.
    return DatabaseService.getInstance().runIsolatedInTransaction(async (tx) => {
      const repo = new BookRepository(tx);
      const current = new Map((await repo.getAll()).map((book) => [book.id, book]));
      const ids = new Set<number>();
      for (const book of books) {
        if (ids.has(book.id)) throw new Error('ATTACHMENT_CONFLICT');
        ids.add(book.id);
        const old = current.get(book.id);
        assertActiveCover(book.capaLocalPath,old?.capaLocalPath);
        if (old) {
          if (book.uuid && old.uuid && book.uuid !== old.uuid) throw new Error('ATTACHMENT_CONFLICT');
          await repo.update({ ...book, uuid: old.uuid });
        } else { await repo.insert(book); }
      }
      return books.length;
    });
  },

  saveAllBooks(books: Book[]): void {
    // Mantido como fallback de compatibilidade para exportadores
    try {
      localStorage.setItem(restoredCatalogActive() ? `library-${activeCatalogId()}-books` : STORAGE_KEY_BOOKS, JSON.stringify(books));
    } catch (e) {
      console.warn('Fallback localStorage atingiu cota ou indisponível:', e);
    }
  },

  saveBook(book: Book, allBooks: Book[]): { updatedBooks: Book[]; savedId: number } {
    const now = Date.now();
    let updatedBooks: Book[];
    let savedId = book.id;

    if (book.id && book.id > 0) {
      // Atualização
      updatedBooks = allBooks.map((b) => (b.id === book.id ? { ...book, dataAtualizacao: now } : b));
    } else {
      // Inserção
      const maxId = allBooks.reduce((max, b) => Math.max(max, b.id || 0), 0);
      savedId = maxId + 1;
      const newBook: Book = {
        ...book,
        id: savedId,
        dataCadastro: book.dataCadastro || now,
        dataAtualizacao: now,
      };
      updatedBooks = [newBook, ...allBooks];
    }

    this.saveAllBooks(updatedBooks);
    return { updatedBooks, savedId };
  },

  deleteBook(id: number, allBooks: Book[]): Book[] {
    const filtered = allBooks.filter((b) => b.id !== id);
    this.saveAllBooks(filtered);
    return filtered;
  },

  findPotentialDuplicate(
    isbn13: string | null | undefined,
    isbn10: string | null | undefined,
    titulo: string,
    autores: string[] | undefined,
    allBooks: Book[]
  ): Book | undefined {
    return allBooks.find((book) =>
      areBooksDuplicate({ isbn13, isbn10, titulo, autores }, book)
    );
  },

  calculateStats(books: Book[]): EstanteStats {
    return this.computeStats(books);
  },

  computeStats(books: Book[]): EstanteStats {
    const currentYear = new Date().getFullYear();
    const meusLivros = books.filter(isBookOwned);
    // Lidos: status_leitura === 'lido'
    const lidos = books.filter((b) => b.status_leitura === 'lido');
    // Quero Ler: status_leitura === 'quero_ler'
    const queroLer = books.filter((b) => b.status_leitura === 'quero_ler');

    const totalPaginasLidas = lidos.reduce((acc, b) => acc + (b.paginas || 0), 0);
    const livrosAnoAtual = lidos.filter((b) => b.anoLeitura === currentYear);
    const paginasAnoAtual = livrosAnoAtual.reduce((acc, b) => acc + (b.paginas || 0), 0);

    const livrosComNota = lidos.filter((b) => b.nota != null && b.nota >= 0);
    const notaMedia =
      livrosComNota.length > 0
        ? livrosComNota.reduce((sum, b) => sum + (b.nota || 0), 0) / livrosComNota.length
        : null;

    // Lidos por ano
    const porAno: Record<number, number> = {};
    lidos.forEach((book) => {
      if (book.anoLeitura != null) {
        porAno[book.anoLeitura] = (porAno[book.anoLeitura] || 0) + 1;
      }
    });

    // Top Autores
    const autoresMap: Record<string, number> = {};
    lidos.forEach((book) => {
      book.autores?.forEach((autor) => {
        const trimmed = autor.trim();
        if (trimmed) {
          autoresMap[trimmed] = (autoresMap[trimmed] || 0) + 1;
        }
      });
    });
    const topAutores: [string, number][] = Object.entries(autoresMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    // Top Gêneros
    const generosMap: Record<string, number> = {};
    lidos.forEach((book) => {
      book.generos?.forEach((gen) => {
        const trimmed = gen.trim();
        if (trimmed) {
          generosMap[trimmed] = (generosMap[trimmed] || 0) + 1;
        }
      });
    });
    const topGeneros: [string, number][] = Object.entries(generosMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    return {
      totalRegistros: books.length,
      totalMeusLivros: meusLivros.length,
      totalLidos: lidos.length,
      totalQueroLer: queroLer.length,
      totalPaginasLidas,
      paginasLidasAnoAtual: paginasAnoAtual,
      livrosLidosAnoAtual: livrosAnoAtual.length,
      notaMedia,
      lidosPorAno: porAno,
      topAutores,
      topGeneros,
      totalEbooks: books.filter((b) => hasBookFormat(b, 'ebook')).length,
      totalAudiolivros: books.filter((b) => hasBookFormat(b, 'audiolivro')).length,
      totalFisicos: books.filter((b) => hasBookFormat(b, 'fisico')).length,
    };
  },

  // Export JSON
  exportJson(books: Book[]): string {
    return JSON.stringify(
      {
        version: CURRENT_SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        books,
      },
      null,
      2
    );
  },

  // Export CSV com os novos campos independentes
  exportCsv(books: Book[]): string {
    const escapeCsv = (str: string | null | undefined): string => {
      if (str == null) return '';
      const clean = String(str).replace(/"/g, '""');
      if (clean.includes(',') || clean.includes('\n') || clean.includes('"')) {
        return `"${clean}"`;
      }
      return clean;
    };

    const headers = [
      'id',
      'origem',
      'titulo',
      'subtitulo',
      'autores',
      'editora',
      'ano_publicacao',
      'paginas',
      'isbn10',
      'isbn13',
      'generos',
      'descricao',
      'capa_url',
      'formato',
      'tenho_fisico',
      'status_leitura',
      'mes_leitura',
      'ano_leitura',
      'nota',
      'observacoes',
      'emprestado_para',
      'email_emprestimo',
      'data_emprestimo',
      'data_devolucao',
    ];

    const rows = books.map((b) => [
      b.id,
      escapeCsv(b.origem),
      escapeCsv(b.titulo),
      escapeCsv(b.subtitulo),
      escapeCsv(b.autores?.join('; ')),
      escapeCsv(b.editora),
      b.anoPublicacao ?? '',
      b.paginas ?? '',
      escapeCsv(b.isbn10),
      escapeCsv(b.isbn13),
      escapeCsv(b.generos?.join('; ')),
      escapeCsv(b.descricao),
      escapeCsv(b.capaUrl),
      b.formato || 'fisico',
      isBookOwned(b) ? 'sim' : 'nao',
      escapeCsv(b.status_leitura),
      b.mesLeitura ?? '',
      b.anoLeitura ?? '',
      b.nota ?? '',
      escapeCsv(b.observacoes),
      escapeCsv(b.emprestimo?.nomePessoa),
      escapeCsv(b.emprestimo?.emailPessoa),
      escapeCsv(b.emprestimo?.dataEmprestimo),
      escapeCsv(b.emprestimo?.dataDevolucao),
    ]);

    return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  },

  // Import JSON com migração transparente
  importJson(jsonString: string, currentBooks: Book[]): { count: number; updatedBooks: Book[] } {
    try {
      const parsed = JSON.parse(jsonString);
      const rawList = Array.isArray(parsed) ? parsed : Array.isArray(parsed.books) ? parsed.books : [];
      if (rawList.length === 0) return { count: 0, updatedBooks: currentBooks };

      const migrated = migrateLegacyBooks(rawList);

      // Mescla com livros atuais evitando duplicatas
      let updated = [...currentBooks];
      let addedOrUpdatedCount = 0;

      for (const item of migrated) {
        const existingIdx = updated.findIndex((b) => areBooksDuplicate(b, item));
        if (existingIdx >= 0) {
          updated[existingIdx] = mergeDuplicateBooks(updated[existingIdx], item);
        } else {
          const maxId = updated.reduce((max, b) => Math.max(max, b.id || 0), 0);
          updated.push({ ...item, id: maxId + 1 });
        }
        addedOrUpdatedCount++;
      }

      this.saveAllBooks(updated);
      return { count: addedOrUpdatedCount, updatedBooks: updated };
    } catch (e) {
      console.error('Falha ao importar JSON', e);
      throw new Error('Formato de arquivo JSON inválido');
    }
  },

  // Import CSV
  importCsv(csvString: string, currentBooks: Book[]): { count: number; updatedBooks: Book[] } {
    const lines = csvString.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return { count: 0, updatedBooks: currentBooks };

    const parseCsvLine = (line: string): string[] => {
      const result: string[] = [];
      let current = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (c === '"') {
          if (inQuotes && i + 1 < line.length && line[i + 1] === '"') {
            current += '"';
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (c === ',' && !inQuotes) {
          result.push(current);
          current = '';
        } else {
          current += c;
        }
      }
      result.push(current);
      return result;
    };

    const parseMonth = (raw?: string | null): number | null => {
      if (!raw) return null;
      const num = parseInt(raw, 10);
      if (!isNaN(num) && num >= 1 && num <= 12) return num;
      const lower = raw.toLowerCase().trim();
      if (lower.startsWith('jan')) return 1;
      if (lower.startsWith('fev') || lower.startsWith('feb')) return 2;
      if (lower.startsWith('mar')) return 3;
      if (lower.startsWith('abr') || lower.startsWith('apr')) return 4;
      if (lower.startsWith('mai') || lower.startsWith('may')) return 5;
      if (lower.startsWith('jun')) return 6;
      if (lower.startsWith('jul')) return 7;
      if (lower.startsWith('ago') || lower.startsWith('aug')) return 8;
      if (lower.startsWith('set') || lower.startsWith('sep')) return 9;
      if (lower.startsWith('out') || lower.startsWith('oct')) return 10;
      if (lower.startsWith('nov')) return 11;
      if (lower.startsWith('dez') || lower.startsWith('dec')) return 12;
      return null;
    };

    const headerLine = lines[0];
    const headers = parseCsvLine(headerLine).map((h) => h.trim().toLowerCase());

    const titleIdx = headers.findIndex((h) => h.includes('titul') || h.includes('title') || h === 'nome');
    const authorIdx = headers.findIndex((h) => h.includes('autor') || h.includes('author'));
    const yearIdx = headers.findIndex((h) => h.includes('ano_leitura') || h.includes('ano leitura') || h === 'ano');
    const monthIdx = headers.findIndex((h) => h.includes('mes_leitura') || h.includes('mês') || h.includes('mes'));
    const ratingIdx = headers.findIndex((h) => h.includes('nota') || h.includes('rating') || h.includes('estrelas'));
    const pagesIdx = headers.findIndex((h) => h.includes('pagina') || h.includes('pages'));
    const formatoIdx = headers.findIndex((h) => h.includes('formato') || h.includes('format') || h.includes('ebook'));
    const tenhoFisicoIdx = headers.findIndex((h) => h.includes('tenho') || h.includes('posse') || h.includes('fisico') || h.includes('own'));
    const statusLeituraIdx = headers.findIndex((h) => h.includes('status_leitura') || h.includes('leitura'));
    const legacyStatusIdx = headers.findIndex((h) => h === 'status');
    const emprestadoParaIdx = headers.findIndex((h) => h.includes('emprestado') || h.includes('emprestimo_nome'));
    const emailEmprestimoIdx = headers.findIndex((h) => h.includes('email_emprestimo') || h.includes('email emprestimo'));
    const dataEmprestimoIdx = headers.findIndex((h) => h.includes('data_emprestimo') || h.includes('data emprestimo'));
    const dataDevolucaoIdx = headers.findIndex((h) => h.includes('data_devolucao') || h.includes('data devolucao'));

    let maxId = currentBooks.reduce((max, b) => Math.max(max, b.id || 0), 0);
    const importedBooks: Book[] = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) continue;
      const cols = parseCsvLine(line);

      const title = titleIdx >= 0 && titleIdx < cols.length ? cols[titleIdx].trim() : '';
      if (!title) continue;

      const rawAuthor = authorIdx >= 0 && authorIdx < cols.length ? cols[authorIdx].trim() : '';
      const authors = rawAuthor
        ? rawAuthor
            .split(/[;,]/)
            .map((a) => a.trim())
            .filter(Boolean)
        : [];

      const rawYear = yearIdx >= 0 && yearIdx < cols.length ? cols[yearIdx].trim() : null;
      const year = rawYear ? parseInt(rawYear, 10) || null : null;

      const rawMonth = monthIdx >= 0 && monthIdx < cols.length ? cols[monthIdx].trim() : null;
      const month = parseMonth(rawMonth);

      const rawRating = ratingIdx >= 0 && ratingIdx < cols.length ? cols[ratingIdx].trim() : null;
      const parsedRating = rawRating ? Math.min(10, Math.max(0, parseInt(rawRating, 10))) : null;

      const rawPages = pagesIdx >= 0 && pagesIdx < cols.length ? cols[pagesIdx].trim() : null;
      const pages = rawPages ? parseInt(rawPages, 10) || null : null;

      let tenho_fisico = false;
      let status_leitura: ReadingStatus = 'nenhum';

      if (tenhoFisicoIdx >= 0 && tenhoFisicoIdx < cols.length) {
        const val = cols[tenhoFisicoIdx].toLowerCase().trim();
        tenho_fisico = val === 'sim' || val === 'true' || val === '1' || val === 'yes' || val === 's';
      }

      if (statusLeituraIdx >= 0 && statusLeituraIdx < cols.length) {
        const val = cols[statusLeituraIdx].toLowerCase().trim();
        if (val === 'lendo') status_leitura = 'lendo';
        else if (val === 'abandonado') status_leitura = 'abandonado';
        else if (val.includes('lido') || val === 'read') status_leitura = 'lido';
        else if (val.includes('quero') || val.includes('wish')) status_leitura = 'quero_ler';
        else status_leitura = 'nenhum';
      } else if (legacyStatusIdx >= 0 && legacyStatusIdx < cols.length) {
        const val = cols[legacyStatusIdx].toLowerCase().trim();
        if (val.includes('meus') || val.includes('tenho')) {
          if (tenhoFisicoIdx < 0) tenho_fisico = true;
          status_leitura = 'nenhum';
        } else if (val.includes('lido')) {
          status_leitura = 'lido';
        } else if (val.includes('quero')) {
          status_leitura = 'quero_ler';
        }
      }

      let formato: BookFormat = 'fisico';
      if (formatoIdx >= 0 && formatoIdx < cols.length) {
        const val = cols[formatoIdx].toLowerCase().trim();
        if (val.includes('audiolivro') || val.includes('audiobook')) {
          formato = 'audiolivro';
        } else if (val.includes('ebook') || val.includes('e-book') || val.includes('digital')) {
          formato = 'ebook';
        }
      }

      let emprestimo = null;
      if (emprestadoParaIdx >= 0 && emprestadoParaIdx < cols.length && cols[emprestadoParaIdx].trim()) {
        emprestimo = {
          nomePessoa: cols[emprestadoParaIdx].trim(),
          emailPessoa: emailEmprestimoIdx >= 0 && emailEmprestimoIdx < cols.length ? cols[emailEmprestimoIdx].trim() || null : null,
          dataEmprestimo: dataEmprestimoIdx >= 0 && dataEmprestimoIdx < cols.length && cols[dataEmprestimoIdx].trim() ? cols[dataEmprestimoIdx].trim() : new Date().toISOString().slice(0, 10),
          dataDevolucao: dataDevolucaoIdx >= 0 && dataDevolucaoIdx < cols.length && cols[dataDevolucaoIdx].trim() ? cols[dataDevolucaoIdx].trim() : new Date().toISOString().slice(0, 10),
          devolvido: false,
        };
      }

      maxId++;
      importedBooks.push({
        id: maxId,
        origem: 'manual',
        titulo: title,
        autores: authors,
        formato,
        anoLeitura: year,
        mesLeitura: month,
        nota: isNaN(parsedRating as number) ? null : parsedRating,
        tenho_fisico,
        status_leitura,
        emprestimo,
        paginas: isNaN(pages as number) ? null : pages,
        generos: [],
        dataCadastro: Date.now(),
        dataAtualizacao: Date.now(),
      });
    }

    if (importedBooks.length > 0) {
      let updated = [...currentBooks];
      for (const item of importedBooks) {
        const existingIdx = updated.findIndex((b) => areBooksDuplicate(b, item));
        if (existingIdx >= 0) {
          updated[existingIdx] = mergeDuplicateBooks(updated[existingIdx], item);
        } else {
          updated.push(item);
        }
      }

      this.saveAllBooks(updated);
      return { count: importedBooks.length, updatedBooks: updated };
    }

    return { count: 0, updatedBooks: currentBooks };
  },

  // Configurações
  loadTheme(): boolean {
    return localStorage.getItem(STORAGE_KEY_THEME) === 'true';
  },
  saveTheme(isLightOak: boolean): void {
    localStorage.setItem(STORAGE_KEY_THEME, String(isLightOak));
  },

  loadViewMode(): 'CAPAS' | 'LISTA' {
    return (localStorage.getItem(STORAGE_KEY_VIEW_MODE) as 'CAPAS' | 'LISTA') || 'CAPAS';
  },
  saveViewMode(mode: 'CAPAS' | 'LISTA'): void {
    localStorage.setItem(STORAGE_KEY_VIEW_MODE, mode);
  },

  loadGroupBy(): GroupByMode {
    return (localStorage.getItem(STORAGE_KEY_GROUP_BY) as GroupByMode) || 'AUTOR';
  },
  saveGroupBy(group: GroupByMode): void {
    localStorage.setItem(STORAGE_KEY_GROUP_BY, group);
  },

  loadSortBy(): 'DATA_LEITURA' | 'TITULO' | 'AUTOR' | 'NOTA' | 'DATA_CADASTRO' {
    return (
      (localStorage.getItem(STORAGE_KEY_SORT_BY) as
        | 'DATA_LEITURA'
        | 'TITULO'
        | 'AUTOR'
        | 'NOTA'
        | 'DATA_CADASTRO') || 'DATA_LEITURA'
    );
  },
  saveSortBy(sort: 'DATA_LEITURA' | 'TITULO' | 'AUTOR' | 'NOTA' | 'DATA_CADASTRO'): void {
    localStorage.setItem(STORAGE_KEY_SORT_BY, sort);
  },

  // Presentation only. Read after SQLite startup has resolved the process catalog.
  loadShelfPresentation(tab: ShelfTab, catalogId = activeCatalogId()): ShelfPresentation {
    const key = `minha_estante_shelf_v1:${encodeURIComponent(catalogId)}:${presentationTab(tab)}`;
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        const record = JSON.parse(raw);
        return validateShelfPresentation(record?.version === 1 ? record.preferences : null, tab);
      }
      // Old global choices have no tab identity. Preserve them once, solely in original/Meus Livros.
      // Other tabs and isolated catalogs start with their own defaults; old keys remain intact.
      if (catalogId === 'original' && presentationTab(tab) === 'todos') {
        const groupBy = localStorage.getItem(STORAGE_KEY_GROUP_BY);
        const sortBy = localStorage.getItem(STORAGE_KEY_SORT_BY);
        const viewMode = localStorage.getItem(STORAGE_KEY_VIEW_MODE);
        if (groupBy || sortBy || viewMode) {
          const preferences = validateShelfPresentation({...defaultShelfPresentation(tab), groupBy, sortBy, viewMode}, tab);
          this.saveShelfPresentation(tab, preferences, catalogId);
          return preferences;
        }
      }
    } catch { /* Invalid/unavailable preferences cannot prevent access to books. */ }
    return defaultShelfPresentation(tab);
  },
  saveShelfPresentation(tab: ShelfTab, preferences: ShelfPresentation, catalogId = activeCatalogId()): void {
    try {
      localStorage.setItem(`minha_estante_shelf_v1:${encodeURIComponent(catalogId)}:${presentationTab(tab)}`,
        JSON.stringify({version: 1, preferences: validateShelfPresentation(preferences, tab)}));
    } catch { /* The current screen can still retain the choice in memory. */ }
  },
  loadLoanPresentation(catalogId = activeCatalogId()): LoanPresentation {
    try {
      const record = JSON.parse(localStorage.getItem(`minha_estante_shelf_v1:${encodeURIComponent(catalogId)}:emprestados`) || 'null');
      if (record?.version === 1) return {activeTab: record.preferences?.activeTab === 'historico' ? 'historico' : 'ativos',
        searchQuery: typeof record.preferences?.searchQuery === 'string' ? record.preferences.searchQuery.slice(0, 2000) : ''};
    } catch { /* Preserve the existing empty/default loan view. */ }
    return {activeTab: 'ativos', searchQuery: ''};
  },
  saveLoanPresentation(preferences: LoanPresentation, catalogId = activeCatalogId()): void {
    try {localStorage.setItem(`minha_estante_shelf_v1:${encodeURIComponent(catalogId)}:emprestados`, JSON.stringify({version: 1, preferences}));}
    catch { /* Current choices remain usable without storage. */ }
  },

  loadGoogleBooksApiKey(): string {
    return localStorage.getItem(STORAGE_KEY_GOOGLE_BOOKS_API_KEY) || '';
  },
  saveGoogleBooksApiKey(key: string): void {
    const trimmed = (key || '').trim();
    if (trimmed) {
      localStorage.setItem(STORAGE_KEY_GOOGLE_BOOKS_API_KEY, trimmed);
    } else {
      localStorage.removeItem(STORAGE_KEY_GOOGLE_BOOKS_API_KEY);
    }
  },

  loadGeminiApiKey(): string {
    return (
      localStorage.getItem(STORAGE_KEY_GEMINI_API_KEY) ||
      localStorage.getItem(STORAGE_KEY_API_KEY) ||
      ''
    );
  },
  saveGeminiApiKey(key: string): void {
    const trimmed = (key || '').trim();
    if (trimmed) {
      localStorage.setItem(STORAGE_KEY_GEMINI_API_KEY, trimmed);
      localStorage.setItem(STORAGE_KEY_API_KEY, trimmed);
    } else {
      localStorage.removeItem(STORAGE_KEY_GEMINI_API_KEY);
      localStorage.removeItem(STORAGE_KEY_API_KEY);
    }
  },

  loadApiKey(): string {
    return this.loadGeminiApiKey();
  },
  saveApiKey(key: string): void {
    this.saveGeminiApiKey(key);
  },

  loadLastSyncTime(): number | null {
    try {
      const v = localStorage.getItem('minha_estante_last_drive_sync');
      return v ? parseInt(v, 10) : null;
    } catch {
      return null;
    }
  },
  saveLastSyncTime(timestamp: number): void {
    try {
      localStorage.setItem('minha_estante_last_drive_sync', timestamp.toString());
    } catch {}
  },
  loadDriveFileId(): string | null {
    try {
      return localStorage.getItem('minha_estante_drive_file_id');
    } catch {
      return null;
    }
  },
  saveDriveFileId(id: string | null): void {
    try {
      if (id) {
        localStorage.setItem('minha_estante_drive_file_id', id);
      } else {
        localStorage.removeItem('minha_estante_drive_file_id');
      }
    } catch {}
  },
  loadLocale(): string {
    try {
      return localStorage.getItem('mashelf_locale') || 'pt-BR';
    } catch {
      return 'pt-BR';
    }
  },
  saveLocale(locale: string): void {
    try {
      localStorage.setItem('mashelf_locale', locale);
    } catch {}
  },
};
