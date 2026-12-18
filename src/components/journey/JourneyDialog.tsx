import { useEffect, useId, useRef, type ReactNode } from 'react';
import type { WoodPalette } from '../../theme/woodTheme';

/** Native dialog participates in App's existing Android/browser back handling. */
export function JourneyDialog({ palette, title, onCancel, children }: {
  palette: WoodPalette; title: string; onCancel: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const opener = document.activeElement;
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return <dialog ref={ref} aria-modal="true" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onCancel(); }}
    className="m-auto w-[calc(100%-1rem)] max-w-2xl max-h-[calc(100dvh-1rem)] overflow-y-auto overscroll-contain rounded-xl border shadow-2xl backdrop:bg-black/65"
    style={{ backgroundColor: palette.paperSurface, color: palette.textOnPaper, borderColor: palette.paperBorder }}>
    <div className="p-4 sm:p-6">
      <h2 id={titleId} className="font-serif font-bold text-2xl mb-4">{title}</h2>
      {children}
    </div>
  </dialog>;
}
