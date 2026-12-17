import type { PluginListenerHandle } from '@capacitor/core';
import type { ReadingAnchor } from '../../types/personalEntry';
import { validCfi } from './EpubReading';
import type { AudioBridge, AudioIdentity } from './audioAndroid';

export interface ReaderAnnotationEvent { readerId: string; requestId: string; cfi?: string | null; chapter?: string; page?: number | null; total?: number }
export interface ReaderAnnotationBridge {
  addListener(name: 'readerAnnotation', listener: (event: ReaderAnnotationEvent) => void): Promise<PluginListenerHandle>;
  resumeAnnotation(options: { readerId: string; requestId: string }): Promise<void>;
}
export type OnReaderAnnotation = (anchor: ReadingAnchor | null) => Promise<void>;
export function epubAnnotation(event: Pick<ReaderAnnotationEvent, 'cfi' | 'chapter'>): ReadingAnchor | null {
  const chapter = event.chapter?.trim() ? event.chapter.slice(0, 500) : undefined;
  if (validCfi(event.cfi)) return { type: 'epub_cfi', value: event.cfi, ...(chapter ? { chapter } : {}) };
  return chapter ? { type: 'chapter_text', value: chapter } : null;
}
export function pdfAnnotation(event: Pick<ReaderAnnotationEvent, 'page' | 'total'>): ReadingAnchor | null {
  return Number.isSafeInteger(event.page) && event.page! >= 1 && Number.isSafeInteger(event.total) && event.page! <= event.total! ? { type: 'pdf_page', value: event.page! } : null;
}
/** This event never visits/checkpoints the reading model. The native instance stays alive while hidden. */
export async function listenForAnnotations(bridge: ReaderAnnotationBridge, readerId: string, currentCatalog: () => string, catalogId: string,
  decode: (event: ReaderAnnotationEvent) => ReadingAnchor | null, onAnnotation: OnReaderAnnotation) {
  let active = true, pending = false, lastRequestId: string | undefined;
  const listener = await bridge.addListener('readerAnnotation', event => {
    if (!active || pending || event.requestId === lastRequestId || event.readerId !== readerId || !/^[a-f0-9-]{36}$/i.test(event.requestId)) return;
    pending = true; lastRequestId = event.requestId;
    void (async () => {
      try { if (currentCatalog() === catalogId) await onAnnotation(decode(event)); }
      finally { pending = false; await bridge.resumeAnnotation({ readerId, requestId: event.requestId }).catch(() => {}); }
    })().catch(() => {});
  });
  return { remove: async () => { active = false; await listener.remove(); } };
}
/** status() samples Media3's live clock; no control/checkpoint/seek is sent. */
export async function captureAudioAnnotation(bridge: Pick<AudioBridge, 'status'>, identity: AudioIdentity, catalog: () => string): Promise<ReadingAnchor | null> {
  if (catalog() !== identity.catalogId) throw new Error('CONTEXT_CHANGED');
  const state = await bridge.status();
  if (catalog() !== identity.catalogId || !state.active || state.catalogId !== identity.catalogId || state.bookId !== identity.bookId || state.attachmentId !== identity.attachmentId) throw new Error('CONTEXT_CHANGED');
  if (!Number.isFinite(state.position) || state.position! < 0) return null;
  const chapter = state.chapters?.filter(item => item.start <= state.position!).at(-1)?.title;
  return { type: 'audio_seconds', value: state.position!, ...(chapter?.trim() ? { chapter } : {}) };
}
