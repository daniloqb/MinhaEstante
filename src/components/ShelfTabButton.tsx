import type {ReactNode} from 'react';
import type {WoodPalette} from '../theme/woodTheme';

interface ShelfTabButtonProps {
  palette: WoodPalette;
  label: string;
  count: number;
  selected?: boolean;
  icon?: ReactNode;
  onClick?: () => void;
}
/** The existing shelf button and count, shared with the gated reading tab. */
export function ShelfTabButton({palette, label, count, selected = false, icon, onClick}: ShelfTabButtonProps) {
  return <button type="button" onClick={onClick}
    className="px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg font-sans font-semibold text-xs sm:text-sm transition-all cursor-pointer whitespace-nowrap flex items-center gap-1 sm:gap-1.5 shrink-0 select-none"
    style={{backgroundColor: selected ? palette.goldPrimary : 'transparent', color: selected ? palette.textOnGold : palette.textOnWood}}>
    {icon}<span>{label}</span>
    <span className="px-1.5 py-0.2 sm:px-2 sm:py-0.5 rounded-full text-[11px] sm:text-xs font-sans font-bold tabular-nums"
      style={{backgroundColor: selected ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.18)', color: selected ? palette.textOnGold : palette.textOnWood}}>{count}</span>
  </button>;
}
