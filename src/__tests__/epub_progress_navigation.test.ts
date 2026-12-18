import {afterEach,describe,expect,it,vi} from 'vitest';
import {epubProgress,percentageTarget} from '../reader/epub/progress';
import {createReaderOverlay} from '../reader/epub/overlay';
import {navigationMessages} from '../services/reader/navigationMessages';
import {AVAILABLE_LOCALES} from '../i18n/types';
const index={length:()=>841,locationFromCfi:()=>126,percentageFromCfi:()=>.15,cfiFromPercentage:vi.fn(()=> 'epubcfi(/6/4!/4/2/1:12)')};
afterEach(()=>vi.useRealTimers());
describe('EPUB text locations and direct navigation',()=>{
 it('converts the engine index/fraction without manufacturing visual pages',()=>{
  expect(epubProgress(index,'epubcfi(/6/4)')).toEqual({location:127,totalLocations:841,percentage:15});
  expect(epubProgress({...index,length:()=>0},'cfi')).toBeNull();
  expect(epubProgress({...index,percentageFromCfi:()=>NaN},'cfi')).toBeNull();
  expect(epubProgress({...index,locationFromCfi:()=>-1},'cfi')).toBeNull();
 });
 it.each(['',' ','-1','101','abc','Infinity'])('rejects invalid percentage %j',value=>expect(percentageTarget(index,value)).toBeNull());
 it.each([0,50,100,12.5])('converts %s percent to an engine CFI',value=>{
  expect(percentageTarget(index,String(value))).toBe('epubcfi(/6/4!/4/2/1:12)');expect(index.cfiFromPercentage).toHaveBeenLastCalledWith(value/100);
 });
 it('blocks only direct navigation while the index is unavailable',()=>expect(percentageTarget({...index,length:()=>0},'50')).toBeNull());
 it('keeps overlays visible across press/release while a dialog is open and resumes the 3.5 second deadline on close',()=>{
  vi.useFakeTimers();const render=vi.fn(),overlay=createReaderOverlay(render);overlay.show();overlay.pin(true);
  overlay.hold();overlay.release();overlay.toggle();vi.advanceTimersByTime(20000);expect(render).toHaveBeenLastCalledWith(true);
  overlay.hold();overlay.pin(false);vi.advanceTimersByTime(3499);expect(render).toHaveBeenLastCalledWith(true);vi.advanceTimersByTime(1);expect(render).toHaveBeenLastCalledWith(false);
 });
 it.each(AVAILABLE_LOCALES)('supplies localized progress/navigation labels in $id',({id})=>{
  for(const value of Object.values(navigationMessages(id)))expect(value.length).toBeGreaterThan(0);
 });
});
