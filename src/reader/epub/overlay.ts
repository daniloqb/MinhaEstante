/** A small UI timer shared by all chrome in the trusted EPUB shell. */
export function createReaderOverlay(render:(visible:boolean)=>void) {
 let visible=true,disposed=false,held=false,pinned=false,timer:ReturnType<typeof setTimeout>|undefined;
 const clear=()=>{clearTimeout(timer);};
 const hold=()=>{held=true;clear();};
 const interact=()=>{clear();if(!disposed&&visible&&!held&&!pinned)timer=setTimeout(()=>{visible=false;render(false);},3500);};
 const show=()=>{if(disposed)return;visible=true;render(true);interact();};
 return {
  show,hold,interact,
  pin(value:boolean){pinned=value;if(value)show();else {held=false;interact();}},
  release(){held=false;interact();},
  toggle(){if(disposed||pinned)return;clear();if(visible){visible=false;render(false);}else show();},
  dispose(){disposed=true;clear();},
 };
}

/** Bind inside each EPUB iframe; movement/selection/link activation is not a tap. */
export function bindReadingTap(doc:Document,toggle:()=>void) {
 let start:{x:number;y:number;time:number;id:number}|undefined;
 const cancel=()=>{start=undefined;};
 doc.addEventListener('pointerdown',event=>{
  if((event.target as Element)?.closest?.('.reader-chrome')){cancel();return;}
  if(!event.isPrimary){cancel();return;}
  start={x:event.clientX,y:event.clientY,time:event.timeStamp,id:event.pointerId};
 });
 doc.addEventListener('pointermove',event=>{if(start&&(Math.abs(event.clientX-start.x)>10||Math.abs(event.clientY-start.y)>10))cancel();});
 doc.addEventListener('pointercancel',cancel);
 doc.addEventListener('pointerup',event=>{
  const initial=start;cancel();
  if(!initial||event.pointerId!==initial.id||event.timeStamp-initial.time>500)return;
  if((event.target as Element)?.closest?.('a[href]')||doc.getSelection()?.isCollapsed===false)return;
  toggle();
 });
}
