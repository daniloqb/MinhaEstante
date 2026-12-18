import { Capacitor, registerPlugin } from '@capacitor/core';
import { DatabaseService } from '../database/databaseService';
import { CoverStorageService } from '../storage/coverStorageService';
import { createIsolatedAndroidRestore } from '../storage/backupV2/restore/execution/android/runtime';
import { bindStartupCatalog, ORIGINAL_LIBRARY } from './activeCatalog';
import type { Book } from '../../types/book';
import type {BookAttachment} from '../../types/digitalMedia';

type Reply<T> = {status: 'success'; value: T} | {status: 'error'; code: string};
export interface LibrarySelection { version: 1; active: string; previous?: string; generation: number }
export interface LibrarySummary {
  id: string; kind: 'original' | 'restored' | 'empty'; books?: number; version?: 1 | 2 | 3 | 4; restoredAt?: number;
  available: boolean; integrity: 'unchecked' | 'verified' | 'legacy-checked' | 'unavailable';
  revision?: string; activatedBefore?: boolean;
}
export interface LibraryPreview { summary: LibrarySummary; books: Book[]; attachments: number; positions: number; sessions: number; progress: number; media?: Pick<BookAttachment, 'bookId'|'type'|'format'|'sizeBytes'>[] }
type SelectionRequest = {expectedActive:string;expectedGeneration:number;confirmed:true};
export interface LibraryDeletion {id:string;revision:string}
interface Bridge {
  startEmpty(r:SelectionRequest):Promise<Reply<{selection:LibrarySelection}>>;
  previewDeletion(r:{id:string}):Promise<Reply<LibraryDeletion>>;
  deleteLibrary(r:SelectionRequest&LibraryDeletion):Promise<Reply<{deleted:true;bytesRemoved:number}>>;
  bootstrap(): Promise<Reply<{selection: LibrarySelection; catalog: LibrarySummary}>>;
  list(): Promise<Reply<{selection: LibrarySelection; catalogs: LibrarySummary[]}>>;
  preview(r: {id: string}): Promise<Reply<LibrarySummary>>;
  registerLegacy(r: {id: string}): Promise<Reply<unknown>>;
  activate(r: {id: string; revision: string; expectedActive: string; expectedGeneration: number; confirmed: true}): Promise<Reply<{selection: LibrarySelection}>>;
}
export const NativeLibraries = registerPlugin<Bridge>('LibraryActivation');
export function libraryValue<T>(reply: Reply<T>): T {
  if (reply.status === 'success') return reply.value;
  // Codes only. Never include paths, SAF references, SQL or bibliographic content in errors.
  throw new Error(reply.code);
}
export function libraryActivationAvailable() {
  return __ATTACHMENTS_DEV_BUILD__ && Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('LibraryActivation');
}
export async function resolveStartupLibrary() {
  const proof = libraryValue(await NativeLibraries.bootstrap());
  if (proof.selection.active === ORIGINAL_LIBRARY) return undefined;
  const runtime = await createIsolatedAndroidRestore(proof.selection.active, undefined, 'dev-isolated');
  try {
    await runtime.db.migratePersonalEntries();
    bindStartupCatalog(proof.selection.active,proof.catalog.kind);
    return runtime.db;
  } catch (error) {
    await runtime.close();
    throw error;
  }
}
export async function listLibraries() {
  // Upgrade only known successful v1 imports from 4.6; native validates ownership,
  // empty restore journal, no digital history, schema and the isolated cover namespace.
  const result = libraryValue(await NativeLibraries.list());
  for (const row of result.catalogs) if (row.kind === 'restored' && localStorage.getItem(`settings-legacy-${row.id}`) === 'completed') {
    try { libraryValue(await NativeLibraries.registerLegacy({id: row.id})); } catch { /* A damaged target must not hide the other libraries. */ }
  }
  return libraryValue(await NativeLibraries.list());
}
export async function previewLibrary(id: string): Promise<LibraryPreview> {
  const summary = libraryValue(await NativeLibraries.preview({id}));
  if (id === ORIGINAL_LIBRARY) {
    // The native summary describes the original without reading the selected facade.
    // Opening an original preview must never initialize/migrate its database.
    const books: Book[] = [];
    return {summary, books, attachments: 0, positions: 0, sessions: 0, progress: 0};
  }
  const runtime = await createIsolatedAndroidRestore(id, undefined, 'dev-isolated');
  try {
    if (summary.integrity === 'verified' && !summary.activatedBefore) {
      const inspected = await runtime.inspectLibrary(async r => {
        if (!r.coverReference) throw new Error('MEDIA_UNAVAILABLE');
        const encoded = await CoverStorageService.readCoverBinary(r.coverReference);
        if (!encoded) throw new Error('MEDIA_UNAVAILABLE');
        return new Blob([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))]);
      });
      if (inspected.integrity !== 'verified') throw new Error('INTEGRITY_MISMATCH');
    }
    const catalog = await runtime.domain.read();
    await CoverStorageService.warmDisplayCache(catalog.books);
    const closing = libraryValue(await NativeLibraries.preview({id}));
    if (closing.revision !== summary.revision) throw new Error('STALE_SELECTION');
    return {summary, books: catalog.books, attachments: catalog.attachments.length, positions: catalog.positions.length,
      sessions: catalog.sessions.length, progress: catalog.progress.length,
      media: catalog.attachments.map(({bookId,type,format,sizeBytes})=>({bookId,type,format,sizeBytes}))};
  } finally { await runtime.close(); }
}
/** After durable commit this process remains fenced until reload; never resume it on a UI error. */
export async function activateLibrary(preview: LibraryPreview, selection: LibrarySelection, reload = () => window.location.reload(), blockingText?: string) {
  if (!preview.summary.revision) throw new Error('STALE_SELECTION');
  const db = DatabaseService.getInstance();
  let blocker: HTMLDialogElement | undefined;
  if (blockingText && typeof document !== 'undefined') {
    blocker = document.createElement('dialog'); blocker.textContent = blockingText;
    blocker.setAttribute('aria-label',blockingText); blocker.style.cssText='max-width:32rem;padding:2rem;border-radius:1rem;margin:auto';
    blocker.addEventListener('cancel',event=>event.preventDefault()); document.body.append(blocker); blocker.showModal();
  }
  try { await db.freezeForLibrarySwitch(); } catch (error) { blocker?.remove(); throw error; }
  let rejected = false;
  try {
    let reply: Awaited<ReturnType<Bridge['activate']>>;
    try { reply = await NativeLibraries.activate({id: preview.summary.id, revision: preview.summary.revision,
      expectedActive: selection.active, expectedGeneration: selection.generation, confirmed: true}); }
    catch { throw new Error('LIBRARY_SWITCH_REOPEN_REQUIRED'); }
    if (reply.status === 'error') { rejected = true; libraryValue(reply); }
    const result = libraryValue(reply);
    // A failed reload must not expose the previous process as writable after COMMIT.
    try { reload(); } catch { /* The blocking overlay instructs the user to reopen. */ }
    return result.selection;
  } finally { if (rejected) { db.cancelLibrarySwitch(); blocker?.remove(); } }
}

/** Selection commit always uses the existing process fence and reload, including a newly empty catalog. */
export async function startEmptyLibrary(selection:LibrarySelection,reload=()=>window.location.reload()) {
  const db=DatabaseService.getInstance();await db.freezeForLibrarySwitch();
  let rejected=false;
  try {
    let reply:Awaited<ReturnType<Bridge['startEmpty']>>;
    try {reply=await NativeLibraries.startEmpty({expectedActive:selection.active,expectedGeneration:selection.generation,confirmed:true});}
    catch {throw new Error('LIBRARY_SWITCH_REOPEN_REQUIRED');}
    if(reply.status==='error') {rejected=reply.code!=='LIBRARY_SWITCH_REOPEN_REQUIRED';libraryValue(reply);}
    const result=libraryValue(reply);try{reload();}catch{/* Committed process stays fenced. */}return result.selection;
  } finally {if(rejected)db.cancelLibrarySwitch();}
}
export async function previewLibraryDeletion(id:string) {return libraryValue(await NativeLibraries.previewDeletion({id}));}
export async function deleteInactiveLibrary(proof:LibraryDeletion,selection:LibrarySelection) {
  const db=DatabaseService.getInstance();await db.freezeForLibrarySwitch();let release=false;
  try {
    let reply:Awaited<ReturnType<Bridge['deleteLibrary']>>;
    try {reply=await NativeLibraries.deleteLibrary({...proof,expectedActive:selection.active,expectedGeneration:selection.generation,confirmed:true});}
    catch {throw new Error('LIBRARY_DELETE_INCOMPLETE');}
    release=reply.status==='success'||reply.code!=='LIBRARY_DELETE_INCOMPLETE';return libraryValue(reply);
  } finally {if(release)db.cancelLibrarySwitch();}
}
