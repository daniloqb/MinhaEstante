import React, { act } from 'react';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QuoteOfDayRotation, localCivilDay, quoteRotationKey } from '../services/journey/quoteOfDay';
import { QuoteOfDayCard } from '../components/home/QuoteOfDayCard';
import { PersonalEntryDetail } from '../components/journey/PersonalEntryDetail';
import { JourneyScreen } from '../screens/JourneyScreen';
import { PersonalEntryService } from '../services/journey/PersonalEntryService';
import { BookRepository } from '../services/database/bookRepository';
import { WebInMemoryDatabaseAdapter } from '../services/database/databaseService';
import { TRANSLATIONS } from '../i18n/translations';
import { DarkWalnutPalette as palette } from '../theme/woodTheme';
import type { PersonalEntry } from '../types/personalEntry';

const scope = vi.hoisted(() => ({ catalog: 'original' }));
vi.mock('../services/library/activeCatalog', async original => ({ ...await original<typeof import('../services/library/activeCatalog')>(), activeCatalogId: () => scope.catalog }));
vi.mock('../i18n/I18nContext', async () => {
  const { TRANSLATIONS: translations } = await import('../i18n/translations');
  return { useI18n: () => ({ t: translations['pt-BR'], locale: 'pt-BR' }) };
});
class Store {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}
const quote = (body = 'Citação sintética', patch: Partial<PersonalEntry> = {}): PersonalEntry => ({ uuid: crypto.randomUUID(), type:'quote', body, createdAt:1, updatedAt:1, isFavorite:false, tags:[], homeEligible:true, openQuestion:false, sourceAttribution:null, readingAnchor:null, ...patch });
const day = (n: number) => new Date(2026, 11, n, 12);
const j = TRANSLATIONS['pt-BR'].journey;
const mounted: ReactTestRenderer[] = [];
function mount(element: React.ReactElement) {
  let renderer!: ReactTestRenderer;
  act(() => { renderer = create(element, { createNodeMock: node => node.type === 'dialog' ? { showModal: vi.fn(), close: vi.fn() } : { focus: vi.fn() } }); });
  mounted.push(renderer); return renderer;
}
const text = (node: ReactTestInstance | string): string => typeof node === 'string' ? node : node.children.map(text).join('');
const settle = async () => { await act(async () => { await new Promise(resolve => setImmediate(resolve)); }); };
async function click(root: ReactTestInstance, label: string) {
  await act(async () => { root.findAllByType('button').find(node => text(node) === label || node.props['aria-label'] === label)!.props.onClick(); });
}
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
beforeEach(() => {
  scope.catalog = 'original';
  vi.useFakeTimers({ toFake:['Date', 'setTimeout', 'clearTimeout'] }); vi.setSystemTime(day(17));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('localStorage', new Store());
  vi.stubGlobal('window', new EventTarget()); vi.stubGlobal('document', { activeElement:null, visibilityState:'visible' }); vi.stubGlobal('HTMLElement', class {});
});
afterEach(() => { act(() => { mounted.splice(0).forEach(renderer => renderer.unmount()); }); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Quote rotation: civil day and minimal per-catalog metadata', () => {
  it('uses only valid explicitly eligible quotes and preserves choice across opening/order changes/reopening', () => {
    const store = new Store(), entries = [quote('Autorizada A'), quote('Autorizada B'), quote('Sem autorização', {homeEligible:false}), quote('Reflexão', {type:'reflection', homeEligible:false}), quote('Nota', {type:'note', homeEligible:false}), quote('Livre', {type:'free', homeEligible:false}), quote('   '), quote('Invalid date', {createdAt:-1})];
    const selected = new QuoteOfDayRotation(store).choose('original', entries, day(17))!;
    expect(['Autorizada A','Autorizada B']).toContain(selected.body);
    const updated = {...selected, body:'Texto editado\n\n🌳', updatedAt:2};
    expect(new QuoteOfDayRotation(store).choose('original', [...entries.filter(e => e.uuid !== selected.uuid), updated].reverse(), day(17))).toEqual(updated);
    const saved = JSON.parse(store.getItem(quoteRotationKey('original'))!);
    expect(Object.keys(saved).sort()).toEqual(['version','day','selectedUuid','seen','round'].sort());
    expect(JSON.stringify(saved)).not.toContain('Autorizada'); expect(JSON.stringify(saved)).not.toContain('Texto editado');
  });
  it('visits all five before repeating, starts new cycles and avoids adjacent repeats at the boundary', () => {
    const store = new Store(), entries = Array.from({length:5}, (_, i) => quote(`Citação ${i}`));
    const selections = Array.from({length:15}, (_, i) => new QuoteOfDayRotation(store).choose('original', entries, day(i+1))!.uuid);
    for (let i = 0; i < 15; i += 5) expect(new Set(selections.slice(i,i+5)).size).toBe(5);
    for (let i = 1; i < selections.length; i++) expect(selections[i]).not.toBe(selections[i-1]);
  });
  it('handles additions, same-day deletion/revocation, a single quote and an empty pool', () => {
    const rotation = new QuoteOfDayRotation(new Store()), entries = [quote('A'), quote('B'), quote('C')];
    const first = rotation.choose('original', entries, day(17))!, extra = quote('Nova');
    expect(rotation.choose('original', [...entries, extra], day(17))!.uuid).toBe(first.uuid);
    const remaining = entries.filter(e => e.uuid !== first.uuid);
    const replacement = rotation.choose('original', [...remaining, {...first, homeEligible:false}], day(17))!;
    expect(replacement.uuid).not.toBe(first.uuid);
    expect(rotation.choose('original', entries.filter(e => e.uuid !== replacement.uuid && e.uuid !== first.uuid), day(17))!.uuid).not.toBe(replacement.uuid);
    expect(rotation.choose('original', [extra], day(18))).toEqual(extra);
    expect(rotation.choose('original', [extra], day(19))).toEqual(extra);
    expect(rotation.choose('original', [], day(19))).toBeNull();
  });
  it('keeps independent histories and survives malformed/denied presentation storage without exposing text', () => {
    const store = new Store(), rotation = new QuoteOfDayRotation(store), a = quote('Biblioteca A'), b = quote('Biblioteca B');
    rotation.choose('library-a', [a], day(17)); rotation.choose('library-b', [b], day(18));
    expect(JSON.parse(store.getItem(quoteRotationKey('library-a'))!).seen).toEqual([a.uuid]);
    expect(JSON.parse(store.getItem(quoteRotationKey('library-b'))!).seen).toEqual([b.uuid]);
    store.setItem(quoteRotationKey('damaged'), '{bad-json'); expect(rotation.choose('damaged', [a], day(17))).toEqual(a);
    const blocked = new QuoteOfDayRotation({getItem:()=>{throw Error('denied');},setItem:()=>{throw Error('denied');}});
    const entries = [a,b], first = blocked.choose('denied', entries, day(17)); expect(blocked.choose('denied', entries, day(17))).toEqual(first);
    expect(blocked.choose('denied', entries, day(18))).not.toEqual(first);
  });
  it('uses the device civil date around midnight, including a local evening already in the next UTC day', () => {
    vi.stubEnv('TZ', 'America/Sao_Paulo');
    const before = new Date(2026,11,17,23,59,59), after = new Date(2026,11,18,0,0,1);
    expect(localCivilDay(before)).toBe('2026-12-17'); expect(localCivilDay(after)).toBe('2026-12-18');
    // UTC has already moved to the 18th while the device civil date is still the 17th.
    expect(before.toISOString().slice(0,10)).toBe('2026-12-18');
  });
});

describe('Home daily quote with the existing domain and full-record view', () => {
  it('shows an eligible preview/attribution, opens the shared full view and changes no reading/domain data', async () => {
    const db = new WebInMemoryDatabaseAdapter(), service = new PersonalEntryService(db);
    const book = await new BookRepository(db).insert({uuid:crypto.randomUUID(),titulo:'Obra sintética',autores:['Autoria da obra'],generos:[],origem:'manual',tenho_fisico:true,status_leitura:'quero_ler',dataCadastro:1,dataAtualizacao:1});
    const body = 'Citação pessoal 🌳 漢字\n\nParágrafo preservado. '.repeat(100);
    const entry = await service.saveWithBooks(null, {type:'quote',body,homeEligible:true,readingAnchor:{type:'physical_page',value:135}}, [book.uuid!], book.uuid!);
    await service.create({type:'quote',body:'Citação privada'}); await service.create({type:'reflection',body:'Reflexão privada'});
    const before = db.exportSnapshot(), onOpenBook = vi.fn();
    const renderer = mount(<QuoteOfDayCard palette={palette} books={[book]} catalogId="original" service={service} rotation={new QuoteOfDayRotation(new Store())} onOpenQuotes={vi.fn()} onOpenBook={onOpenBook} />);
    await settle(); expect(text(renderer.root)).toContain('Autoria da obra'); expect(text(renderer.root)).toContain(book.titulo);
    expect(text(renderer.root)).not.toContain('Citação privada'); expect(text(renderer.root)).not.toContain('Reflexão privada'); expect(text(renderer.root)).not.toContain(body);
    const preview = renderer.root.findAllByType('span').find(node => node.props.className?.includes('line-clamp-5'))!; expect(text(preview).length).toBeLessThanOrEqual(421);
    await click(renderer.root, j.viewQuote);
    expect(renderer.root.findByType(PersonalEntryDetail).props.entry.uuid).toBe(entry.uuid); expect(text(renderer.root)).toContain(body); expect(text(renderer.root)).toContain('135');
    await click(renderer.root, `${book.titulo} · ${j.primary}`); expect(onOpenBook).toHaveBeenCalledWith(book);
    await click(renderer.root, TRANSLATIONS['pt-BR'].common.back); expect(renderer.root.findAllByType(PersonalEntryDetail)).toHaveLength(0);
    expect(db.exportSnapshot()).toEqual(before); await db.close();
  });
  it('refreshes edited text/links, replaces revoked/deleted quotes and offers access to Minhas Citações when empty', async () => {
    const db = new WebInMemoryDatabaseAdapter(), service = new PersonalEntryService(db), onOpenQuotes = vi.fn();
    const first = await service.create({type:'quote',body:'Original',homeEligible:true});
    const renderer = mount(<QuoteOfDayCard palette={palette} books={[]} catalogId="original" service={service} rotation={new QuoteOfDayRotation(new Store())} onOpenQuotes={onOpenQuotes} onOpenBook={vi.fn()} />);
    await settle(); await service.update(first.uuid,{body:'Atualizado',sourceAttribution:{author:'Autoria atribuída'}});
    await act(async () => { window.dispatchEvent(new Event('personal-entries-changed')); }); await settle();
    expect(text(renderer.root)).toContain('Atualizado'); expect(text(renderer.root)).toContain('Autoria atribuída');
    const next = await service.create({type:'quote',body:'Outra autorizada',homeEligible:true}); await service.update(first.uuid,{homeEligible:false});
    await act(async () => { window.dispatchEvent(new Event('personal-entries-changed')); }); await settle(); expect(text(renderer.root)).not.toContain('Atualizado'); expect(text(renderer.root)).toContain('Outra autorizada');
    await service.delete(next.uuid); await act(async () => { window.dispatchEvent(new Event('personal-entries-changed')); }); await settle();
    expect(text(renderer.root)).toContain(j.dailyQuoteInvite); await click(renderer.root,j.quotes); expect(onOpenQuotes).toHaveBeenCalledOnce();
    await db.close();
  });
  it('changes at the local midnight and remains stable on refresh/focus within the day', async () => {
    vi.setSystemTime(new Date(2026,11,17,23,59,59));
    const entries = [quote('Primeira'),quote('Segunda')], service = {eligibleQuotes:vi.fn(async()=>entries),get:vi.fn(async(uuid:string)=>entries.find(e=>e.uuid===uuid)??null),listBooks:vi.fn(async()=>[])};
    const renderer = mount(<QuoteOfDayCard palette={palette} books={[]} catalogId="original" service={service} rotation={new QuoteOfDayRotation(new Store())} onOpenQuotes={vi.fn()} onOpenBook={vi.fn()} />);
    await settle(); const first = text(renderer.root);
    await act(async()=>{window.dispatchEvent(new Event('focus'));}); await settle(); expect(text(renderer.root)).toBe(first);
    await act(async()=>{await vi.advanceTimersByTimeAsync(1100);}); await settle(); expect(text(renderer.root)).not.toBe(first);
    const calls=service.eligibleQuotes.mock.calls.length; await act(async()=>{await vi.advanceTimersByTimeAsync(60_000);}); expect(service.eligibleQuotes).toHaveBeenCalledTimes(calls);
  });
  it('drops old catalog text and ignores a late query after switching to another scoped service', async () => {
    const old = deferred<PersonalEntry[]>(), a = quote('Texto da biblioteca A'), b = quote('Texto da biblioteca B');
    const serviceA={eligibleQuotes:vi.fn().mockResolvedValueOnce([a]).mockReturnValueOnce(old.promise),get:vi.fn(async()=>a),listBooks:vi.fn(async()=>[])};
    const rotation = new QuoteOfDayRotation(new Store()), callbacks={onOpenQuotes:vi.fn(),onOpenBook:vi.fn()}, books: [] = [];
    const renderer=mount(<QuoteOfDayCard palette={palette} books={books} catalogId="original" service={serviceA} rotation={rotation} {...callbacks}/>);
    await settle(); expect(text(renderer.root)).toContain(a.body);
    await act(async()=>{window.dispatchEvent(new Event('personal-entries-changed'));});
    scope.catalog='library-b'; const serviceB={eligibleQuotes:vi.fn(async()=>[b]),get:vi.fn(async()=>b),listBooks:vi.fn(async()=>[])};
    await act(async()=>{renderer.update(<QuoteOfDayCard palette={palette} books={books} catalogId="library-b" service={serviceB} rotation={rotation} {...callbacks}/>);}); await settle();
    expect(text(renderer.root)).toContain(b.body); expect(text(renderer.root)).not.toContain(a.body);
    await act(async()=>{old.resolve([a]);}); expect(text(renderer.root)).toContain(b.body); expect(text(renderer.root)).not.toContain(a.body);
  });
  it('revalidates authorization before opening, hides on DB failure and opens the requested quotes area', async () => {
    const entry=quote('Revogada antes do clique');
    const service={eligibleQuotes:vi.fn().mockResolvedValueOnce([entry]).mockResolvedValue([]),get:vi.fn(async()=>({...entry,homeEligible:false})),listBooks:vi.fn(async()=>[])};
    const renderer=mount(<QuoteOfDayCard palette={palette} books={[]} catalogId="original" service={service} rotation={new QuoteOfDayRotation(new Store())} onOpenQuotes={vi.fn()} onOpenBook={vi.fn()}/>);
    await settle(); await click(renderer.root,j.viewQuote); await settle(); expect(renderer.root.findAllByType(PersonalEntryDetail)).toHaveLength(0); expect(text(renderer.root)).toContain(j.dailyQuoteInvite);
    service.eligibleQuotes.mockRejectedValueOnce(Error('Synthetic DB failure')); await act(async()=>{window.dispatchEvent(new Event('personal-entries-changed'));}); await settle(); expect(renderer.toJSON()).toBeNull();
    const journey=mount(<JourneyScreen palette={palette} books={[]} catalogId="original" initialArea="quotes" onOpenBook={vi.fn()}/>);
    expect(journey.root.findAllByProps({role:'tab'}).find(node=>node.props['aria-selected'])!.children).toEqual([j.quotes]);
  });
});
