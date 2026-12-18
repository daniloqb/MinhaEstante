import type {ButtonHTMLAttributes} from 'react';
import type {WoodPalette} from '../theme/woodTheme';

/** Shared presentation for the work's existing reading and playback actions. */
export function BookActionButton({palette,className='',...props}:ButtonHTMLAttributes<HTMLButtonElement>&{palette:WoodPalette}) {
 return <button type="button" {...props} className={`flex h-12 w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-60 ${className}`}
  style={{backgroundColor:palette.goldPrimary,color:palette.textOnGold,...props.style}}/>;
}
