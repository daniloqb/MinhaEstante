import {type Book, type ShelfTab, type GroupByMode, isBookInTab, hasBookFormat} from '../../types/book';
import type {ShelfPresentation} from '../../services/storage/shelfPresentation';

/** Existing shelf predicates and ordering, applied once to the complete collection. */
export function selectShelfBooks(books: Book[], statusTab: ShelfTab, preferences: ShelfPresentation): Book[] {
  const {selectedFormat, textQuery, selectedYear, selectedGenre, selectedRatingMin, sortBy} = preferences;
    // 1. Consulta da aba ativa (Todos / Lidos / Quero Ler)
    let list = books.filter((b) => isBookInTab(b, statusTab));

    // 1.1 Filtro por Formato da Obra (Livros Físicos vs E-books vs Audiolivros)
    if (selectedFormat === 'fisico') {
      list = list.filter((b) => hasBookFormat(b, 'fisico'));
    } else if (selectedFormat === 'ebook') {
      list = list.filter((b) => hasBookFormat(b, 'ebook'));
    } else if (selectedFormat === 'audiolivro') {
      list = list.filter((b) => hasBookFormat(b, 'audiolivro'));
    }

    // 2. Filtro de texto
    if (textQuery.trim()) {
      const q = textQuery.toLowerCase().trim();
      list = list.filter((b) => {
        return (
          b.titulo.toLowerCase().includes(q) ||
          b.autores.some((a) => a.toLowerCase().includes(q)) ||
          (b.observacoes && b.observacoes.toLowerCase().includes(q)) ||
          (b.descricao && b.descricao.toLowerCase().includes(q))
        );
      });
    }

    // 3. Filtro por Ano de leitura:
    // Regra: nas abas Quero ler e Meus Livros, livros sem ano de leitura ficam de fora quando o filtro de ano está ativo.
    if (selectedYear != null) {
      list = list.filter((b) => b.anoLeitura === selectedYear);
    }

    // 4. Filtro por gênero
    if (selectedGenre) {
      list = list.filter((b) =>
        b.generos.some((g) => g.toLowerCase() === selectedGenre.toLowerCase())
      );
    }

    // 5. Filtro por nota mínima
    if (selectedRatingMin != null) {
      list = list.filter((b) => b.nota != null && b.nota >= selectedRatingMin);
    }

    // 6. Ordenação
    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'DATA_LEITURA': {
          const monthA =
            a.mesLeitura != null && a.mesLeitura >= 1 && a.mesLeitura <= 12
              ? a.mesLeitura
              : null;
          const monthB =
            b.mesLeitura != null && b.mesLeitura >= 1 && b.mesLeitura <= 12
              ? b.mesLeitura
              : null;
          const yearA = a.anoLeitura != null ? a.anoLeitura : null;
          const yearB = b.anoLeitura != null ? b.anoLeitura : null;

          const hasValidA = monthA != null && yearA != null;
          const hasValidB = monthB != null && yearB != null;

          if (hasValidA && !hasValidB) return -1;
          if (!hasValidA && hasValidB) return 1;
          if (!hasValidA && !hasValidB) return 0;

          // Critério principal: Mês em ordem crescente (Janeiro=1 a Dezembro=12)
          if (monthA !== monthB) {
            return monthA! - monthB!;
          }

          // Critério secundário: Ano em ordem crescente (mais antigo ao mais recente)
          if (yearA !== yearB) {
            return yearA! - yearB!;
          }

          // Ordem estável para mesmo mês e ano
          return 0;
        }
        case 'TITULO':
          return a.titulo.localeCompare(b.titulo);
        case 'AUTOR': {
          const authA = a.autores[0] || '';
          const authB = b.autores[0] || '';
          return authA.localeCompare(authB);
        }
        case 'NOTA': {
          const ratingA = a.nota ?? -1;
          const ratingB = b.nota ?? -1;
          return ratingB - ratingA;
        }
        case 'DATA_CADASTRO':
          return b.dataCadastro - a.dataCadastro;
        default:
          return 0;
      }
    });
}

/** Existing year/first-author/first-genre shelves. None deliberately produces no groups. */
export function groupShelfBooks(books: Book[], groupBy: GroupByMode, statusTab: ShelfTab): [string | number | null, Book[]][] {
  if (groupBy === 'NENHUM') return [];
    if (groupBy === 'ANO') {
      const map = new Map<number | null, Book[]>();
      books.forEach((book) => {
        const year =
          statusTab === 'lido'
            ? book.anoLeitura ?? null
            : (book.anoLeitura || book.anoPublicacao) ?? null;
        if (!map.has(year)) map.set(year, []);
        map.get(year)!.push(book);
      });

      return Array.from(map.entries()).sort((a, b) => {
        if (a[0] == null) return 1;
        if (b[0] == null) return -1;
        return b[0] - a[0];
      });
    }

    if (groupBy === 'AUTOR') {
      const map = new Map<string, Book[]>();
      books.forEach((book) => {
        const author = book.autores[0] || 'Autor desconhecido';
        if (!map.has(author)) map.set(author, []);
        map.get(author)!.push(book);
      });
      return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    }

    // GENERO
    const map = new Map<string, Book[]>();
    books.forEach((book) => {
      const genre = book.generos[0] || 'Geral';
      if (!map.has(genre)) map.set(genre, []);
      map.get(genre)!.push(book);
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
}
