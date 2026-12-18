# MinhaEstante 2.0 — Fase 4.3B: execução segura de restauração

Data: 01/11/2026. Branch: `feature/posse-independente`.
A árvore já continha a 4.3A não commitada; essas alterações foram preservadas.
Sem commit, push, release, APK/AAB, instalação Android, mudança de versão ou assinatura.

## 1. Resultado e alcance por plataforma

Existe executor funcional **DEV Web**, exclusivamente em namespaces sintéticos novos,
com streaming OPFS, readback, commit IndexedDB atômico e recuperação sem replay.
SQLite desktop real comprova commit/rollback e recibo transacional em banco de teste.
Kotlin/JVM comprova entrada ZIP por `ZipFile` no motor digital existente.

**Não há execução Android integrada à instalação DEV preexistente.** Não existe
dispositivo conectado nem configuração segura de destino SQL/SAF isolado comprovada.
O esquema Android atual não tem recibo de restauração: não foi migrado automaticamente.
O adaptador SQL recusa execução sem esse suporte, antes de criar mídia.
Espaço externo SAF desconhecido continua bloqueado. Não há exceção física habilitada.

A entrega não inclui interface pública, merge, replace, sobrescrita ou a Fase 4.3C.
Não classificar Android/SAF como homologado nem esta fase como comprovada em todas
as plataformas. A prontidão para 4.3C é restrita ao caminho DEV Web validado.

## 2. Arquivos e portas

| Arquivo/grupo | Responsabilidade |
| --- | --- |
| `restore/execution/contracts.ts` | Portas, intenção, recibos, estados e erros fixos |
| `restore/execution/BackupV2RestoreExecutor.ts` | Autorização de sessão, staging, commit e recovery |
| `restore/execution/journal.ts` | Journal privado durável, prefixo `backup-restore:v1:` |
| `restore/execution/receiptDigest.ts` | Selo dos intents/recibos confirmado junto com o domínio |
| `restore/execution/domain.ts` | Escrita via repositórios, remapeamento, atomicidade Web/SQL e contagem global |
| `restore/execution/web.ts` | Fonte ZIP incremental, OPFS gerenciado, capas, readback e composição dos journals |
| `restore/execution/runtime.ts` | Fábrica limitada a DEV loopback e namespace sintético |
| `database/restoreImportContext.ts` | Permissão de importação limitada à vida da transação/snapshot privado |
| Cinco repositórios de domínio | Métodos `importRestored`, sem download ou alteração deliberada de status |
| `databaseService.ts` / `webPersistentDatabaseAdapter.ts` | Recibo opcional no snapshot Web, preservado por escritas posteriores; CAS único |
| `digital/web/OpfsFiles.ts` | Escrita de stream com backpressure, tamanho máximo, cancelamento e proteção de arquivo existente |
| `digital/web/WebOpfsStorageProvider.ts` | Ingresso de stream reutilizando journal/promoção/verificação existentes |
| `export/catalog.ts` | Reuso do mesmo percurso dos repositórios dentro de transação do chamador |
| `android/app/src/debug/.../BackupRestoreStaging.kt` | Ingresso nativo com fonte ZIP limitada no `DigitalStorageEngine` existente |
| `android/app/src/test/.../BackupRestoreStagingTest.kt` | Streams e arquivos JVM, sete testes novos; backend filesystem simulado |
| `src/__tests__/backup_v2_restore_execution.test.ts` | 43 testes novos de execução, falhas, integridade, identidade e recovery |
| `src/dev/backupRestoreExecution/{main.ts,execution.worker.ts}` | Harness sintético, concorrência entre Workers, prova após reabertura |
| `diagnostics/backup-restore-execution.html`, `vite.backup-restore-execution-dev.config.ts` | Entrada/build optativos; nenhuma importação pela aplicação pública |
| `scripts/validate_backup_restore_execution.mjs`, `validate_installed_pwa.mjs` | Runner CDP/BiDi e opção de PWA instalada |

As portas do coordenador são planner, domínio, staging, journal, lock e verificação
do ambiente isolado. Não há uma segunda biblioteca ZIP, um segundo provedor de mídia
ou um sistema genérico de importação paralelo. A camada digital existente continua
responsável por ownership, promoção e verificação dos anexos.

## 3. Autorização e biblioteca vazia

Os planos 4.3A continuam com `executable:false` e `readyToCommit:false`.
Esses campos nunca são trocados para autorizar a execução.

`authorize` exige intenção explícita `restore-synthetic-empty-library`, DEV isolado,
modo `empty-library`, digest íntegro do plano e verificação integral. Reinspeciona ZIP,
catálogo e capacidades e reconstrói a análise a partir das observações atuais.
Conflitos, bloqueios, falta de espaço, plano obsoleto, merge e replace são recusados.
Somente um objeto de sessão registrado em `WeakMap` autoriza `execute`; JSON não
reconstitui essa permissão. A autorização é consumida uma única vez, inclusive em falha.

Antes de staging e dentro do commit são verificadas contagens de **todas** as cinco
tabelas: livros, anexos, posições, sessões e progresso. Isso detecta histórico órfão
mesmo se um percurso iniciado por livros aparentemente mostrar catálogo vazio.
Configuração do provedor e recibos estruturais não são confundidos com livros.

O runtime só aceita `restore-synthetic-43b-<UUID>`, usa IndexedDB
`minhaestante-<namespace>` e OPFS com esse namespace, em localhost/127.0.0.1 e build
optativo. Não recebe o banco padrão da aplicação. Preparação estrutural do provedor
ocorre explicitamente no harness, antes do intervalo de restauração; não limpa dados.

## 4. Journal e checkpoints

Estados: `INTENT_DURABLE`, `STAGING`, `FILES_VERIFIED`, `DOMAIN_COMMITTING`,
`DOMAIN_COMMITTED`, `RECONCILED`, `CANCELLED`, `FAILED`, `INTERRUPTED`, `NEEDS_REVIEW`.

A intenção é confirmada antes de criar qualquer arquivo de staging. Contém operationId,
backupId, identidade/digest do ZIP, digest do plano/destino e revisão, intents com
IDs próprios, caminhos lógicos do ZIP, tamanhos/hashes e recibos privados de destino.
Não contém binários, senha, handle/URI de origem ou bibliografia completa. Referências
gerenciadas necessárias à recuperação permanecem no armazenamento privado, nunca
nos relatórios do harness.

`IndexedDbStore.put` resolve no fechamento da transação estrita, não no sucesso do
request. Locks de execução serializam os escritores desse journal, separado dos
prefixos dos journals de importação e exportação. Uma falha ao registrar a intenção
impede staging. Falhas posteriores preservam a última evidência durável.

Checkpoints cobrem intenção, staging/cópia, arquivos verificados, pré-commit, início
da transação, livros, histórico, pré-marcador, pós-commit e reconciliação.
Não há limpeza física automática como compensação.

## 5. Streaming Web e readback

Toda a execução pesada do harness ocorre em Worker. Reutiliza zip.js 2.24.0 e o
inspector 4.3A. Entradas vêm de `ZipFile`/File OPFS recebido e validado; caminhos do
ZIP nunca são usados como caminho físico de escrita.

`openRestoreZipEntry` usa um stream com backpressure: um chunk em trânsito. O fim
do stream só é publicado depois do ACK de integridade do codec, incluindo CRC.
Erro ou cancelamento fecha/aborta streams e o leitor ZIP. Não há Base64, acumulação
de mídia inteira, fila ilimitada ou transporte de mídia pela bridge Capacitor.

`WebOpfsStorageProvider.importStream` grava sua própria intenção antes dos bytes,
confere SHA/tamanho durante a cópia e reutiliza `promote`/`verifyRecord`: fecha,
reabre staging, verifica formato e SHA, copia para a área gerenciada e verifica de
novo. O executor exige recibo durável e reverifica todos os arquivos antes do commit.
IDs de arquivo são próprios; coincidência de token com arquivo existente falha,
sem sobrescrever. Falhas deixam arquivos identificados nos journals.

EPUB/PDF/MP3 foram restaurados no navegador real. M4A/M4B têm fixtures estruturais
automatizadas aceitas pelas assinaturas básicas do provedor; isso não certifica
reprodução, codec completo ou DRM. Não foi introduzido leitor/player.

## 6. Capas

Capas incluídas e validadas são copiadas para staging e para a área OPFS gerenciada
existente, com ID próprio, assinatura, tamanho e SHA conferidos por readback.
O recibo associa o arquivo a uma referência lógica local
`covers/restore-<childId>.<ext>`. O journal mantém a resolução para o arquivo OPFS.
Não reutiliza o caminho físico da origem, não baixa capa remota e não usa localStorage
para o binário. HTTPS aceito permanece metadado bibliográfico.

No harness, `WebRestoreStaging.readCover` resolve/verifica essa referência após
reabertura. A integração visual definitiva com `CoverStorageService` e as telas
públicas não está feita: pertence à 4.3C/integração posterior. O importador legado
de capas continua inalterado. Covers nativas da nova execução ainda dependem de
composição Android isolada; não foram gravadas pela instalação existente.

## 7. Identidades e histórico

UUID, metadados, posse, modalidades, status, notas, empréstimos e datas de livros
são preservados. O ID numérico da origem é descartado na inserção; o banco atribui
seu ID, que é lido por UUID. `importRestored` não chama download/compressão de capa.
Datas válidas com valor zero foram protegidas também no interpretador Web.

Anexos, posições, sessões e progresso recebem novos IDs e um mapa explícito.
Colisões de IDs gerados causam rollback, inclusive no interpretador privado Web.
Anexos usam referência, formato, tamanho e checksum efetivamente verificados no destino.
Um e-book e um áudio podem coexistir. Arquivo não determina posse ou modalidades.

Posições são inseridas depois do anexo compatível: EPUB→CFI, PDF→página, áudio→segundos.
Mídia omitida não cria posição ativa. Sessões e progresso são importados por identidade
lógica de livro/sessão, preservando valores, fontes, unidades, estado e timestamps.
Não somam tempos/percentuais nem modificam `status_leitura`.

As APIs de importação exigem contexto ativo registrado em `WeakSet`, correspondente
ao executor transacional; objetos JSON e contextos encerrados são recusados. Há
gate DEV adicional. O adaptador Web só aceita a variante de snapshot privado CAS.
Não há API de restore em lote aberta fora desse contexto.

## 8. Commit Web e SQLite

Nenhuma transação de domínio fica aberta durante inspeção ou cópia de mídia.
Todos os arquivos e recibos são verificados antes da transação curta. A origem/plano
são revalidados novamente. O commit relê vazio/digest/revisão e valida as referências,
unicidades e contagens finais de todas as entidades.

**Web:** `commitRestore` usa o mesmo Web Lock de domínio e uma revisão privada.
Livros, vínculos, histórico e recibo entram no snapshot existente; um único CAS
IndexedDB confirma tudo. Falha/conflito não publica o snapshot parcial. O campo
opcional `restoreReceipts` é preservado por operações normais posteriores; snapshots
antigos sem o campo continuam legíveis. Não houve migração de esquema IndexedDB.

**SQLite:** `SqlRestoreDomain` utiliza transação/contexto isolado existentes. O recibo
fica em `restore_commit_receipts`, na mesma transação dos registros. A tabela é um
pré-requisito explícito em bancos sintéticos de teste, criada somente na preparação
da fixture. Não há DDL automático no executor, migração SQLite ou uso indevido de
`schema_migrations`. Ausência/estrutura incompatível bloqueia antes de staging.
SQLite desktop real comprovou rollback de todos os registros e recibo, inclusive
falha imediatamente antes do COMMIT.

**Decisão Android pendente:** o esquema nativo atual possui apenas as tabelas já
consolidadas; para habilitar execução será necessário um banco nativo novo e
explicitamente isolado com o recibo, ou decidir uma futura migração mínima da tabela
de recibos. Não foi autorizada implicitamente alteração do banco DEV existente.
Sem esse marco atômico, não se declara recuperação idempotente nativa implementada.

## 9. Evidência durável e recuperação

O recibo atômico contém operationId, identidade do ZIP, digest do plano, digest do
domínio confirmado, mapa de identidades e digest dos intents/recibos de staging.
Ele reconhece o commit mesmo se o processo parar antes do journal final.
Alteração do journal/recibos ou do catálogo confirmado conduz a `NEEDS_REVIEW`.
Digest é consistência interna, não assinatura ou prova de autoria.

`recover` **não repete INSERTs, cópia, merge ou replace**. Sem recibo, retém staging
para revisão e classifica a interrupção. Com recibo, compara domínio e selo de staging,
reverifica arquivos, compõe `beginAttachmentLink`/`completeImportOperation` existentes
e finaliza o journal. Repetição reconhece o mesmo resultado sem duplicar registros.
Se o journal não pôde registrar o fim, o marcador confirmado continua sendo a prova.

| Ponto de interrupção | Catálogo | Arquivos | Recovery |
| --- | --- | --- | --- |
| Antes de staging | Vazio/inalterado | Nenhum ou intenção sem mídia | Retém intenção; não cria registros |
| Durante cópia | Vazio/inalterado | Parcial próprio identificado | `INTERRUPTED` ou `CANCELLED`; sem replay/exclusão |
| Após verificação | Vazio/inalterado | Verificados, sem associação | Retém staging e exige nova decisão |
| Durante commit | Integral ou rollback, com recibo na mesma fronteira | Já verificados | Consulta recibo; inconsistência fica `NEEDS_REVIEW` |
| Após commit | Integral, marcador durável | Gerenciados e vinculados | Reabre/verifica e reconcilia, sem INSERT |
| Durante reconciliação | Integral | Referenciados, journals possivelmente pendentes | Repete somente reconciliação idempotente |

Uma edição posterior legítima pode alterar o digest e impedir reconciliação automática.
Isso preserva os dados: não se tenta restaurar o snapshot antigo sobre a nova edição.

## 10. Concorrência e cancelamento

Web Locks serializam execuções entre contextos da origem. A transação/CAS protege
contra alterações bibliográficas independentes. Dois Workers reais autorizaram
o mesmo alvo vazio; somente um confirmou, e o segundo encontrou alvo ocupado.
Também foi inserido um livro sintético concorrente entre revalidação e commit;
a restauração falhou preservando esse livro. Isso é prova entre Workers reais,
não um ensaio de interação manual de duas abas de produto.

Cancelamento antes/durante staging fecha os streams e preserva domínio vazio.
Depois de aguardar o journal pré-commit, e ao entrar no contexto de commit, há uma
última verificação antes da primeira escrita. Após começar a transação de domínio,
o resultado é commit íntegro ou rollback; cancelamento tardio não muda um commit
comprovado para `CANCELLED`. Término abrupto do Worker deixa checkpoints duráveis,
sem anunciar sucesso. Não há retomada automática de extração parcial.

## 11. Kotlin e política SAF

`BackupRestoreStaging` está somente em `src/debug`. Revalida a cópia de cache, seu
owner e hash, abre entrada com `ZipFile`, limita leitura a 64 KiB e tamanho/hash
esperados, e entrega a fonte ao `DigitalStorageEngine`/`ImportJournal` existentes.
O backend de destino continua responsável por SAF, ownership, escrita e readback.
Há lock entre instâncias, cancelamento cooperativo e ausência de exclusões.

Sete testes JVM usam streams/arquivos reais, journal de teste em disco e backend
filesystem simulado: intenção, identidade/hash, cópia, readback divergente, escrita
falha, cancelamento, EPUB/PDF/MP3 vindos do ZIP Web e repetição sem nova criação.
Esses testes não comprovam ContentResolver, concessões SAF, SQLite Android ou perda
de energia. Não existe PluginMethod novo expondo esse staging contra a biblioteca
preexistente. A bridge e o journal coordenador Android ainda exigem composição
isolada e validação física antes de habilitação.

`UNKNOWN_SPACE` permanece um bloqueio: não se inventa suficiência a partir de
`StatFs` interno, não há exceção de espaço desconhecido disponível no runtime.
Insuficiência comprovada/estimada também bloqueia. Uma futura tentativa sintética
limitada exige autorização explícita, orçamento separado, contadores, staging
recuperável e destino isolado. Esta entrega escolhe manter SAF físico bloqueado.

## 12. Recursos, limites e retenção

Permanecem os limites 4.3A: Web ZIP 132 MiB, entrada 134.218.405 bytes, total 129 MiB;
Android inspeção ZIP 104 MiB, entrada 104.858.276 bytes, total 101 MiB. Até 4.096
entradas/registros, JSON 1 MiB, capas 2 MiB e cache Android cumulativo de 256 MiB.
O ingresso OPFS também limita cada entrada, e exige total recebido igual ao esperado.

O plano estima ZIP, cache quando necessário, staging, cópia gerenciada e overhead.
Os ensaios reais novos do executor usaram PDF de 1 MiB e os anexos pequenos sintéticos;
os ensaios de streaming maiores da 4.3A/4.2A não homologam os tetos do executor 4.3B.
Quota é observação, não reserva. A preparação do ZIP de teste também ocupa OPFS.
Falhas não apagam dados para liberar espaço. Staging/cópias próprias permanecem
retidos com evidências; não existe coleta automática. Limpeza futura precisa verificar
ownership, recibos e associações. Payload >4 GiB continua sem suporte comprovado.

## 13. Baseline e verificações executadas

Baseline desta execução: **976 Vitest/43 arquivos**, TypeScript aprovado, **83 JVM**
e compilação Java/Kotlin DEV aprovados. Não são totais reapresentados como execução
nova: as suítes foram chamadas antes das alterações. ADB: nenhum dispositivo conectado.

| Verificação final | Resultado |
| --- | --- |
| Vitest completo | **1.019 aprovados / 44 arquivos**, 43 novos testes 4.3B |
| JVM completo | **90 aprovados**, zero falhas/erros/skips, sete novos testes 4.3B |
| TypeScript | `npm run lint` aprovado |
| Compilação nativa DEV | Gradle offline/JDK 21, `testDebugUnitTest` + `compileDebugJavaWithJavac`, aprovado |
| Build público e DEV | Vite/PWA aprovados, Worker DEV em formato ES para os chunks dinâmicos |
| Chrome desktop headless | **34/34**, IndexedDB/OPFS reais, Worker, readback, falhas, cancelamento e concorrência |
| Firefox headless | **34/34**, mesma matriz via BiDi, perfil sintético exclusivo |
| PWA desktop instalada | **34/34**, standalone real, reabertura e reload offline com mesmo digest e mídia verificada |
| SQLite desktop | Banco real isolado, marcador, remapeamento, falhas tardias e rollback integral |
| `git diff --check` | Aprovado |

O cenário real tem três livros, três capas, EPUB/PDF/MP3, três posições, três sessões
e três progressos, posse/modalidades/status diferentes e IDs numéricos 101/202/303
na origem. O ZIP é gerado com `prepareExport` e `writeBackupZip` existentes da 4.2B,
a partir da fixture sintética; não foi uma nova prova de entrega externa do exportador.
Um ZIP Kotlin sintético foi recebido por streaming e restaurado em OPFS/IndexedDB.
O ZIP Web também passou pelo novo staging Kotlin em JVM, sem alegar Android físico.

As suítes existentes de v1, contratos 4.1, ZIP 4.2A, exportação 4.2B, planejamento 4.3A,
posse, modalidades, leitura e provedores permaneceram aprovadas. As raízes opcionais
JVM foram fornecidas explicitamente para não contar skips como interoperabilidade.
`MINHAESTANTE_PRIVATE_BACKUP` foi removido do ambiente das chamadas de teste.
Nenhum backup pessoal foi aberto. Não houve dependência adicional.

Builds foram feitos separadamente por TypeScript/Vite para `/tmp`, sem o composto
`cap sync || true`. Não houve `cap sync`, geração de pacote ou instalação Android.
Avisos conhecidos de bundle público >500 kB, Gradle deprecated/flatDir e nulabilidade
Kotlin herdada não mascararam falha. Relatórios sintéticos: `/tmp/minhaestante-43b-*`.

## 14. Isolamento, privacidade e pendências

O build público foi inspecionado: sem executor, runtime/harness/Worker 4.3B ou ZIP.
As APIs auxiliares de importação/stream têm gate DEV adicional; nenhuma tela pública
ou estado React autoriza execução. Fixtures Kotlin só são servidas por configuração
optativa, nomes fixos, raiz marcada e Host/peer loopback. Não foram adicionadas rotas
ao servidor público. Nenhum binário pessoal está nas fixtures, documentos ou logs.

Pendências: execução Android isolada, ponte de staging/cover/journal e recibo SQL,
espaço SAF desconhecido, provas físicas SAF/SQLite/reabertura/cancelamento, outros
provedores, Chrome/PWA Android, Safari, disco realmente cheio e perda de energia.
Falhas/quota simuladas e interrupções controladas não equivalem a essas provas.
Não há garantia de atomicidade entre banco e filesystem ou reserva de quota.

## 15. Preparação para 4.3C

Há base comprovada para construir a experiência **DEV Web** sobre autorização,
checkpoints, execução, readback e recovery, sem entregar o executor de um plano JSON.
Antes da experiência pública: resolver apresentação de capas OPFS, revisão de staging
retido, erros/estados de resultado ambíguo e acessibilidade. Nenhuma dessas telas foi
implementada nesta fase.

Android requer primeiro a decisão do banco/recibo isolado e composição nativa segura,
mantendo a instalação existente intacta. Merge/replace dependem de política própria;
não podem ser introduzidos como recovery. Publicação continua bloqueada pelo histórico
privado. Não houve saneamento de histórico, commit, push ou release.

## 16. Continuidade Android — Fase 4.3B.1 (02/11/2026)

A composição Android sintética foi implementada na variante separada
`com.booknookapp.restoretest`, sem migrar ou usar `com.booknookapp.dev`. O banco novo
recebe o esquema bibliográfico e o recibo atômico exato antes da abertura Capacitor.
ZIP/cache/ZipFile alimentam o motor SAF existente; capas usam `Directory.Data/covers`;
domínio e recibo entram na mesma transação curta.

Journal coordenador, lock nativo, cancelamento, readback e recovery sem replay foram
ligados ao executor. Espaço SAF desconhecido permanece explícito; somente o pacote
sintético aceita tentativa consentida de até 8 MiB/16 arquivos. Detalhes e evidências:
[MINHAESTANTE_4_3B1_ANDROID_RESTORE_EXECUTION.md](MINHAESTANTE_4_3B1_ANDROID_RESTORE_EXECUTION.md).

Validação final: 1.034 Vitest, 96 JVM, 3/3 instrumentados no Android real e Chrome
Web 34/34. EPUB/PDF/MP3, capa e histórico foram confirmados; reabertura/recovery foram
idempotentes, e duas execuções concorrentes produziram um único commit. UNKNOWN_SPACE
continuou explícito. ENOSPC físico, perda de energia, outros SAF e M4A/M4B reproduzíveis
continuam pendentes.
