/** Durations use the same monotonic clock. Picker time is reported separately from processing. */
export function hybridExportMetrics(native:Record<string,number|boolean|null>,preparationMs:number,totalMs:number,selectionMs:number){
 return {...native,preparationMs:Math.round(preparationMs+(typeof native.preparationMs==='number'?native.preparationMs:0)),
  totalMs:Math.round(totalMs),selectionMs:Math.round(selectionMs),processingMs:Math.round(Math.max(0,totalMs-selectionMs))};
}
