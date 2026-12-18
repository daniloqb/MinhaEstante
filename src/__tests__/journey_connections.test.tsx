import React, { act, useState } from 'react';
import { create, type ReactTestRenderer, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JourneyScreen } from '../screens/JourneyScreen';
import { PersonalEntryDetail } from '../components/journey/PersonalEntryDetail';
import { ConnectIdeaDialog } from '../components/journey/ConnectIdeaDialog';
import { EntryConnections } from '../components/journey/EntryConnections';
import { PersonalEntryForm } from '../components/journey/PersonalEntryForm';
import { ContextualEntryProvider } from '../components/journey/ContextualEntryProvider';
import { PersonalEntryService } from '../services/journey/PersonalEntryService';
import { BookRepository } from '../services/database/bookRepository';
import { EntryLinkRepository } from '../services/database/entryLinkRepository';
import { WebInMemoryDatabaseAdapter } from '../services/database/databaseService';
import { WebPersistentDatabaseAdapter } from '../services/database/webPersistentDatabaseAdapter';
import { TransactionalSqliteTestDatabase } from './helpers/TransactionalSqliteTestDatabase';
import { TestRecords, testLocks } from './helpers/OpfsTestBackend';
import { TRANSLATIONS } from '../i18n/translations';
import { DarkWalnutPalette as palette } from '../theme/woodTheme';

const scope=vi.hoisted(()=>({catalog:'original'}));
vi.mock('../services/library/activeCatalog',async original=>({...await original<typeof import('../services/library/activeCatalog')>(),activeCatalogId:()=>scope.catalog}));
vi.mock('../i18n/I18nContext',async()=>{const {TRANSLATIONS:values}=await import('../i18n/translations');return{useI18n:()=>({t:values['pt-BR'],locale:'pt-BR'})};});
const t=TRANSLATIONS['pt-BR'],j=t.journey;
const mounted:ReactTestRenderer[]=[];
const bookData=(titulo='Obra A')=>({uuid:crypto.randomUUID(),titulo,origem:'manual' as const,autores:['Autor sintético'],generos:[],tenho_fisico:false,status_leitura:'quero_ler' as const,dataCadastro:1,dataAtualizacao:1});
function mount(node:React.ReactElement){let renderer!:ReactTestRenderer;act(()=>{renderer=create(node,{createNodeMock:node=>node.type==='dialog'?{showModal:vi.fn(),close:vi.fn()}:{focus:vi.fn()}});});mounted.push(renderer);return renderer;}
const text=(node:ReactTestInstance|string):string=>typeof node==='string'?node:node.children.map(text).join('');
async function settle(){await act(async()=>{await new Promise(resolve=>setImmediate(resolve));});}
async function flush(){await act(async()=>{await vi.advanceTimersByTimeAsync(210);});await settle();}
async function click(root:ReactTestInstance,label:string){await act(async()=>{root.findAllByType('button').find(node=>text(node)===label||node.props['aria-label']===label)!.props.onClick();});await settle();}
async function change(node:ReactTestInstance,value:string|boolean){await act(async()=>{node.props.onChange({target:{value,checked:value}});});}
async function submit(root:ReactTestInstance){await act(async()=>{root.findByType('form').props.onSubmit({preventDefault(){}});await new Promise(resolve=>setImmediate(resolve));});}
async function fixture(){const db=new WebInMemoryDatabaseAdapter(),service=new PersonalEntryService(db),books=new BookRepository(db);const a=await books.insert(bookData()),b=await books.insert(bookData('Obra B'));const quote=await service.saveWithBooks(null,{type:'quote',body:'Citação de origem\n🌳',tags:['origem']},[a.uuid!,b.uuid!],a.uuid!);const reflection=await service.saveWithBooks(null,{type:'reflection',body:'Pergunta original?',openQuestion:true,tags:['pensar']},[b.uuid!],b.uuid!);return{db,service,a,b,quote,reflection};}
async function openEntry(renderer:ReactTestRenderer,type:string){await act(async()=>{renderer.root.findAllByType('button').find(node=>node.props['aria-label']?.startsWith(`${j.readMore} · ${type}`))!.props.onClick();});await settle();}
beforeEach(()=>{scope.catalog='original';vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);vi.stubGlobal('window',new EventTarget());vi.stubGlobal('document',{activeElement:null});vi.stubGlobal('HTMLElement',class{});});
afterEach(()=>{act(()=>{mounted.splice(0).forEach(renderer=>renderer.unmount());});vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});

describe.each(['SQLite desktop','Web CAS'] as const)('Atomic inspired reflection — %s',kind=>{
  it('creates one reflection with books and new inspired_by original, preserving the original open question',async()=>{
    const db=kind==='SQLite desktop'?new TransactionalSqliteTestDatabase():new WebPersistentDatabaseAdapter(new TestRecords(),testLocks());
    try{const service=new PersonalEntryService(db),book=await new BookRepository(db).insert(bookData());const original=await service.create({type:'reflection',body:'Pergunta sem resposta\n🌳',openQuestion:true});
      const created=await service.createInspiredReflection(original.uuid,{type:'reflection',body:'Pensamento novo\n\n漢字'},[book.uuid!],book.uuid!);
      expect(await service.listConnections(original.uuid)).toMatchObject([{sourceUuid:created.uuid,targetUuid:original.uuid,relation:'inspired_by'}]);expect(await service.get(original.uuid)).toEqual(original);expect((await service.listBooks(created.uuid))[0]).toMatchObject({bookUuid:book.uuid,isPrimary:true});expect(await service.list()).toHaveLength(2);
    }finally{await db.close();}
  });
  it('rolls back the reflection and book links if link insertion fails or the original is missing',async()=>{
    const db=kind==='SQLite desktop'?new TransactionalSqliteTestDatabase():new WebPersistentDatabaseAdapter(new TestRecords(),testLocks());
    try{const service=new PersonalEntryService(db),book=await new BookRepository(db).insert(bookData()),original=await service.create({type:'quote',body:'Origem'});
      const failure=vi.spyOn(EntryLinkRepository.prototype,'insert').mockRejectedValueOnce(Error('Synthetic link failure'));
      await expect(service.createInspiredReflection(original.uuid,{type:'reflection',body:'Não pode ficar órfã'},[book.uuid!],book.uuid!)).rejects.toThrow('Synthetic link failure');failure.mockRestore();
      expect(await service.list()).toEqual([original]);expect(await service.listConnections()).toEqual([]);expect(await db.query('SELECT * FROM entry_books;')).toEqual([]);
      await expect(service.createInspiredReflection(crypto.randomUUID(),{type:'reflection',body:'Ausente'})).rejects.toThrow('ENTRY_NOT_FOUND');expect(await service.list()).toEqual([original]);
    }finally{await db.close();}
  });
});

describe('Connections interface and controlled navigation',()=>{
  it('shows both inspiration directions, follows ideas in the same dialog and returns to the previous idea',async()=>{
    const f=await fixture();await f.service.connect(f.reflection.uuid,f.quote.uuid,'inspired_by');
    const renderer=mount(<JourneyScreen palette={palette} books={[f.a,f.b]} catalogId="original" service={f.service} onOpenBook={vi.fn()}/>);await flush();await openEntry(renderer,j.quote);
    const section=renderer.root.findByType(EntryConnections);expect(text(section)).toContain(j.inspiredOthers);expect(text(section)).toContain(f.reflection.body);
    await click(section,`${j.openIdea} · ${j.reflection}`);expect(renderer.root.findByType(PersonalEntryDetail).props.entry.uuid).toBe(f.reflection.uuid);expect(text(renderer.root.findByType(EntryConnections))).toContain(j.inspiredBy);expect(renderer.root.findAllByType('dialog')).toHaveLength(1);
    await click(renderer.root,`${j.openIdea} · ${j.quote}`);expect(renderer.root.findByType(PersonalEntryDetail).props.entry.uuid).toBe(f.quote.uuid);await click(renderer.root,t.common.back);expect(renderer.root.findByType(PersonalEntryDetail).props.entry.uuid).toBe(f.reflection.uuid);
    await click(renderer.root,t.common.back);expect(renderer.root.findByType(PersonalEntryDetail).props.entry.uuid).toBe(f.quote.uuid);
  });
  it('keeps selection after duplicate/cycle errors, creates related links and removes only the confirmed relationship',async()=>{
    const f=await fixture();await f.service.connect(f.reflection.uuid,f.quote.uuid,'inspired_by');
    const renderer=mount(<JourneyScreen palette={palette} books={[f.a,f.b]} catalogId="original" service={f.service} onOpenBook={vi.fn()}/>);await flush();await openEntry(renderer,j.reflection);await click(renderer.root,j.connectIdea);await flush();
    let picker=renderer.root.findByType(ConnectIdeaDialog);const target=picker.findAllByType('button').find(node=>text(node).includes('Citação de origem'))!;await act(async()=>{target.props.onClick();});await click(picker,j.confirmConnection);
    expect(text(renderer.root.findByType(ConnectIdeaDialog))).toContain(j.duplicateConnection);expect(renderer.root.findByType(ConnectIdeaDialog).findAllByProps({'aria-pressed':true})).toHaveLength(1);
    await change(picker.findAllByType('select').at(-1)!,'related');await click(picker,j.confirmConnection);expect(await f.service.listConnections()).toHaveLength(2);
    const related=renderer.root.findByType(EntryConnections).findAllByType('div').find(node=>node.props.className==='mt-3'&&text(node).startsWith(j.relatedTo))!;
    await click(related,j.removeConnection);expect(await f.service.listConnections()).toHaveLength(2);await click(renderer.root.findAllByType('dialog').at(-1)!,j.removeConnection);expect(await f.service.listConnections()).toHaveLength(1);expect(await f.service.get(f.quote.uuid)).toEqual(f.quote);expect(await f.service.get(f.reflection.uuid)).toEqual(f.reflection);expect(await f.service.listBooks(f.quote.uuid)).toHaveLength(2);
    await click(renderer.root,`${j.openIdea} · ${j.quote}`);await click(renderer.root,j.connectIdea);await flush();picker=renderer.root.findByType(ConnectIdeaDialog);await act(async()=>{picker.findAllByType('button').find(node=>text(node).includes('Pergunta original'))!.props.onClick();});await click(picker,j.confirmConnection);expect(text(renderer.root.findByType(ConnectIdeaDialog))).toContain(j.inspirationCycle);
  });
  it('derives a reflection with one visible suggested book, navigates to it, then closes the original question without changing its text',async()=>{
    const f=await fixture();const renderer=mount(<JourneyScreen palette={palette} books={[f.a,f.b]} catalogId="original" service={f.service} onOpenBook={vi.fn()}/>);await flush();await openEntry(renderer,j.reflection);await click(renderer.root,j.createReflectionFrom);
    const form=renderer.root.findByType(PersonalEntryForm);expect(form.findAllByType('select')[0].props.value).toBe('reflection');expect(form.findAllByType('select')[0].props.disabled).toBe(true);expect(text(form)).toContain(f.b.titulo);expect(text(form)).not.toContain(f.a.titulo);await change(form.findByType('textarea'),'Resposta seis meses depois\n🌳');await submit(renderer.root);await settle();
    const current=renderer.root.findByType(PersonalEntryDetail).props.entry;expect(current.uuid).not.toBe(f.reflection.uuid);expect((await f.service.listConnections(current.uuid))[0]).toMatchObject({sourceUuid:current.uuid,targetUuid:f.reflection.uuid,relation:'inspired_by'});expect((await f.service.get(f.reflection.uuid))?.openQuestion).toBe(true);
    await click(renderer.root,t.common.back);await click(renderer.root,j.closeQuestion);await settle();expect(await f.service.get(f.reflection.uuid)).toMatchObject({body:f.reflection.body,createdAt:f.reflection.createdAt,openQuestion:false});
  });
  it('explores only connected records and applies book/tag/date filters without adding a fifth area',async()=>{
    const f=await fixture();await f.service.connect(f.reflection.uuid,f.quote.uuid,'related');await f.service.create({type:'free',body:'Sem conexão'});
    const renderer=mount(<JourneyScreen palette={palette} books={[f.a,f.b]} catalogId="original" service={f.service} onOpenBook={vi.fn()}/>);await flush();expect(renderer.root.findAllByProps({role:'tab'})).toHaveLength(4);await click(renderer.root,j.exploreConnections);await flush();expect(text(renderer.root)).not.toContain('Sem conexão');
    await change(renderer.root.findByProps({'aria-label':j.bookFilter}),f.a.uuid!);await flush();expect(text(renderer.root)).toContain(f.quote.body);expect(text(renderer.root)).not.toContain(f.reflection.body);
    const tagLabel=renderer.root.findAllByType('label').find(node=>text(node)===j.tagFilter)!;await change(tagLabel.findByType('input'),'origem');await flush();expect(text(renderer.root)).toContain(f.quote.body);
    const dates=renderer.root.findAllByType('input').filter(node=>node.props.type==='date');await change(dates[0],'2030-01-02');await change(dates[1],'2029-01-01');await flush();expect(text(renderer.root)).toContain(j.invalidPeriod);
  });
  it('restores the related record and Journey filters after visiting a book in the same catalog',async()=>{
    const f=await fixture();await f.service.connect(f.reflection.uuid,f.quote.uuid,'inspired_by');
    function Flow(){const [book,setBook]=useState(false);return <ContextualEntryProvider palette={palette} books={[f.a,f.b]}>{book?<button onClick={()=>setBook(false)}>Return from book</button>:<JourneyScreen palette={palette} books={[f.a,f.b]} catalogId="original" service={f.service} onOpenBook={()=>setBook(true)}/>}</ContextualEntryProvider>;}
    const renderer=mount(<Flow/>);await flush();await change(renderer.root.findByProps({'aria-label':j.search}),'Citação');await flush();await openEntry(renderer,j.quote);await click(renderer.root,`${j.openIdea} · ${j.reflection}`);await click(renderer.root,`${f.b.titulo} · ${j.primary}`);expect(renderer.root.findAllByType(PersonalEntryDetail)).toHaveLength(0);
    await click(renderer.root,'Return from book');await flush();expect(renderer.root.findByType(PersonalEntryDetail).props.entry.uuid).toBe(f.reflection.uuid);expect(renderer.root.findByProps({'aria-label':j.search}).props.value).toBe('Citação');await click(renderer.root,t.common.back);expect(renderer.root.findByType(PersonalEntryDetail).props.entry.uuid).toBe(f.quote.uuid);
  });
  it('rejects a late connection attempt after library identity changes',async()=>{
    const f=await fixture(),connect=vi.spyOn(f.service,'connect');
    const renderer=mount(<ConnectIdeaDialog palette={palette} books={[f.a,f.b]} catalogId="original" service={f.service} entry={f.quote} onClose={vi.fn()}/>);await flush();await act(async()=>{renderer.root.findAllByType('button').find(node=>text(node).includes('Pergunta original'))!.props.onClick();});scope.catalog='other-catalog';await click(renderer.root,j.confirmConnection);expect(connect).not.toHaveBeenCalled();expect(await f.service.listConnections()).toEqual([]);
  });
});
