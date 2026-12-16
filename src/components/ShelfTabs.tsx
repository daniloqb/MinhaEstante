import {BookOpen, Check, Bookmark, Handshake} from 'lucide-react';
import type {Book, ShelfTab} from '../types/book';
import {isBookOwned} from '../types/book';
import type {WoodPalette} from '../theme/woodTheme';
import {useI18n} from '../i18n/I18nContext';
import {ReadingFeatureGate} from './ReadingFeatureGate';
import {ShelfTabButton} from './ShelfTabButton';

interface ShelfTabsProps {
  palette: WoodPalette;
  books: Book[];
  selected: ShelfTab | 'emprestados';
  onSelect: (tab: ShelfTab) => void;
  onOpenReading?: () => void;
  onOpenLoans?: () => void;
}
export function ShelfTabs({palette, books, selected, onSelect, onOpenReading, onOpenLoans}: ShelfTabsProps) {
  const {t} = useI18n();
  return <div className="flex items-center p-0.5 rounded-xl border overflow-x-auto scrollbar-none gap-0.5 max-w-full"
    style={{backgroundColor: palette.woodDark, borderColor: `${palette.woodBorder}70`}}>
    <ShelfTabButton palette={palette} label={t.home.filterFormatAll} count={books.filter(isBookOwned).length}
      selected={selected === 'todos' || selected === 'meus_livros'} icon={<BookOpen size={15}/>} onClick={() => onSelect('todos')}/>
    <ReadingFeatureGate mode="navigation" palette={palette} onNavigate={onOpenReading}/>
    <ShelfTabButton palette={palette} label={t.status.read} count={books.filter(book => book.status_leitura === 'lido').length}
      selected={selected === 'lido'} icon={<Check size={15}/>} onClick={() => onSelect('lido')}/>
    <ShelfTabButton palette={palette} label={t.status.wantToRead} count={books.filter(book => book.status_leitura === 'quero_ler').length}
      selected={selected === 'quero_ler'} icon={<Bookmark size={15}/>} onClick={() => onSelect('quero_ler')}/>
    <ShelfTabButton palette={palette} label={t.home.loanTab} count={books.filter(book => book.emprestimo && !book.emprestimo.devolvido).length}
      selected={selected === 'emprestados'} icon={<Handshake size={15}/>} onClick={onOpenLoans}/>
  </div>;
}
