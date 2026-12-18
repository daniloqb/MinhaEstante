import type {Book} from '../../types/book';
import {syntheticProofInput} from '../../services/storage/backupV2/experimental/syntheticDataset';
export const REFERENCE_UUIDS = [1,2,3].map(n => `44000000-0000-4000-8000-${String(n).padStart(12, '0')}`);
const covers = ["iVBORw0KGgoAAAANSUhEUgAAAEAAAABgCAYAAACtxXToAAAA2ElEQVR4nO3QwQkCQRBFwQ3HrAzMDIzKJDyvEQgyA76GrcM7DvO7jtv9cV65ox5QB6AeUAegHlAHoB5QB6AeUAegHlAHoB5QB6AeUAegHlD3E8D79fzaztt/vAcAAAAAALsAkw/cfQ8AAAAAAAAAAAAAAIC1T6YfCAAAAAAAAAAAAAAAgHWAyQfuvgcAAAAAAAAAAAAAAMDaJ9MPBAAAAAAAAAAAAAAAwDrA5AN33wMAAAAAAAAXDkA9oA5APaAOQD2gDkA9oA5APaAOQD2gDkA9oA5APaDuA9Uivlmq4GLWAAAAAElFTkSuQmCC", "iVBORw0KGgoAAAANSUhEUgAAAEAAAABgCAYAAACtxXToAAAA0UlEQVR4nO3QsRWDMBAFQWoidp0U4apowrHdAYEUrDATbHrv32zHa/8+ua0eUAegHlAHoB5QB6AeUAegHlAHoB5QB6AeUAegHlAHoB5QNw3wOd+XrX4fwOoDAQAA0APc+UEAAAAAAAAAAAAAAACMA6z84Ox9AAAAAAAAAAAAAAAA/OeDAAAAAAAAAAAAAAAAGAe484MAAAAAAAAAAAAAAAAYB1j5wdn7AAAAAAAAwIMDUA+oA1APqANQD6gDUA+oA1APqANQD6gDUA+oA1APqPsB7rPMhNoISMIAAAAASUVORK5CYII=", "iVBORw0KGgoAAAANSUhEUgAAAEAAAABgCAYAAACtxXToAAAA50lEQVR4nO3YsRHCMBQFQTVEL5RDTa6KJoihAwJrNGeNN3jxP22o8Xg9v3feqAPqAagD6gGoA+oBqAPqAagD6gGoA+oBqAPqAagD6gGoA+otB/i8j78DAAAAAAA7A9QPnL0PoA6o7wOoA+r7AOqA+j6AOqC+D6AOqO8DmD1y9QcCAAAAAAAAAAAAAADgPMDODwQAAAAAAAAAAAAAAEADUD8QAAAAAAAAAAAAAAAAawDqB87eB1AH1PcB1AH1fQB1QH0//xOsB6AOqAegDqgHoA6oB6AOqAegDqgHoA6oB6AOqAegDqj3A55kPUaXonrlAAAAAElFTkSuQmCC"] as const;
export function referenceCover(index: number) {
  const bytes = Uint8Array.from(atob(covers[index]), c => c.charCodeAt(0)); return new Blob([bytes], {type: 'image/png'});
}
export const referenceCoverBase64 = (index: number) => covers[index];
export function referenceBooks(variant: 'a' | 'b' = 'a'): Book[] {
  return REFERENCE_UUIDS.map((original, index) => {
    const uuid = variant === 'b' ? original.replace('44000000', '44100000') : original;
    return {id: (index + 1) * 101, uuid, origem: 'manual',
    titulo: `Homologação 44A${variant === 'b' ? '.1 B' : ''} — livro ${index + 1} 日本語`, subtitulo: 'Dados inteiramente sintéticos', autores: [`Autor sintético ${index + 1}`],
    editora: 'Editora de testes', anoPublicacao: 2026, paginas: 120 + index, isbn10: null, isbn13: `978000000000${index}`,
    generos: ['Teste'], descricao: 'Fixture exclusiva de homologação', capaUrl: null, capaLocalPath: `covers/synthetic-44a-${uuid}.png`,
    formato: (['fisico', 'ebook', 'audiolivro'] as const)[index], formatos: ([['fisico'], ['ebook','audiolivro'], ['audiolivro']] as Book['formatos'][])[index],
    tenho_fisico: index !== 1, status_leitura: (['lendo', 'lido', 'quero_ler'] as const)[index], nota: index === 2 ? null : index + 5,
    observacoes: 'synthetic-validation-44a', dataCadastro: 1767225600000, dataAtualizacao: 1767312000000,
    emprestimo: index === 2 ? {nomePessoa: 'Pessoa Sintética', emailPessoa: 'synthetic@example.invalid', dataEmprestimo: '2026-10-01', dataDevolucao: '2026-12-01', devolvido: false} : null};});
}
export async function referenceMedia() {
  const input = await syntheticProofInput(128 * 1024), files = new Map<string, File>();
  for (const source of input.sources.filter(x => x.archivePath.startsWith('media/'))) {
    const format = source.archivePath.split('.').pop()!;
    files.set(format, new File([await new Response(await source.open()).blob()], `synthetic-44a.${format}`));
  }
  return files;
}
