import {describe, expect, it} from 'vitest';
import {syntheticRestoreFixture} from './helpers/syntheticRestoreBackup';
import {semanticInventory, compareInventories, selectedCatalog, type FileObservation} from '../dev/backupCycle/semantic';

async function sample() {
  const fixture = await syntheticRestoreFixture();
  const catalog = fixture.target();
  const observations: FileObservation[] = [
    ...fixture.manifest.covers.map(c => ({bookUuid: catalog.books.find(b => b.capaLocalPath === c.archivePath)!.uuid!,
      kind: 'cover' as const, format: c.archivePath.split('.').pop()!, sizeBytes: c.sizeBytes, sha256: c.sha256, readback: 'verified' as const, decoded: true})),
    ...fixture.manifest.media.filter(m => m.state === 'included').map(m => ({bookUuid: m.bookUuid, kind: 'media' as const,
      type: m.type, format: m.format, sizeBytes: m.sizeBytes!, sha256: m.sha256!, readback: 'verified' as const})),
  ];
  return {catalog, observations, expected: semanticInventory(catalog, observations)};
}
describe('4.4A — equivalência semântica (projeção unitária, não prova física)', () => {
  it('resolve IDs locais e referências físicas diferentes sem perder relações', async () => {
    const {catalog, observations, expected} = await sample(), before = structuredClone(catalog);
    const ids = new Map(catalog.books.map(b => [b.id, b.id + 500]));
    const attachments = new Map(catalog.attachments.map(a => [a.id, `remapped-${a.id}`]));
    const sessions = new Map(catalog.sessions.map(s => [s.id, `remapped-${s.id}`]));
    const remapped = {
      books: catalog.books.map(b => ({...b, id: ids.get(b.id)!, capaLocalPath: b.capaLocalPath ? 'covers/new.png' : null})),
      attachments: catalog.attachments.map(a => ({...a, id: attachments.get(a.id)!, bookId: ids.get(a.bookId)!, storageProvider: 'saf', storageReference: 'opaque-new'})),
      positions: catalog.positions.map(p => ({...p, id: `new-${p.id}`, attachmentId: attachments.get(p.attachmentId)!})),
      sessions: catalog.sessions.map(s => ({...s, id: sessions.get(s.id)!, bookId: ids.get(s.bookId)!})),
      progress: catalog.progress.map(p => ({...p, id: `new-${p.id}`, sessionId: sessions.get(p.sessionId)!})),
    };
    expect(compareInventories(expected, semanticInventory(remapped, observations)).status).toBe('equivalent');
    expect(catalog).toEqual(before);
  });
  it.each(['tenho_fisico', 'status_leitura', 'formatos', 'nota', 'emprestimo', 'dataAtualizacao'] as const)('detecta mudança em %s', async field => {
    const {catalog, observations, expected} = await sample();
    const changed: Record<string, unknown> = {tenho_fisico: !catalog.books[0].tenho_fisico, status_leitura: 'abandonado', formatos: ['fisico', 'audiolivro'],
      nota: (catalog.books[0].nota ?? 0) + 1, emprestimo: {nomePessoa: 'Outra pessoa sintética', devolvido: false}, dataAtualizacao: 123};
    Object.assign(catalog.books[0], {[field]: changed[field]});
    expect(compareInventories(expected, semanticInventory(catalog, observations)).status).toBe('divergent');
  });
  it('detecta troca de associação da posição e alteração de progresso', async () => {
    const {catalog, observations, expected} = await sample();
    catalog.positions[0].attachmentId = catalog.attachments.find(a => a.id !== catalog.positions[0].attachmentId)!.id;
    expect(compareInventories(expected, semanticInventory(catalog, observations)).differences).toContain('positions');
    catalog.progress[0].currentValue += 1;
    expect(compareInventories(expected, semanticInventory(catalog, observations)).differences).toContain('sessions');
  });
  it('rejeita metadados de mídia que não correspondem aos bytes lidos', async () => {
    const {catalog, observations, expected} = await sample();
    observations.find(o => o.kind === 'media')!.sha256 = 'f'.repeat(64);
    expect(compareInventories(expected, semanticInventory(catalog, observations)).status).toBe('failed');
  });
  it('detecta capa alterada mesmo com os livros idênticos', async () => {
    const {catalog, observations, expected} = await sample();
    observations.find(o => o.kind === 'cover')!.sha256 = 'a'.repeat(64);
    expect(compareInventories(expected, semanticInventory(catalog, observations)).status).toBe('divergent');
  });
  it('não aprova readback indisponível nem capa sem decodificação', async () => {
    const {catalog, observations, expected} = await sample();
    observations[0].readback = 'unavailable';
    expect(compareInventories(expected, semanticInventory(catalog, observations)).status).toBe('unavailable');
    observations[0].readback = 'verified'; observations[0].decoded = false;
    expect(compareInventories(expected, semanticInventory(catalog, observations)).status).toBe('partial');
  });
  it('rejeita slots duplicados e referências órfãs', async () => {
    const {catalog, observations, expected} = await sample();
    catalog.attachments.push({...catalog.attachments[0], id: 'duplicate-slot'});
    catalog.positions[0].attachmentId = 'missing';
    const actual = semanticInventory(catalog, observations);
    expect(actual.errors).toEqual(expect.arrayContaining(['ATTACHMENT_SLOT', 'POSITION_PARENT']));
    expect(compareInventories(expected, actual).status).toBe('failed');
  });
  it.each([[true, false, 2], [false, true, 1], [true, true, 3]] as const)('projeta seleção ebook=%s áudio=%s preservando histórico', async (includeEbooks, includeAudiobooks, count) => {
    const {catalog} = await sample(), selected = selectedCatalog(catalog, {includeEbooks, includeAudiobooks});
    expect(selected.attachments).toHaveLength(count);
    expect(selected.positions.every(p => selected.attachments.some(a => a.id === p.attachmentId))).toBe(true);
    expect(selected.sessions).toEqual(catalog.sessions); expect(selected.progress).toEqual(catalog.progress);
  });
});
