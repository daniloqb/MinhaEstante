import {describe,expect,it} from 'vitest';
import {hybridExportMetrics} from '../services/storage/backupHybrid/metrics';
import {hybridMessages} from '../services/storage/backupHybrid/messages';
import type {LocaleId} from '../i18n/types';

describe('Hybrid export duration reporting',()=>{
 it('includes both preparation stages and separates user selection from total elapsed time',()=>{
  const native={preparationMs:120,dataZipMs:200,transferMs:300,verificationMs:400,bytesTransferred:51038};
  expect(hybridExportMetrics(native,580,11600,10000)).toEqual({...native,preparationMs:700,totalMs:11600,selectionMs:10000,processingMs:1600});
  expect(native.preparationMs).toBe(120);
 });
 it('keeps recovered older reports readable without inventing unknown phase durations',()=>{
  expect(hybridExportMetrics({bytesTransferred:100},10.4,20.6,0)).toEqual({bytesTransferred:100,preparationMs:10,totalMs:21,selectionMs:0,processingMs:21});
 });
 it.each(['pt-BR','en-US','es-ES','fr-FR','de-DE','it-IT'] as LocaleId[])('labels every reported duration in %s',locale=>{
  const labels=hybridMessages(locale);
  for(const key of ['metricPreparation','metricZip','metricTransfer','metricVerification','metricTotal','metricSelection','metricProcessing'] as const)expect(labels[key]?.trim().length).toBeGreaterThan(0);
 });
});
