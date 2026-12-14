// A system picker temporarily backgrounds the app. It remains part of the user's current flow.
let pickers=0;
export async function withHybridPicker<T>(work:()=>Promise<T>):Promise<T> {
  pickers++;
  try{return await work();}finally{pickers--;}
}
export function cancelHybridWhenInactive(active:boolean,cancel:()=>void) {
  if(!active&&pickers===0)cancel();
}
