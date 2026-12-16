import {useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import type {WoodPalette} from '../theme/woodTheme';
import {WoodShelf} from './WoodShelf';

/** Decorate the actual CSS grid rows without regrouping or remounting their books. */
export function ResponsiveShelfGrid({palette,children}:{palette:WoodPalette;children:ReactNode}) {
 const grid=useRef<HTMLDivElement>(null);
 const [bottoms,setBottoms]=useState<number[]>([]);
 useLayoutEffect(()=>{
  const element=grid.current;if(!element)return;
  const measure=()=>{
   const top=element.getBoundingClientRect().top;
   const rows=[...new Set(Array.from(element.children,child=>Math.round(child.getBoundingClientRect().bottom-top)))];
   setBottoms(previous=>previous.length===rows.length&&previous.every((value,index)=>value===rows[index])?previous:rows);
  };
  measure();
  const observer=typeof ResizeObserver==='undefined'?undefined:new ResizeObserver(measure);
  observer?.observe(element);window.addEventListener('resize',measure);
  return()=>{observer?.disconnect();window.removeEventListener('resize',measure);};
 },[children]);
 return <div className="relative w-full min-w-0" data-shelf-grid>
  <div ref={grid} className="grid gap-x-6 gap-y-16 px-6 pt-7 pb-8 w-full min-w-0"
   style={{gridTemplateColumns:'repeat(auto-fill, minmax(108px, 1fr))'}}>{children}</div>
  <div aria-hidden="true" className="pointer-events-none absolute inset-0">
   {bottoms.map(bottom=><div key={bottom} data-shelf-row className="absolute inset-x-0" style={{top:bottom}}><WoodShelf palette={palette} compact/></div>)}
  </div>
 </div>;
}
