import {describe,it,expect} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {DarkWalnutPalette as dark,LightOakPalette as light} from '../theme/woodTheme';
import {PaperCard} from '../components/PaperCard';
import {WoodShelf} from '../components/WoodShelf';

function luminance(hex:string){const rgb=hex.slice(1).match(/../g)!.map(value=>{const channel=parseInt(value,16)/255;return channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4;});return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];}
function contrast(a:string,b:string){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
describe('night and day surfaces',()=>{
 it('keeps dark cards brown and readable, including secondary, status and accent text',()=>{
  for(const surface of [dark.paperSurface,dark.paperSurfaceElevated]){
   expect(luminance(surface)).toBeLessThan(.05);expect(surface).not.toBe('#000000');
   for(const text of [dark.textOnPaper,dark.textSecondaryOnPaper,dark.woodBorder,dark.successTextOnPaper,dark.infoTextOnPaper,dark.warningTextOnPaper,dark.errorRustic])expect(contrast(surface,text),`${surface} / ${text}`).toBeGreaterThanOrEqual(4.5);
  }
  expect(contrast(dark.woodBorder,dark.textOnWoodBorder)).toBeGreaterThanOrEqual(4.5);
  expect(dark.paperSurface).not.toBe(dark.woodMedium);expect(dark.paperSurfaceElevated).not.toBe(dark.woodMedium);
  const html=renderToStaticMarkup(<PaperCard palette={dark}>Night</PaperCard>);expect(html).toContain(dark.paperSurface);expect(html).toContain(dark.paperBorder);expect(html).toContain(dark.textOnPaper);
 });
 it('preserves the oak surface and text colors',()=>{
  expect([light.paperSurface,light.paperSurfaceElevated,light.paperBorder,light.textOnPaper,light.textSecondaryOnPaper]).toEqual(['#FAF4EB','#FFFFFF','#D9C8B2','#22150C','#543825']);
  for(const surface of [light.paperSurface,light.paperSurfaceElevated])for(const text of [light.textOnPaper,light.textSecondaryOnPaper])expect(contrast(surface,text)).toBeGreaterThan(7);
 });
 it('reuses the shelf finish in a compact undecorated base, preserving existing grouped shelves',()=>{
  const compact=renderToStaticMarkup(<WoodShelf palette={dark} compact/>),regular=renderToStaticMarkup(<WoodShelf palette={dark} label="2026" sublabel="2 títulos"/>);
  expect(compact).toContain(dark.woodShelf);expect(compact).toContain('h-1.5');expect(compact).not.toContain('2026');expect(regular).toContain('h-2.5');expect(regular).toContain('2 títulos');
 });
});
