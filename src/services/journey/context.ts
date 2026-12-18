import type { ReadingAnchor } from '../../types/personalEntry';
import { formatAudioTime } from '../reader/audioTime';
import type { JourneyTranslations } from '../../i18n/journey';

/** UI context only. The persistent reference remains ReadingAnchor + primary EntryBookLink. */
export interface EntryContext {
  catalogId: string; bookId: number; bookUuid: string;
  source: 'book' | 'epub' | 'pdf' | 'audio'; readingAnchor: ReadingAnchor | null;
}
export function entriesChanged() { window.dispatchEvent(new Event('personal-entries-changed')); }
export function formatEntryAnchor(anchor: ReadingAnchor | null, labels: JourneyTranslations): string {
  if (!anchor) return '';
  if (anchor.type === 'epub_cfi') return `${labels.epubLocation}${anchor.chapter ? ` · ${anchor.chapter}` : ''}`;
  const value = anchor.type === 'audio_seconds' ? formatAudioTime(anchor.value) : anchor.value;
  return `${labels[anchor.type]}: ${value}${anchor.chapter ? ` · ${anchor.chapter}` : ''}`;
}
