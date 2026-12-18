# Booknook / MinhaEstante 2.1.1 — Fundação dos registros pessoais

**Evolução 2.1.1A:** a nova exportação usa Jornada externa em formato v4,
sem as quotas de JSON/linhas descritas nesta entrega histórica. O leitor v3
embutido permanece compatível. [Backup escalável](MINHAESTANTE_2_1_1A_BACKUP_ESCALAVEL.md).

Implementada na branch `feature/posse-independente`, a partir do workspace limpo
com Fase 5.6 presente. Escopo exclusivo de dados/serviços, sem telas, alteração de
Home, Estatísticas, navegação ou estado de leitura. Validação local concluída;
homologação física Android pendente. O release 2.0-33 e os artefatos submetidos não
foram alterados. Sem merge, commit/push, APK/AAB, instalação ou biblioteca pessoal.

## A. Modelo de dados

`src/types/personalEntry.ts` define `PersonalEntry`, `EntryBookLink`, `EntryLink`,
`ReadingAnchor`, filtros e DTOs de criação/edição.

| Tabela | Dados e integridade |
| --- | --- |
| `personal_entries` | UUID; `note`, `quote`, `reflection`, `free`; texto; datas; favorito; etiquetas JSON; pergunta em aberto; elegibilidade Home; atribuição autor/obra e localização JSON opcionais |
| `entry_books` | UUID do vínculo; UUID do registro; UUID estável e ID local da obra; principal opcional; criação. FK composta `(book_id, book_uuid)` garante identidade correta dentro do catálogo |
| `entry_links` | UUID; origem/destino por UUID; relação `inspired_by` ou `related`; criação; FKs locais |

Localizações admitidas: `physical_page`/`pdf_page` positivas e inteiras,
`audio_seconds` finito e não negativo, `epub_cfi` ou `chapter_text`, com capítulo
opcional. O texto não é aparado nem normalizado ao salvar: Unicode, acentos,
quebras de linha e conteúdo longo são preservados. Busca normaliza apenas a
comparação. Não há anexos binários, importação de anotações, rede ou logs de textos.

Validações compartilhadas verificam UUID pessoal no formato RFC, tipo, conteúdo
não vazio, datas inteiras não negativas/ordenadas, booleanos, etiquetas e referências.
Pergunta só em reflexão; atribuição e Home só em citação. **Home começa desativada**
em todos os tipos; a UI futura deve oferecer escolha explícita. UUIDs históricos
das obras são conservados, mesmo quando anteriores ao formato RFC atual.

## B. Migração SQLite

`CURRENT_DB_VERSION = 3`; `V3_MIGRATION_SQL` fica em
`src/services/database/personalEntrySchema.ts`, reexportado por `databaseService.ts`.

DDL aditivo: três tabelas, índices de data/tipo/favoritos, consulta por obra/destino,
restrições UNIQUE e um único vínculo principal por registro. Índice composto
`books(id, uuid)` não reescreve identidades nem exige unicidade global de UUIDs
legados; o repositório recusa obra com UUID ambíguo ao criar um vínculo.

No banco original, o gerenciador existente aplica v3 depois de v1/v2. DDL,
`schema_migrations(3)` e `PRAGMA user_version=3` ficam na mesma transação. Todas as
chamadas internas usam `transaction=false`, sob o mutex atual. Falha faz rollback;
repetir a abertura não reaplica a migração.

Bibliotecas isoladas antigas são consultadas sem migração em previews. Somente
o catálogo selecionado recebe `migratePersonalEntries()` no bootstrap, antes de
ser entregue ao serviço global. V2 com histórico vazio era um caso legítimo dos
catálogos restaurados: a política nativa admite esse histórico antigo e sua
transição para v3. Novas bibliotecas já recebem o esquema e histórico v3 completos.

## C. Android e Web

Android reutiliza `NativeSQLiteDatabaseAdapter`, transações explícitas, mutex
compartilhado e o fence de troca de biblioteca. A geração de assets dos scripts
de homologação/DEV/restore inclui `journey-v3.sql`, derivado da mesma constante TS.
A validação nativa aceita v2 existente sem escrever e compara as tabelas/índices v3
quando presentes. Inventários, revisões e verificações de cancelamento incluem
os novos registros, evitando tratar um diário sem livros como destino vazio.

Web/PWA amplia o snapshot existente; `WebPersistentDatabaseAdapter` continua
usando **um único domínio IndexedDB e CAS**, sem base paralela/localStorage para
os textos. O intérprete de linhas foi ampliado com as novas tabelas, FKs, UNIQUE,
validação e cascatas. Snapshot antigo sem `journey` abre com listas vazias e
registra a extensão na próxima gravação. Snapshot pessoal corrompido é recusado
antes de substituir linhas existentes. Falha de CAS não publica gravação parcial.
O adaptador volátil continua apenas como motor interno/testes, com rollback.

## D. CRUD e consultas

`PersonalEntryService` coordena operações curtas com o contexto transacional
existente. Repositórios: `PersonalEntryRepository`, `EntryBookRepository` e
`EntryLinkRepository`.

Operações: criar (incluindo vários livros atomicamente), obter por UUID, listar,
editar conteúdo/metadados e excluir explicitamente. Filtros por tipo, livro,
etiqueta, autoria atribuída, período de criação, favorito, pergunta em aberto,
elegibilidade e busca textual. Ordem cronológica determinística por criação/UUID.
`eligibleQuotes()` consulta somente citações autorizadas; não implementa seleção
do dia. `countByBook()` prepara o card futuro da obra.

## E. Vínculos com livros

Zero a vários livros, sem duplicar o pensamento. A API recebe UUID da obra e
resolve o ID local **na mesma biblioteca**. `linkBook`, `unlinkBook`, `listBooks`
e `makePrimary` mantêm unicidade e principal opcional.

Excluir livro remove apenas seus vínculos. Excluir vínculo conserva texto e
conexões. Alterar a identidade de uma obra ainda vinculada é recusado pela FK
composta, inclusive no adaptador Web; não gera referência quebrada. Nenhum desses
fluxos inicia sessão, altera posse/modalidades ou status de leitura.

## F. Conexões entre registros

`connect`, `disconnect` e `listConnections` mantêm relações direcionais.
`source inspired_by target` significa que source foi inspirado por target.
Não há relação inversa automática. Autoassociação, duplicatas idênticas e ciclos
de inspiração são recusados. Relações `related` podem formar ciclos legítimos.
A validação de ciclos é iterativa para não depender da profundidade da pilha JS.
Excluir um registro remove seus vínculos, sem apagar os outros pensamentos.

## G. Isolamento de bibliotecas

O proprietário é a **base física do catálogo**, conforme a arquitetura vigente;
não foi inventado um `library_id` global mutável. Repositórios e transações ficam
presos ao adaptador recebido. No Android, a troca conserva o bloqueio de operações
e recarrega o processo. Não se retargeteia uma instância viva.

A Web conserva o catálogo IndexedDB atual; testes de isolamento injetam duas
instâncias do armazenamento existente com namespaces próprios. Não foi criado
um novo gerenciador de bibliotecas Web. Referências ausentes no catálogo local
são recusadas, mesmo que o ID numérico exista em outra biblioteca.

Excluir biblioteca inativa conserva o executor nativo de propriedade/exclusão:
o arquivo SQLite contém todos os seus registros; a revisão do inventário inclui
as novas tabelas. A biblioteca ativa e os arquivos de outras bibliotecas continuam
protegidos. Essa exclusão não foi executada sobre dados pessoais.

## H. Backup Híbrido v3

`BackupCatalogRepository` lê os novos dados no mesmo snapshot dos livros/leitura.
`reading.json` recebe a extensão opcional:

```text
journey: { entries: PersonalEntry[], entryBooks: EntryBookLink[], entryLinks: EntryLink[] }
```

Sem caminhos locais, binários ou IDs numéricos das obras nessa extensão. UUIDs,
datas, conteúdo, favoritos, etiquetas, referências e relações são preservados.
`reading.json` continua declarado no manifesto e protegido por CRC/SHA existentes;
`dados.zip`, marcador de conclusão e mídias externas opcionais conservam o formato.

O validador recusa referências inválidas/duplicadas/cíclicas antes da confirmação.
O executor existente insere registros e relações **na mesma transação do recibo**,
após restaurar as obras. IDs locais são resolvidos pelos UUIDs; UUIDs pessoais e
dos vínculos permanecem estáveis. O digest do domínio inclui o novo conteúdo e
protege recovery/auditoria/reexportação. Destino com apenas registros livres é
considerado ocupado. Falha antes do recibo desfaz livros, registros e relações.

V3 anterior, sem extensão, restaura com listas vazias. Catálogos antigos vazios de
registros não ganham campos opcionais vazios no snapshot de backup, preservando
os digests históricos. Os codecs antigos continuam disponíveis internamente;
a exportação v2 e a exportação parcial por UUID são recusadas quando omitiriam
conteúdo pessoal. O fluxo comum continua exclusivamente v3.

## I. Verificações

Todos os dados usados foram sintéticos.

| Verificação | Resultado |
| --- | --- |
| Testes JS dirigidos, 11 arquivos | 273 aprovados; inclui 26 testes novos da fundação |
| `npm run lint` / TypeScript | Aprovado |
| Build Web/PWA via Vite em `/tmp` | Aprovado; aviso preexistente de tamanho de chunk |
| Bundle da homologação e shell EPUB em `/tmp` | Aprovados |
| Compilação Kotlin/Java da homologação, sem empacotamento | Aprovada |
| JVM dirigido: políticas de ativação, inspeção/staging e propriedade | 58 aprovados, 3 ignorados preexistentes |
| Chrome isolado, IndexedDB real | Criação, recarga, Unicode, vínculos, conexões, edição, exclusão segura e isolamento aprovados (10 verificações na reabertura) |
| `git diff --check` | Aprovado |

JS dirigido: `personal_entries`, `library_activation`, `database_migration_v2`,
`sqlite_v1_v2_migration`, `native_sqlite_transaction`, `backup_v2_android_connections`,
`backup_v2_restore_planning`, `backup_v2_export`, `opfs_storage`, `backup_hybrid`,
`backup_v2_restore_execution` (todos em `src/__tests__`, extensão `.test.ts`).
Comando: `npx vitest run <esses arquivos> --maxWorkers=1 --no-file-parallelism`.

Cobertura nova: CRUD dos quatro tipos em SQLite desktop e Web CAS; reabertura
SQLite em disco e do adaptador Web; migração v2→v3 com motor SQLite real sob a
forma da conexão Capacitor, inclusive DDL parcialmente aplicado/falha/rollback;
FKs/checks/UNIQUE; cascatas; múltiplas obras/principal; filtros; ciclos; isolamento;
Web snapshot antigo/corrompido; CAS falho; v3 com ZIP real, CRC/SHA, restore e
reexportação em ambos os adaptadores; remapeamento de IDs; backup antigo sem
registros; rollback do recibo; digest e bloqueio de destino ocupado; erro explícito
por JSON acima do limite, com o texto salvo intacto.

O teste preexistente `mutable_library_backup.test.ts` (fixture de mídia de 24 MiB)
foi iniciado e interrompido por duração; não está contabilizado como aprovado.
Não se executou campanha completa, fixture pessoal ou inspeção do banco do aparelho.
O ciclo v3 dirigido acima usa o codec e o executor reais com arquivos sintéticos.

## J. Limites e pendências

- **Não é homologação Android física.** Falta provar migração de catálogo v2
  sintético no aparelho, reabertura, concorrência SQLite, troca de bibliotecas e
  exportação/restauração SAF v3 com registros/conexões. Compilação, JVM e SQLite
  desktop não comprovam esses cenários. APK/instalação dependem de pedido explícito.
- Os tetos atuais do backup são preservados: **1 MiB por JSON**, até **1.024 linhas
  combinadas** de leitura/registros/vínculos e os limites existentes de snapshot
  nativo/dados.zip. O texto no banco não é truncado. Um conjunto acima desses tetos
  impede exportação com `LIMIT_EXCEEDED`; ampliar/particionar JSON exige evolução
  coordenada dos validadores e da bridge, não apenas aumentar um limite JS.
- App 2.0 anterior não interpreta a extensão `journey`: restaurar backup 2.1 em
  versão antiga não faz parte da compatibilidade. A compatibilidade entregue é
  a versão nova aceitar backups v3 antigos.
- Transporte v3 Web/PWA segue sua disponibilidade anterior; esta fase não publica
  um novo fluxo Web. Serialização/validação e restore Web são exercitados pelo
  motor existente em testes e a persistência pelo navegador real.
- Nenhuma UI de criação, escolha Home, diário, relações ou leitor foi antecipada.

## K. Próximo passo

Concluir a homologação Android sintética autorizada e iniciar a Fase 2.1.2 em
pedido separado: Minha Jornada, diário, citações, reflexões e Minha Trajetória,
consumindo `PersonalEntryService`, sem reimplementar persistência ou alterar as
estatísticas. Não iniciar automaticamente as fases seguintes.
