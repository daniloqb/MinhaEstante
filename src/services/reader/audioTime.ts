export function formatAudioTime(seconds:number|null|undefined) {
  if(seconds==null||!Number.isFinite(seconds)||seconds<0)return '—';
  const value=Math.floor(seconds),s=String(value%60).padStart(2,'0'),m=String(Math.floor(value/60)%60).padStart(2,'0'),h=Math.floor(value/3600);
  return h?`${h}:${m}:${s}`:`${Math.floor(value/60)}:${s}`;
}
