import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect} from 'vitest';
import {LibraryManagementConfirm} from '../components/LibraryManagementConfirm';
import {managementMessages} from '../services/library/managementMessages';
import {DarkWalnutPalette} from '../theme/woodTheme';
import type {LocaleId} from '../i18n/types';
describe('Library management confirmations',()=>{
 it.each(Object.keys(managementMessages) as LocaleId[])('explains the separate scopes in %s',locale=>{
  const t=managementMessages[locale];
  const html=renderToStaticMarkup(<LibraryManagementConfirm palette={DarkWalnutPalette} title={t.deleteTitle} notice={t.deleteNotice} name="Synthetic library · 1" cancel={t.cancel} confirm={t.remove} onCancel={()=>{}} onConfirm={()=>{}}/>);
  expect(html).toContain(t.deleteTitle);expect(html).toContain(t.deleteNotice);expect(html).toContain('Synthetic library · 1');expect(html).toContain(t.cancel);expect(html).toContain(t.remove);
  expect(html).not.toMatch(/UUID|content:\/\/|SQLite|OWNERSHIP/);expect(t.start).not.toBe(t.remove);expect(t.notice).toBeTruthy();
 });
});
