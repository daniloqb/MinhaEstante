import {afterEach,describe,it,expect,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {isValidElement,type ReactNode} from 'react';
import {createReaderOverlay,bindReadingTap} from '../reader/epub/overlay';
import {AudioPlayerView} from '../components/AudioPlayerView';
import {BookDetailScreen} from '../screens/BookDetailScreen';
import {I18nProvider} from '../i18n/I18nContext';
import {BookActionButton} from '../components/BookActionButton';
import {DarkWalnutPalette as palette} from '../theme/woodTheme';
import type {Book} from '../types/book';

vi.mock('../components/ReadingFeatureGate',()=>({ReadingFeatureGate:({mode}:{mode:string})=><section data-reading-mode={mode}/> }));
afterEach(()=>vi.useRealTimers());
describe('reader chrome',()=>{
 it('starts visible, toggles both ways and hides after 3.5 seconds of inactivity',()=>{
  vi.useFakeTimers();const render=vi.fn(),overlay=createReaderOverlay(render);overlay.show();expect(render).toHaveBeenLastCalledWith(true);
  overlay.toggle();expect(render).toHaveBeenLastCalledWith(false);overlay.toggle();expect(render).toHaveBeenLastCalledWith(true);
  vi.advanceTimersByTime(3499);expect(render).toHaveBeenLastCalledWith(true);vi.advanceTimersByTime(1);expect(render).toHaveBeenLastCalledWith(false);
 });
 it('restarts the deadline, waits for a held control, and cancels after disposal',()=>{
  vi.useFakeTimers();const render=vi.fn(),overlay=createReaderOverlay(render);overlay.show();vi.advanceTimersByTime(3000);overlay.interact();vi.advanceTimersByTime(3000);expect(render).toHaveBeenCalledTimes(1);
  overlay.hold();overlay.interact();vi.advanceTimersByTime(10000);expect(render).toHaveBeenCalledTimes(1);overlay.release();vi.advanceTimersByTime(3500);expect(render).toHaveBeenLastCalledWith(false);
  overlay.show();overlay.dispose();vi.advanceTimersByTime(5000);overlay.toggle();expect(render).toHaveBeenLastCalledWith(true);
 });
 it('distinguishes a tap from scroll, pinch, long press and text selection inside a chapter',()=>{
  const doc=Object.assign(new EventTarget(),{getSelection:()=>({isCollapsed:true})}),toggle=vi.fn();bindReadingTap(doc as unknown as Document,toggle);
  const pointer=(type:string,values:Record<string,unknown>={})=>{const event=new Event(type);Object.defineProperties(event,Object.fromEntries(Object.entries({pointerId:1,isPrimary:true,clientX:10,clientY:10,timeStamp:0,...values}).map(([key,value])=>[key,{value}])));doc.dispatchEvent(event);};
  pointer('pointerdown');pointer('pointerup',{timeStamp:100});expect(toggle).toHaveBeenCalledTimes(1);
  pointer('pointerdown');pointer('pointermove',{clientY:30});pointer('pointerup',{timeStamp:100});
  pointer('pointerdown');pointer('pointerdown',{pointerId:2,isPrimary:false});pointer('pointerup',{timeStamp:100});
  pointer('pointerdown');pointer('pointerup',{timeStamp:600});
  doc.getSelection=()=>({isCollapsed:false});pointer('pointerdown');pointer('pointerup',{timeStamp:100});expect(toggle).toHaveBeenCalledTimes(1);
 });
});

const book={id:1,titulo:'Obra sintética',autores:['Autora sintética'],formatos:['audiolivro'],dataCadastro:1,dataAtualizacao:1} as Book;
// Inspect event props of the presentational view; no native player is simulated here.
function nodes(value:ReactNode):any[]{if(Array.isArray(value))return value.flatMap(nodes);if(!isValidElement(value))return [];const node=value as any;return [node,...nodes(node.props.children)];}
describe('work actions and audio composition',()=>{
 it('places the actions after the main information card and before the summary, keeping detail/history below',()=>{
  const html=renderToStaticMarkup(<I18nProvider><BookDetailScreen book={book} palette={palette} onBack={()=>{}} onEdit={()=>{}} onDelete={()=>{}} onTogglePosse={()=>{}} onSetStatusLeitura={()=>{}}/></I18nProvider>);
  const info=html.indexOf('Possuo este exemplar'),actions=html.indexOf('data-reading-mode="actions"'),summary=html.indexOf('Resumo da Obra'),detail=html.indexOf('data-reading-mode="detail"');
  expect(info).toBeGreaterThan(0);expect(actions).toBeGreaterThan(info);expect(summary).toBeGreaterThan(actions);expect(detail).toBeGreaterThan(summary);
 });
 it('uses the same full-width, fixed-height action button for any label',()=>{
  for(const label of ['Acompanhar leitura','Ler PDF','Ler EPUB','Ouvir audiolivro']){
   const html=renderToStaticMarkup(<BookActionButton palette={palette}>{label}</BookActionButton>);expect(html).toContain('h-12 w-full');expect(html).toContain('rounded-lg');expect(html).toContain(label);
  }
 });
 it('renders cover, title, author, chapter, progress and all existing player controls',()=>{
  const html=renderToStaticMarkup(<AudioPlayerView book={book} palette={palette} locale="pt-BR" state={{active:true,ready:true,position:60,duration:300,chapters:[{start:0,title:'Capítulo sintético'}]}} busy={false} progress={60} error="" onDrag={()=>{}} onSeek={()=>{}} command={()=>{}} onClose={()=>{}} onStop={()=>{}}/>);
  for(const text of ['Obra sintética','Autora sintética','Capítulo sintético','1:00','5:00','Reproduzir','Voltar 15 segundos','Avançar 15 segundos','Velocidade','Temporizador','Voltar ao aplicativo','Encerrar reprodução'])expect(html).toContain(text);
  expect(html).toContain('h-20 w-20');expect(html).toContain('type="range"');
 });
 it('keeps transport, seek, speed, timer, chapters and close/stop callbacks connected',()=>{
  const command=vi.fn(),onSeek=vi.fn(),onDrag=vi.fn(),onClose=vi.fn(),onStop=vi.fn();
  const tree=nodes(AudioPlayerView({book,palette,locale:'pt-BR',state:{active:true,ready:true,playing:true,duration:300,chapters:[{start:0,title:'Capítulo'}]},progress:60,busy:false,error:'',command,onSeek,onDrag,onClose,onStop}));
  tree.find(n=>n.props['aria-label']==='Pausar').props.onClick();tree.find(n=>n.props['aria-label']==='Voltar 15 segundos').props.onClick();tree.find(n=>n.props['aria-label']==='Avançar 15 segundos').props.onClick();
  const range=tree.find(n=>n.type==='input');range.props.onChange({target:{value:'75'}});range.props.onPointerUp({currentTarget:{value:'75'}});range.props.onKeyUp({key:'ArrowRight',currentTarget:{value:'76'}});
  const selects=tree.filter(n=>n.type==='select');selects[0].props.onChange({target:{value:'1.5'}});selects[1].props.onChange({target:{value:'30'}});
  tree.find(n=>n.type==='button'&&Array.isArray(n.props.children)&&n.props.children.includes(' · ')).props.onClick();
  tree.find(n=>n.props.children==='Voltar ao aplicativo').props.onClick();tree.find(n=>n.props.children==='Encerrar reprodução').props.onClick();
  expect(command.mock.calls).toEqual([['pause'],['back'],['forward'],['speed',1.5],['sleep',30],['seek',0]]);expect(onDrag).toHaveBeenCalledWith(75);expect(onSeek.mock.calls).toEqual([[75],[76]]);expect(onClose).toHaveBeenCalledOnce();expect(onStop).toHaveBeenCalledOnce();
 });
});
