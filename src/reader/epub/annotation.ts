/** Snapshot the engine at the action, independently of the last persisted/polled CFI. */
export function captureEpubAnnotation(location: unknown, toc: { href: string; label?: string }[]) {
  const start = (location as { start?: { cfi?: unknown; href?: string } } | null)?.start;
  const cfi = typeof start?.cfi === 'string' && /^epubcfi\(/.test(start.cfi) && start.cfi.length <= 8192 ? start.cfi : null;
  const href = start?.href?.split('#')[0];
  const chapter = toc.find(item => item.href.split('#')[0] === href)?.label?.replace(/\s+/g, ' ').trim().slice(0, 500) ?? '';
  return { cfi, chapter };
}
