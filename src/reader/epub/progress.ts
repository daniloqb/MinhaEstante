/** epub.js uses zero-based locations and a fraction in [0, 1]. These are text locations, never pages. */
export interface LocationIndex {
 length():number;
 locationFromCfi(cfi:string):unknown;
 percentageFromCfi(cfi:string):number;
 cfiFromPercentage(percentage:number):string;
}
export function epubProgress(index:LocationIndex,cfi:string) {
 try {
 const total=index.length(),offset=Number(index.locationFromCfi(cfi)),fraction=index.percentageFromCfi(cfi);
 if(total<2||!Number.isInteger(offset)||offset<0||offset>=total||!Number.isFinite(fraction)||fraction<0||fraction>1)return null;
 return {location:offset+1,totalLocations:total,percentage:fraction*100};
 }catch{return null;}
}
export function percentageTarget(index:LocationIndex,input:string):string|null {
 if(!input.trim())return null;
 const value=Number(input);
 if(!Number.isFinite(value)||value<0||value>100||index.length()<2)return null;
 const target=index.cfiFromPercentage(value/100);
 return typeof target==='string'&&target.startsWith('epubcfi(')?target:null;
}
