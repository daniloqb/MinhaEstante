# MinhaEstante 2.0 — Fase 4.4A.1: exportação Android sintética

Data: 03/11/2026. Branch: `feature/posse-independente`. Em execução; sem homologação antecipada.

**Homologação física de 06/11/2026 concluída: GO PARA A FASE 4.4B.**
Matriz Android/Web/PWA aprovada; ver seção 11 para correções, evidências e journals
negativos preservados para revisão. Não autoriza publicação.

**Registro histórico da sessão sem aparelho:**
**Retomada em 06/11/2026: composição complementada e compilada; NO-GO para 4.4B.**
Não havia aparelho conectado. Os resultados atuais estão abaixo; o registro inicial
de decisão foi preservado e não representa evidência física de exportação Android.

## Decisão de composição antes da implementação

Reutilizar BackupV2ExportCoordinator, preparação, NativeExportDestination e o pipeline
Kotlin 4.2B por uma subclasse diagnóstica com política de origem diferente. O gate
original DEBUG + com.booknookapp.dev permanece com a mesma semântica. A subclasse
será registrada apenas em restoretest; não haverá allowlist genérica.

A origem será resolvida nativamente por UUID existente, owner PREPARED, nome SQLite
exato, raiz SAF do mesmo target e journal de restauração reconciliado. Sessão efêmera
vincula UUID, impressão do snapshot, journal e lease compartilhado com restauração.
As chamadas não aceitam caminho de banco, SQL ou URI como autorização. Abertura de
arquivo exige vínculo SQL + recibo de staging + ImportJournal do mesmo target.
Referências de outro target são recusadas antes de abrir seus arquivos.

O pipeline compartilhado manterá CREATE_DOCUMENT, streaming, fechamento, readback
CRC/SHA e confirmação posterior à revalidação. Capas nativas terão descritores
verificados na preparação e serão abertas nativamente na escrita; não atravessarão
JavaScript como Base64. Os descritores não são autorização por si mesmos.

Journals de exportação, restauração e importação continuam distintos. Nada é apagado
em falhas. Uma sessão não pode trocar de UUID, e uma operação não pode reutilizar
silenciosamente saída preexistente. Testes de identidade, ownership, expiração,
concorrência e snapshot precederão instalação física.

A autorização de instalação desta etapa será solicitada somente depois de a
implementação, testes e auditoria sem APK estarem prontos, conforme a restrição
expressa da Parte P do pedido 4.4A.1. Até lá: compilar sem assemble/install.

## 1. Resultado desta retomada

A composição local já iniciada foi auditada e complementada, mantendo o coordenador,
preparação e pipeline nativo 4.2B. Não existe um segundo exportador, codec, manifesto
ou comparador semântico. A variante `restoretest` compila; a segurança entre origens
tem regressões de política JVM e bridge simulada, **ainda sem homologação SAF física**.

Resultados novos: **1.107 Vitest / 49 arquivos**, **112 JVM / zero falhas, erros ou
skips**, TypeScript, builds público/ciclo/Android DEV e compilação Kotlin/Java DEV e
restoretest. Testes instrumentados também compilados, mas **zero executados nesta
sessão**. ADB consultado: lista vazia. Não houve APK/AAB, instalação ou cap sync.

Chrome ↔ Firefox e Chrome → PWA instalada passaram com o exportador Web real,
Worker, OPFS, IndexedDB, capas decodificadas, equivalência semântica, reabertura e
recovery repetido. O seletor externo nativo retornou recibo verificado no Chrome e
na PWA standalone. A interação final com o diálogo não foi observada de forma
independente; não se declara validação manual/ergonômica do diálogo.

**Nenhum ZIP de origem Android real foi gerado nesta retomada.** Assim, não se
declaram aprovados restauração → exportação Android nem Android → Chrome/Firefox/
PWA/Android. A lacuna de composição recebeu código e compilação; seu fechamento
funcional depende dos testes nativos abaixo.

## 2. Auditoria, baseline e arquivos

Consultados AGENTS, contexto/arquitetura, contratos 4.1, streaming 4.2A, exportação
4.2B, planejamento 4.3A, execução 4.3B/4.3B.1, UI 4.3C e relatório 4.4A, confrontando
os contratos com o código. A árvore inicial continha alterações staged, unstaged e
untracked de várias fases, incluindo os arquivos sintéticos desta composição. Elas
foram preservadas; a entrega não deve ser interpretada como diff exclusivo desta sessão.

Baseline realmente executado: 1.101 Vitest/49 arquivos, lint e builds público/Android
DEV aprovados; Gradle baseline passou **reutilizando tarefas UP-TO-DATE**. Os XML
antigos não foram contados como execução JVM nova. A suíte completa foi posteriormente
forçada com `--rerun-tasks` e fixtures novas, produzindo 110 resultados. A verificação
final com mais duas regressões de links produziu os 112 resultados acima.
Os números históricos 1.090/98/3 pertencem à 4.4A.

| Arquivo/grupo | Papel na composição |
| --- | --- |
| `SyntheticExportPolicy.kt`, `SyntheticExportCatalog.kt` | Gates puros; identidade nativa, snapshot, ownership, referências de capa/mídia |
| `SyntheticBackupExportPlugin.kt` | Política de origem e sessão; herda escrita/verificação do plugin 4.2B |
| `BackupV2ExportPlugin.kt` | Hooks de origem; seletor e callback serializados no executor existente |
| `DigitalLibraryStoragePlugin.kt` | Resolução interna do SAF do target e impressão de sua configuração física |
| `MainActivity.java` | Registro separado; exportador original somente DEV, sintético somente restoretest |
| `android/SyntheticExportRuntime.ts`, `NativeExportDestination.ts` | Bridge escopada e composição com coordenador existente |
| `export/{types,prepare,BackupV2ExportCoordinator}.ts` | Descritores de capas nativas, sem alterar Backup v2 |
| `restore/execution/android/runtime.ts` | Proveniência de adaptadores nativos vivos e lease compartilhado |
| `src/dev/backupRestoreAndroid/{main,SyntheticExportPanel}.tsx` | Escolha de identidade existente, prévia, opções, progresso e resultado |
| `src/dev/backupCycle/main.ts`, `diagnostics/backup-cycle.html` | Ensaio externo Web em dois gestos, depois da preparação |
| `scripts/build_android_restore_test.sh` | Novo `--compile-only`; preserva o modo anterior de assemble sob pedido explícito |
| `scripts/validate_installed_pwa.mjs` | Novo `--external-cycle`, usando o seletor nativo na PWA instalada |
| `scripts/validate_synthetic_export_isolation.mjs` | Probes físicos A/B preparados; não executados sem aparelho |
| `backup_v2_synthetic_export.test.ts`, `SyntheticExportPolicyTest.kt` | 17 testes de bridge simulada e 14 de política JVM |
| `SyntheticExportCatalogInstrumentedTest.kt` | Identidade e snapshot Android existentes; compilado, execução pendente |

Nesta retomada foram acrescentados seis testes Vitest e cinco JVM aos arquivos
sintéticos já existentes. Não houve alteração de esquema, migração ou SQL de escrita.

## 3. Gates, identidade, SQLite e isolamento

O gate original conserva `DEBUG && packageName == com.booknookapp.dev`. Produção e
restoretest são rejeitados por esse gate. A subclasse exige simultaneamente DEBUG,
package e `BuildConfig.APPLICATION_ID` restoretest, marcador empacotado sintético,
nome do dataDir e pai canônico de `filesDir` correspondentes.

A identidade nativa resolve somente UUID canônico existente, owner PREPARED do mesmo
UUID e nome exato `restore_synthetic_43b1_<UUID-sem-hífens>SQLite.db`. O banco precisa
existir no diretório databases do dataDir confiável. Caminhos são rechecados **antes**
de reabrir SQLite. Links que redirecionem raiz/banco/journal são recusados. Não há
criação/reparo de destino pelo método de exportação.

A configuração SAF precisa resolver a subpasta `restore-synthetic-<UUID>` do mesmo
target. A revisão inclui token, árvore selecionada, documento raiz, nome, dataDir,
banco, owner, todas as tabelas e journals vinculados. Trocar configuração mantendo
o token também altera a revisão. Esses valores físicos ficam nativos; somente o
digest sai pela bridge. A UI não aceita SQL, banco, caminho, URI, árvore ou journal
como autorização; a bridge injeta UUID/token da sessão após os argumentos do chamador.

`assertNativeRestoreSource` recusa adaptadores fabricados/fechados ou associados a
outro UUID antes de ler o catálogo. O banco é consultado pelos repositórios existentes.
O lease de origem usa o mesmo mapa nativo da restauração; uma exportação não pode
ocupar o target enquanto staging/recovery o ocupa, nem trocar de target na sessão.

**Limite da evidência:** gates/igualdade de bindings/leases são testes JVM puros;
isso não demonstra isolamento SAF/SQLite entre dois catálogos no aparelho. Os probes
físicos A/B e o teste instrumentado continuam necessários.

## 4. Snapshot, ownership e journals

O snapshot TypeScript reutiliza `BackupCatalogRepository` e transação curta do
adaptador Capacitor. O snapshot nativo lê as cinco tabelas mais recibos em transação
curta somente leitura, encerrada antes do streaming. A impressão fecha owner,
configuração SAF, domínio, journal de restauração e registros de importação usados.
Não há transação longa durante seletor, leitura de capa ou cópia.

A origem precisa ter uma restauração RECONCILED, recibo SQL igual ao commit registrado
e intenções/recibos completos. Histórico reconciliado é aceito; recuperação pendente,
journal inconsistente ou vínculo incompleto bloqueiam. O catálogo não é reparado.

Cada mídia exige correspondência entre livro/UUID, attachmentId, tipo, formato,
referência gerenciada, tamanho/SHA, identidade SQL remapeada, recibo de staging e
ImportJournal COMPLETED com link. A árvore deve ser a mesma do target. O backend
existente confirma o documento único dentro da categoria/subpasta gerenciada antes
de abrir os bytes. Capas exigem referência gerada pelo childId, recibo e bytes
verificados; são abertas nativamente, sem Base64 na bridge sintética v2.

O coordenador revalida o snapshot após preparar, antes de escrever e após o recibo;
o plugin também revalida antes de selecionar, escrever e confirmar. Leitura real
confere tamanho/SHA das fontes. Alteração concorrente invalida o resultado, mesmo
que um ZIP já fechado permaneça externo. Não se procura mídia em outro target.

Os journals continuam distintos:

- Restauração: `restore-synthetic-v1/<UUID>/journal`, com recibo transacional.
- Importação: `ImportJournal` existente, consultado por childId e verificado contra
  a árvore, link e referência daquele target.
- Exportação nativa: `restore-synthetic-v1/<UUID>/export-journal`, operationId próprio,
  sourceTargetId/revisão, entradas, checkpoints, destino privado e erro/verificação.
- Coordenador: IndexedDB exclusivo `minhaestante-synthetic-export-<UUID>`, com o
  journal 4.2B e identidade/revisão de origem; sem binários.

Agora a abertura confere UUID de origem, operationId canônico, revisão SHA e chave
hash de **cada** registro nativo, inclusive os finalizados. Um journal de A copiado
para B é rejeitado mesmo se disser completed. Etapas inconclusivas bloqueiam abertura;
failed/cancelled podem ser revisadas e uma operação nova usa outro ID. Não há retomada
incremental, regravação de saída anterior, exclusão de originais ou limpeza de staging.

## 5. SAF, readback, cancelamento e concorrência

O fluxo compartilhado mantém ACTION_CREATE_DOCUMENT, autorização externa, escrita
incremental com buffer limitado, finalização/close, reabertura ContentResolver, cópia
privada limitada, ZipFile, CRC, SHA por entrada e SHA/tamanho do ZIP inteiro. `close()`
sozinho nunca confirma integridade. A confirmação final exige snapshot atual.

O nome de saída sintético inclui o operationId. A subclasse exige documento SAF
com nome esperado e leitura inicialmente vazia, evitando truncar silenciosamente
documento não vazio ou fonte. Essa proteção ainda precisa de ensaio em providers
reais, inclusive substituição/cancelamento pelo diálogo.

Seleção e callback agora passam pelo executor serial do plugin, coordenando-os com
open/close de sessão e tirando verificações SQLite/SAF do callback na thread da UI.
O mecanismo Capacitor local foi inspecionado: indexa PluginMethods herdados e busca
ActivityCallbacks nas superclasses; a subclasse reutiliza o callback 4.2B.

Sessões expiram após cinco minutos medidos por relógio monotônico. Expiração revoga
leituras, escrita e confirmação. Somente o mesmo UUID/token pode cancelar/abandonar
a própria operação expirada e liberar o lease; outro token/target continua recusado.
Isso evita prender o ownership depois de um seletor demorado. Saída fechada, falha ou
cancelada não pode ser escrita novamente na mesma operação.

Falhas nativas de escrita/close/readback/hash preservam erro/checkpoint e possível
parcial; o relatório portátil agrupa parte delas em IO_FAILED/MEDIA_UNAVAILABLE/
INTEGRITY_MISMATCH. Não se declara matriz física completa de ENOSPC, revogação,
provedor indisponível ou interrupção. Testes simulados conferem ausência de confirm,
cancel/abandon e outputClosed; não substituem SAF físico.

## 6. Interface diagnóstica e seleções de mídia

Painel exclusivo restoretest: lista de UUIDs existentes fornecida nativamente,
UUID abreviado e completo, livros/anexos/categorias, revisão e estados dos journals,
duas opções inicialmente falsas, prévia, seletor externo, checkpoints reais, resultado
e integridade. Credenciais, URIs e caminhos não aparecem nas evidências.

Sem categorias é chamado o serviço v1 existente. Uma ou ambas selecionadas usam
o coordenador v2 existente; não se duplicam regras de seleção. A referência semântica
do painel agora filtra mídias/posições pela seleção, mantendo sessões/progresso.

| Seleção | Nova evidência Web real | Regressão de composição Android simulada |
| --- | --- | --- |
| Nenhuma | ZIP v1, três livros/capas, sem reading.json ou mídia | v2 recusado antes da escrita; UI chama legado |
| E-books | EPUB/PDF, duas posições; três sessões/progressos; equivalente após recovery | Dois descritores; preserva a posição EPUB existente na fixture |
| Áudio | MP3, uma posição; três sessões/progressos; equivalente após recovery | Um descritor; não inventa posição de áudio ausente na fixture |
| Ambas | EPUB/PDF/MP3, três posições/sessões/progressos | Três descritores; sem Base64/credenciais no manifesto |

A matriz física prioritária permanece a seleção completa. Não há leitor/player,
abertura de sessão automática ou mudança de status/posse/modalidades.

## 7. Entrega externa Web e artefatos

Chrome desktop e PWA instalada abriram o **showSaveFilePicker nativo**, através do
botão de salvar após preparação. A função nativa foi registrada; nenhum seletor ou
handle foi substituído, nenhum input de arquivo foi preenchido nesse ensaio de saída.
O Worker real fechou/reabriu e conferiu o ZIP e payloads. O retorno positivo do
seletor foi observado, mas não se atribui a uma pessoa nem se declara uma avaliação
manual do diálogo. Caminho físico externo não foi coletado.

| Origem/destino de escrita | ZIP (bytes) | SHA-256 | Resultado |
| --- | ---: | --- | --- |
| Chrome, test-opfs, ambas | 182382 | `c6a46be149c6394ec8032efac2a71b83f5c5acd326f7217680fccca3e08f55ee` | CRC/SHA, restaurações e recovery aprovados |
| Firefox, test-opfs, ambas | 182382 | `db9b56d16ab2fceec909054fbf41ac5106746e3381d590c839eab93073b3ebee` | CRC/SHA, restaurações e recovery aprovados |
| Chrome, web-external, ambas | 182380 | `3a69471d41c146b1e758805eaa94553321bc667199b49968904ceaca8fc5c23a` | Recibo externo verificado; oito payloads + manifesto |
| PWA standalone, web-external, ambas | 182381 | `d54a8fa6f5728f211c72fa94cc4de92ccf8ba74ca5e955b9bed6c868f85e5a44` | Recibo externo verificado; oito payloads + manifesto |
| Android restoretest | — | — | Não gerado; SAF físico pendente |

Tamanhos/SHA dos ZIPs não são comparados como equivalência: identidades locais,
timestamps e empacotamento podem variar. Os payloads de mídia preservaram exatamente
os hashes da referência 4.4A. Firefox continua sem entrega externa suportada pelo
projeto; seu resultado é OPFS interno. Chrome Android externo não foi ensaiado e
o bloqueio histórico de readback continua. Não houve alteração do algoritmo móvel.

## 8. Matriz bidirecional e dados

| Origem | Destino | ZIP real do coordenador | Entrega externa | Integridade/restauração/equivalência/recovery |
| --- | --- | --- | --- | --- |
| Android | Chrome | Pendente | SAF pendente | Pendente |
| Android | Firefox | Pendente | SAF pendente | Pendente |
| Android | PWA | Pendente | SAF pendente | Pendente |
| Android | Android B vazio | Pendente | SAF pendente | Pendente |
| Chrome | Android | Histórico 4.4A | Histórico SAF 4.4A | Não repetido sem aparelho |
| Firefox | Android | Histórico 4.4A | Histórico SAF 4.4A | Não repetido sem aparelho |
| Chrome | PWA instalada | Sim, novo | Test-opfs + transferência com SHA | Verified/equivalent; duas repetições, reabertura e offline |
| Chrome | Firefox | Sim, novo | Test-opfs + transferência com SHA | Verified/equivalent; reabertura e duas repetições |
| Firefox | Chrome | Sim, novo | Test-opfs + transferência com SHA | Verified/equivalent; reabertura e duas repetições |

Os ciclos completos novos preservam três livros, três capas PNG decodificadas,
EPUB/PDF/MP3, UUIDs, metadados, posse, modalidades, status, datas, avaliações,
empréstimos e três posições/sessões/progressos. IDs remapeados continuam iguais após
recovery. A comparação usa somente `src/dev/backupCycle/semantic.ts`, sem comparador
novo. Seleções parciais não inventam anexos/posições. Não há divergências nos ciclos
Web executados; isso não demonstra restauração de um ZIP produzido pelo Android.

## 9. Testes e reprodução

| Categoria | Resultado efetivamente obtido |
| --- | --- |
| Vitest completo | 1.107 / 49 arquivos; inclui SQLite desktop real e bridges/streams simulados identificados |
| JVM completo | 112; zero falhas/erros/skips; fixtures novas e ZIP64 por contagem |
| Android instrumentado | Fontes compiladas; zero executados |
| Android físico/SAF | ADB sem dispositivos; não executado |
| Chrome/Firefox reais | Ciclos completos, parciais Chrome, reabertura, recovery, comparação e capas aprovados |
| PWA instalada | Standalone, OPFS/IndexedDB, reabertura/recovery/offline e seletor externo com recibo |
| TypeScript/lint | Aprovados |
| Builds público/ciclo/Android DEV | Aprovados, fora do repositório |
| Kotlin/Java DEV e restoretest | Aprovados; sem assemble/install |
| Inspeção cruzada Web/JVM | Nove ZIPs novos/codec verificados, incluindo quatro ZIPs de coordenadores Chrome/Firefox |
| Leitor Python independente | Quatro ZIPs de coordenadores, CRC/SHA e vínculos; ZIP v1 novo também conferido |
| `git diff --check` | Aprovado |

Uma asserção nova inicialmente pressupôs uma posição por mídia na fixture unitária;
ela foi corrigida porque a fixture tem somente uma posição EPUB. Nenhuma posição
foi acrescentada ao domínio para satisfazer o teste. Firefox Snap inicialmente não
encontrou o perfil no /tmp do host; a execução válida usou o shell oficial do Snap
e perfil em seu /tmp privado. Sem alteração de perfil pessoal ou permissões Snap.

Comandos principais (todos com fixtures novas exclusivamente sintéticas):

```sh
npm test
npm run lint
bash scripts/build_android_restore_test.sh --compile-only
node_modules/.bin/vite build --outDir /tmp/minhaestante-44a1-session-final-public --emptyOutDir
node_modules/.bin/vite build --config vite.backup-cycle-dev.config.ts --outDir /tmp/minhaestante-44a1-session-cycle --emptyOutDir
node --import tsx scripts/backup_restore_fixtures.mts prepare /tmp/minhaestante-4-3a-44a1-session
node --import tsx scripts/backup_zip_proof.mts prepare /tmp/minhaestante-4-2a-44a1-session
# Executado com as três variáveis de fixtures sintéticas e --rerun-tasks:
android/gradlew -p android :app:testDebugUnitTest :app:compileDebugKotlin :app:compileDebugJavaWithJavac --rerun-tasks --offline --no-daemon
```

Após preview em loopback e perfis exclusivos, usar `CYCLE_EXPORT_ROOT=/tmp/minhaestante-44a1-exports`
nos runners de exportação Chrome, restauração Chrome/Firefox e PWA já existentes.
O runner PWA aceita `--backup-restore-execution --restore-ui --cycle-export=chrome-both
--external-cycle --once`; a variante externa abre janela e seletor reais. Repetições
devem preservar relatórios anteriores e criar novos namespaces. Não apagar OPFS ou
SQLite para repetir uma restauração.

Evidências locais: `/tmp/minhaestante-44a1-exports/` (ZIPs sintéticos e JSON dos ciclos,
incluindo `chrome-external.json` e `chrome-both-pwa-external.json`), logs
`/tmp/minhaestante-44a1-session-*.log`, XML JVM arquivados junto das evidências e
`docs/fixtures/backup-44a1-session-evidence.json` (somente resumo textual sintético).
Os diretórios 4-2a/4-2b/4-3a acima contêm fixtures positivas separadas. ZIPs emitidos
nos testes Kotlin são provas de codec, nunca exportações Android do coordenador.

## 10. Segurança, limitações e decisão

Nenhum catálogo/backup pessoal foi acessado. Não houve escrita em banco de produção,
migração, reset, uninstall, instalação, exclusão de originais/staging, permissão ampla,
root, merge, replace, commit, push, release, assinatura ou mudança de versão. As
instalações existentes não foram tocadas; UID/dataDir no aparelho não foram rechecados
sem dispositivo. Nenhuma autorização antiga de instalação foi reaproveitada.

O build público foi auditado por arquivos, conteúdo e precache para os entrypoints,
plugins, fixtures e runtime sintéticos. Somente o preview loopback de assets e fixture
Kotlin sintética foi usado; não há rota pública de transferência. Os avisos anteriores
de chunk grande, flatDir/deprecações Gradle permanecem, sem esconder falhas.

Pendências classificadas:

- **Funcional/nativa:** confirmar que a composição opera no aparelho, exportar dois
  catálogos sintéticos distintos A/B e rejeitar mídia/configuração/journal cruzados.
- **Interoperabilidade:** restauração Web → Android A → nova exportação → Chrome/
  Firefox/PWA e Android A → Android B comprovadamente vazio. Exigir equivalência,
  hashes, capas e histórico, reabertura e recovery sem replay; preservar A e B.
- **Entrega externa:** SAF real com close/readback/CRC/SHA; conferir criação nova,
  cancelamento, sessão expirada e integridade indisponível. O retorno externo desktop
  foi observado, mas ergonomia/diálogo manual não foi auditado independentemente.
- **Concorrência/robustez física:** duas exportações, writer bibliográfico/importação,
  journal pendente, expiração durante seletor/streaming, interrupção, revogação e ENOSPC.
- **Plataforma:** Firefox externo indisponível; Chrome Android externo, Safari,
  outros providers, áudio M4A/M4B e grandes payloads continuam sem nova homologação.
- **Publicação:** continuam os bloqueios históricos e as políticas públicas de
  staging/migração/privacidade. Esta fase não libera restauração v2 aos usuários.

**NO-GO para a Fase 4.4B.** Código e regressões Web/JVM não comprovam a origem
Android real nem bidirecionalidade física. Para retomar, conectar aparelho autorizado,
auditar package/assinatura/assets/dataDir e obter autorização específica para qualquer
nova geração/instalação que a exija; depois executar os probes e os quatro ciclos
pendentes. Nada da 4.4B foi implementado. Mesmo um futuro GO não autoriza publicação.


## 11. Homologação física após conexão do Android — retomada de 06/11/2026

**GO PARA A FASE 4.4B — validação funcional e negativos essenciais concluídos.**
As seções 1–10 preservam a sessão histórica sem aparelho. Esta seção registra somente
as provas posteriores à conexão, incluindo a correção demonstrada no aparelho.
Os NO-GO anteriores permanecem como história; a decisão atual usa os ciclos e
negativos físicos abaixo. Nenhuma funcionalidade da 4.4B foi implementada.

### Dispositivo, packages, autorização e auditoria

Um único 22101316G, Android 14/API 34, arm64-v8a; serial explícito em todas as chamadas
ADB, guardado somente nas evidências locais. Foram consultados metadados dos quatro
packages envolvidos, sem abrir banco ou biblioteca de produção.

| Package | Resultado |
| --- | --- |
| com.booknookapp | 31/2.0-31; UID 10640; metadados/assinatura/dataDir/data de atualização inalterados |
| com.booknookapp.dev | Ausente; não gerado nem instalado |
| com.booknookapp.restoretest | 31/2.0-31; UID 10643 preservado; três atualizações com install -r |
| com.booknookapp.restoretest.test | UID 10303 preservado; atualização inicial autorizada; APK idêntico após a correção |

O usuário autorizou nesta retomada gerar e atualizar **os dois pacotes sintéticos**,
sem uninstall/clear, alteração de versão ou assinatura. A autorização foi aplicada
à atualização necessária depois da correção; nenhuma autorização antiga foi usada.
Antes dos APKs: testes, TypeScript, builds e `--compile-only`, identidade/marcador,
assets, providers e ausência de backups, mídia e keystores empacotados foram auditados.
Sem cap sync. Certificado público debug dos dois APKs:
`855a6a2bace93549c4d2436f61c1163c858200f00928da902d5b3c73c209135c`.
APK restoretest corrigido: SHA-256
`b0a3b893379aa1311d98c086576346a29bd4cd17633126052e8e7ac6584b8de1`.
O runner manteve SHA-256
`830b95051e737d593da7d1b87bde902ac3ca1268995956fe105797a8ded32c20`.
A última atualização alterou somente a janela diagnóstica: KEEP_SCREEN_ON enquanto
DEBUG + package/applicationId restoretest estiver visível, sem configuração global
ou permissão nova. Flag observada na janela física. Último APK restoretest:
`a6181240b40150e7aacc35b69e6c1ead12ce3f121b8834204f01dd32eddb7fd9`.
O APK que produziu o ZIP A corrigido é o b0a3… acima; não se atribui nova exportação
à atualização posterior apenas da janela. Runner idêntico; quatro instrumentados
passaram novamente após essa atualização.


### Catálogos, transações e correção observada

| Target novo | Finalidade e estado final funcional |
| --- | --- |
| A: `56bd960e-fee2-4d32-81ea-f75410ea9820` | Referência Web A → Android; RECONCILED, verified/equivalent; exportado duas vezes |
| B: `c963e4cf-51dc-4293-8114-8d1d821134ff` | Web B independente → Android; RECONCILED, verified/equivalent; exportado |
| C: `9a4002e7-f0be-48da-baa4-746e9592985a` | Comprovado vazio antes da seleção; ZIP Android A restaurado; RECONCILED, verified/equivalent |
| D: `ee241fe4-f056-4d35-9dff-95ea735b3038` | Novo target negativo, comprovado vazio; cancelado no início do staging, sem COMMIT; protegido para revisão |

A/B têm UUIDs, metadados, arquivos gerenciados e referências próprios. Os conjuntos
de UUIDs dos livros nos ZIPs são disjuntos. As fixtures reutilizam bytes de capas e
mídias conhecidos; não se declara que todo payload binário B difere de A. Nenhuma
biblioteca existente foi limpa ou substituída. Transferências de ZIPs sintéticos
foram conferidas por SHA no aparelho e no host.

Quatro instrumentados distintos passaram pelo runner direto `am instrument -w` e
foram repetidos depois da correção: identidade, esquema/rollback/recibo transacional,
esquema incompatível sem reparo, snapshot nativo A/identidade inexistente sem criação.
Não foi usado connectedAndroidTest. Repetições não foram somadas como testes distintos.

**Defeito físico identificado:** com C aberto na interface, preparar uma exportação
A fechava a conexão SQLite C. isDBOpen mudou de true para erro/indisponível e a
conferência somente leitura falhou; o banco persistido não foi apagado ou reparado.
Cada abertura de target criava um SQLiteConnection com registro vazio; o método de
consistência do SDK fecha conexões nativas ausentes desse registro.

A correção em `restore/execution/android/runtime.ts` compartilha um único registro
SQLiteConnection entre targets e usa o AsyncMutex existente para abertura, referências
e fechamento. A reconciliação inicial só ocorre antes do primeiro target vivo.
Não há alteração de SQL, esquema, migração, gate ou pipeline ZIP. Duas regressões
Vitest usam o SDK real com plugin nativo simulado: coexistência A/B e aberturas/
fechamentos concorrentes com referência compartilhada. No aparelho corrigido, C
permaneceu open=true antes/durante/depois de preparar e descartar A, com conferência
verified dos seis grupos de três registros. Descartar a prévia não iniciou escrita.

### ZIPs Android reais e entrega SAF

Todos abaixo foram produzidos por BackupV2ExportCoordinator + NativeExportDestination
+ o pipeline Kotlin 4.2B herdado. O usuário escolheu criar arquivos novos pelo
ACTION_CREATE_DOCUMENT na pasta exclusivamente sintética. Não se usou fixture de
codec Kotlin como substituto de exportação Android.

| Origem/build | OperationId | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| A inicial | backup-45d575d9-c3c8-444a-9a0a-822238a508c9 | 137364 | `93e3b7367cc3223b0aef959e02d9ab3dc82b1bb58032955162712c81bd6f2c2a` |
| B independente | backup-f4a25287-ed44-4d4e-9205-4229c5859f97 | 137373 | `cf45c5e65dcf2e88e55b0a21e5c19e1d9539b7a495f5a20458f3e329460d3a9f` |
| A após correção | backup-9f1669e5-d5c3-4842-b1b4-9f5bdc9b26d2 | 137366 | `d5d70f90aa86c6c440768d070d6278c50460b347c88146e6a671fd237798a21f` |

Cada ZIP é v2, ambas as categorias, nove entradas: books.json, reading.json,
três PNG, EPUB, PDF, MP3 e manifesto. Os recibos confirmam streaming, close,
reabertura do documento externo, CRC/SHA dos oito payloads, SHA/tamanho do ZIP e
revalidação da origem. Journals nativos completed com UUID/revisão corretos.
Os SHA de transferência correspondem aos recibos. Contêineres ZIP não precisam ter
SHA idêntico; a equivalência exige os mesmos dados e bytes portáveis dos payloads.
Python/ZipFile, inspector Web e JVM conferem os artefatos reais independentemente.

### Matriz bidirecional efetivamente executada

| Origem | Destino | ZIP Android real / SAF | Equivalência | Reabertura | Recovery | Resultado |
| --- | --- | --- | --- | --- | --- | --- |
| Android A | Chrome | A inicial e A corrigido; readback verificado | Sim | Sim | Duas vezes por ciclo | Aprovado |
| Android A | Firefox | A inicial e A corrigido; readback verificado | Sim | Sim | Duas vezes por ciclo | Aprovado |
| Android A | PWA Chrome instalada | A inicial e A corrigido; readback verificado | Sim | Standalone e offline | Duas vezes por ciclo | Aprovado |
| Android A | Android C vazio | A inicial; readback verificado | Sim | Sim | Duas vezes | Aprovado |
| Web | Android A | ZIP Web real recebido pelo SAF; Android exporta em seguida | Sim | Sim | Reconciliado/conferido | Aprovado |
| Web → Android A | Web/PWA novas | A inicial e corrigido; transferência com SHA | Direta com referência Web original | Sim | Duas vezes | Aprovado |
| Android B | Chrome | B real; readback verificado | Sim, referência Web B | Sim | Duas vezes | Aprovado adicional |

C estava com zero livros/capas/anexos/posições/sessões/progressos/operações antes da
restauração. Recebeu referências SAF próprias e IDs de anexos remapeados, distintos
de A. Os journals/operationIds são independentes. IDs de C permaneceram iguais após
reabrir e repetir recovery, sem inserções ou cópias repetidas. O arquivo SQLite de A
manteve o SHA-256 registrado antes de restaurar C:
`9c326f13e9370dc19010f67b4b425dcc7a6582685e38145fe7b16bb294a529f1`.
Esse hash foi tomado após a primeira exportação A; não é um hash anterior à criação
de A nem prova de acesso ao banco pessoal, que não foi aberto.

Todos os ciclos completos preservaram três livros/capas/anexos/posições/sessões/
progressos, EPUB/PDF/MP3, UUIDs, bibliografia, posse independente de modalidades,
status/datas/avaliações/empréstimos e histórico. Três capas PNG foram decodificadas
em cada destino. O comparador é exclusivamente `src/dev/backupCycle/semantic.ts`.
Não houve divergência nos inventários verificados. C foi novamente conferido no
APK corrigido durante o ensaio de coexistência de conexões.

### Isolamento, sessões e cancelamento

Os 27 probes físicos A/B passaram e foram repetidos após a correção. Apenas nomes
ou códigos dos resultados são portáveis; credenciais e referências físicas ficam
nativas ou em memória do runner.

| Caso | Ambiente e evidência |
| --- | --- |
| A acessa mídia A; B acessa mídia B | Android/SAF reais: descritores próprios aceitos |
| A tenta mídia/attachmentId/bookUuid/referência B; inverso B/A | Android: OWNERSHIP_MISMATCH antes de abrir mídia cruzada |
| A tenta configuração SAF/banco/SQL ou journal B por argumentos | Android: INVALID_REFERENCE; sem alterar configuração persistida |
| UUID inexistente | Android: ISOLATION_REQUIRED; sem preparar/criar destino |
| Troca de UUID/token após abrir sessão | Android: INVALID_SESSION |
| Duas exportações A ou A/B simultâneas | Android: CONFLICT, mesma origem ou outra |
| Lease de restauração durante exportação e inverso | Android: OPERATION_CONFLICT/CONFLICT; nenhuma escrita bibliográfica concorrente fabricada |
| Package original em restoretest | WebView real: SyntheticBackupExport disponível; BackupV2Export DEV ausente |
| Gate de produção/DEV, owner inválido, binding alterado e links de metadados | Política JVM; não se abriu produção nem se corromperam metadados para fabricar teste físico |

O cancelamento do seletor real em B retornou CANCELLED em cerca de cinco segundos.
**Nove checks físicos passaram**: journal cancelled sem escrita, fechamento da
própria origem, leitura/escrita com sessão encerrada recusadas e nova sessão
conseguindo abrir/fechar o lease. A revisão do catálogo permaneceu idêntica. Operação
`backup-935df4e8-486c-4b86-a42e-1ca4b7db1db3`.

A sessão B também foi medida sem seletor, mantendo somente a janela TEST visível.
**Doze checks físicos passaram após 302996 ms reais**, com expiração nativa
SESSION_EXPIRED depois do limite de 300000 ms: leitura, escrita e confirmação
recusadas; token estrangeiro sem autorização de cleanup; fechamento autenticado
da própria origem expirada; sessão encerrada recusada; nova sessão abriu/fechou
o lease e conservou o fingerprint. Nenhum relógio foi substituído. Esse ensaio não
iniciou operação de exportação nem criou arquivo/journal novo. O ID de requisição
no JSON não representa ZIP produzido.

A expiração **durante seletor** foi observada separadamente: o diálogo anterior
permaneceu aberto por 726895 ms e retornou SESSION_EXPIRED antes de qualquer write.
O runner dessa tentativa esperava CANCELLED e registrou a expectativa falhada;
não se somou essa tentativa aos nove checks de cancelamento nem aos doze de sessão.
Cancel/abandon de uma saída já selecionada e expirada continua com política JVM;
o fechamento da origem expirada foi comprovado fisicamente, sem saída criada.

Em D, um observador dos checkpoints da UI solicitou cancelamento ao aparecer
staging, com progresso 0/6. Resultado nativo: restauração CANCELLED, seis intenções,
zero recibos, sem COMMIT e domínio vazio. Não foi fabricado journal nem corrompido
SQLite para provocar o caso. Exportar D retornou RECOVERY_REQUIRED porque a origem
não está reconciliada. Dois recoveries mantiveram CANCELLED/zero registros, sem
replay ou limpeza de staging. Isso prova cancelamento no início do staging,
**não** interrupção comprovada no meio dos bytes de mídia.

Um retorno inesperado de success no ensaio negativo selecionou documento inicialmente
vazio; o runner não chamou write. O documento foi preservado. O runner passou a
cancelar/abandonar sua própria operação antes de fechar a sessão em retornos
inesperados. A operação já ativa foi encerrada recriando somente a tarefa restoretest
via NEW_TASK/CLEAR_TASK; o handleOnDestroy existente marcou seu journal cancelled.
Não houve force-stop, limpeza de dados ou remoção de arquivo. Essa prova é de
cancelamento antes da escrita pelo ciclo de vida, separada do CANCELLED do seletor B.

**Caso concreto preservado para revisão em 4.4B:** o alvo CDP de uma tentativa
anterior deixou de responder e a WebView seguinte já não possuía o contexto do
runner. A causa da perda de contexto não foi determinada. O journal nativo A
`backup-3425c566-7ff3-42ab-afc5-1cfd6678fca1` permaneceu em selecting, sem destino
privado vinculado e com zero entradas registradas. Não existe recibo de cancelamento
ou de ZIP para essa tentativa. Ele não foi apagado, editado ou promovido a failed/
completed para destravar o teste.

Nova exportação A foi corretamente bloqueada com RECOVERY_REQUIRED. O lease nativo
A estava livre e pôde ser adquirido/liberado pelo runtime de restauração; portanto
não se observou lock de lease permanente. É um bloqueio conservador por journal
inconclusivo, conforme a política da seção 4. A continua legível e equivalente,
com recovery repetido e SHA SQLite inalterado; seus dois ZIPs verificados permanecem
válidos. **A não pode ser reutilizado para nova exportação antes de revisão explícita
desse journal.** D também permanece como fixture negativa protegida; B/C foram
preservados. O GO para ensaios de robustez 4.4B não homologa recuperação automática
de uma exportação sem contexto, nem autoriza remover esses registros/parciais.

O primeiro runner com awaitPromise perdeu retorno quando a WebView ficou hidden;
seu timeout não foi contado como prova nativa. O runner novo usa polling sanitizado,
exige a atividade visível antes de abrir sessão e trata retornos inesperados sem
confirmar sucesso. Nas reaberturas, aguarda novo performance.timeOrigin e término de
busy antes de ler a biblioteca, evitando disputar o lease com a atualização da UI.
Uma tentativa de wake normal por ADB foi negada por INJECT_EVENTS; nenhum grant ou
contorno foi utilizado. A flag de janela diagnóstica resolveu a suspensão por
auto-lock durante o ensaio final, sem alterar produção ou configurações globais.

### Seleções e regressões

Ambas as categorias foram comprovadas fisicamente em A/B e novamente no A corrigido.
Nenhuma/ebook/áudio mantêm a evidência Web real e as regressões de bridge/JVM da
seção 6; não foram reclassificadas como exportações SAF físicas parciais. Nenhuma
posição foi inventada, nem status/posse/modalidade derivados da presença de mídia.

| Verificação após a correção | Resultado |
| --- | --- |
| Vitest | 1.109 / 50 arquivos: +2 regressões de conexões em relação aos 1.107 / 49 anteriores |
| JVM completo forçado | 112, zero falhas/erros/skips; fixtures sintéticas e artefatos Android A/B |
| Instrumentados físicos | Quatro distintos, repetidos após atualização |
| Probes de isolamento | 27 físicos, repetidos após correção; negativas de journal A/D adicionais |
| Cancelamento do seletor | Nove checks físicos aprovados em B |
| Expiração/encerramento | Doze checks físicos, 302996 ms reais; leitura/escrita/confirm recusados e lease liberado |
| TypeScript | Aprovado |
| Builds público/ciclo/Android DEV | Aprovados em /tmp; build público sem entrypoints/marcadores diagnósticos |
| Kotlin/Java DEV e restoretest | Aprovados; compile-only antes de assemble explicitamente autorizado |
| Chrome/Firefox/PWA reais | Nova exportação A corrigida restaurada, comparada, reaberta e recuperada |
| Leitores independentes | Python: sete arquivos CRC/SHA; Web: 12; JVM focado: 28 aprovados, incluídos nos 112 distintos |
| git diff --check | Aprovado até este registro |

A árvore inicial continha alterações de várias fases; elas foram preservadas.
Arquivos desta correção: runtime Android de restauração, novo teste de conexões e
flag de janela restoretest em MainActivity. Runner de ciclo de vida e nomes distintos
nos runners Chrome/Firefox/PWA permitem
preservar artefatos anteriores. Não houve novo codec/exportador/comparador.

### Reprodução das provas físicas

Usar somente o aparelho autorizado, restoretest auditado e seu alvo CDP próprio.
Recriar o forward 9474 para webview_devtools_remote do PID restoretest; os forwards
e processos de navegador/preview desta sessão foram encerrados após os testes.
Os perfis, OPFS/IndexedDB, ZIPs e relatórios não foram apagados.

```sh
# Runner direto; não instala/desinstala packages:
adb -s <serial-autorizado> shell am instrument -w \
  -e syntheticTargetId 56bd960e-fee2-4d32-81ea-f75410ea9820 \
  -e class com.getcapacitor.myapp.ExampleInstrumentedTest,com.booknookapp.BackupRestoreDatabaseInstrumentedTest,com.booknookapp.SyntheticExportCatalogInstrumentedTest \
  com.booknookapp.restoretest.test/androidx.test.runner.AndroidJUnitRunner
# B continua elegível; cada runner cria somente seu operationId novo:
node scripts/validate_synthetic_export_lifecycle.mjs 9474 c963e4cf-51dc-4293-8114-8d1d821134ff auto
node scripts/validate_synthetic_export_lifecycle.mjs 9474 c963e4cf-51dc-4293-8114-8d1d821134ff idle-expiry
```

O modo auto classifica o retorno real como cancelamento ou expiração; não troca
SESSION_EXPIRED por CANCELLED. idle-expiry espera o limite real sem seletor nem
operação de saída. Não executar novamente os probes de exportação A enquanto seu
journal estiver inconclusivo. Para repetir ciclos, usar namespaces novos e conservar
os anteriores. Os runners Web aceitam android-a-fixed-both para preservar os
relatórios anteriores android-a-both. Nenhum comando de limpeza é necessário.

### Limites e decisão desta retomada

**GO PARA A FASE 4.4B.** A matriz funcional Android → Chrome/Firefox/PWA/Android
e Web → Android → Web está comprovada por ZIPs do coordenador real, com integridade,
equivalência, reabertura e recovery. Isolamento, cancelamento e expiração essenciais
foram comprovados, incluindo os bloqueios conservadores de journals A/D. O defeito
de coexistência SQLite foi corrigido e revalidado no aparelho.

Esse GO permite avançar à robustez da 4.4B, que não foi implementada nesta execução.
Não significa que A está liberado para nova exportação nem que exportações abandonadas
tenham recovery homologado. A revisão explícita dos journals negativos preservados
é uma pendência concreta de robustez; não se contornou o gate para emitir GO.

Permanecem para robustez física posterior: ENOSPC, revogação, providers indisponíveis,
interrupção em cada checkpoint, cancelamento durante bytes em payload maior,
writer bibliográfico concorrente, revisão de exportação abandonada/perda de contexto
e substituição de documento não vazio em providers
reais. Não houve tamper persistente de owner/journal/configuração. Firefox externo,
Chrome Android externo, Safari/outros providers, M4A/M4B e grandes payloads não foram
homologados nesta sessão. Os bloqueios de publicação, staging/migração e privacidade
continuam; nenhum resultado autoriza publicação ou restauração v2 pública.

Evidências locais: `/tmp/minhaestante-44a1-physical-evidence/`, logs
`/tmp/minhaestante-44a1-physical-*.log`, ZIPs/relatórios em
`/tmp/minhaestante-44a1-exports/` e resumo textual sintético em
`docs/fixtures/backup-44a1-physical-final.json` (resumo final) e progress.json (histórico).
Nenhum ZIP foi adicionado ao Git.
Não houve 4.4B, commit/push/release, APK de produção, mudança de versão/assinatura,
reset/uninstall/clear, migração pessoal ou exclusão de originais/staging.
