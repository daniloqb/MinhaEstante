# Fase 4.9 — catálogo atual, anexos e Backup v2

**Validação física parcial; D49 restaurado, ativado e persistente após nova instalação DEV autorizada — 12/11/2026.**
O relato inicial abaixo foi complementado pela retomada física registrada ao final.
A entrega é restrita ao Android DEV. Não é uma declaração de conclusão funcional no
aparelho: SQLite/SAF Android e o ciclo pelas telas normais ainda precisam ser exercitados.

## Propriedade atual e proveniência

`SyntheticExportCatalog` exigia que cada UUID atual estivesse no mapa imutável do
restore e que todas as mídias originais ainda estivessem vinculadas. Isso recusava um
cadastro legítimo posterior com `OWNERSHIP_MISMATCH`, além de impedir exclusões e
substituições válidas.

`CurrentLibraryCatalog`, exclusivamente debug, usa o owner nativo existente, o nome e
caminho canônico do SQLite, a raiz SAF do target e o selo `activation-origin` criado
pela ativação verificada. O inventário atual vem de uma transação curta de leitura do
SQLite desse catálogo. Um UUID recebido do JavaScript não concede propriedade: precisa
resolver para um livro desse banco; descritores estrangeiros continuam recusados.
Nenhum SQLite arbitrário recebe confiança por existir no disco.

O manifesto, commit, journals e recibos históricos continuam preservados. O digest do
journal original e o selo são revalidados. Antes da primeira ativação, permanece a
verificação estrita do restore. Após a ativação, cadastros e exclusões deixam de ser
comparados ao inventário antigo. Capas atuais precisam ser referências históricas
seladas ou pertencer ao namespace do próprio catálogo, com caminho canônico,
decodificação e SHA conferidos. Capas históricas conservam seu hash original.

Cada mídia atual precisa resolver para recibo nativo e vínculo desse livro, tipo,
formato, tamanho, SHA e árvore SAF. Mídias restauradas conservam a prova original;
importações novas possuem intenção durável com catálogo e identidade do livro.
O estado de origem v1 é identificado como `LEGACY_COMPLETED`, sem inventar um journal
v2 `RECONCILED`.

## Anexos e recuperação

`RestoredSafStorageProvider` reutiliza `AndroidSafStorageProvider`, o serviço e o
coordenador existentes. A bridge captura o catálogo uma vez; o nativo compara com a
seleção durável e resolve banco, árvore e journal. Não recebe caminhos/URIs para escolher
o destino. O livro é conferido antes do seletor e antes da cópia.

O mesmo `DigitalStorageEngine` grava em `imports` dentro do target privado. O journal
original só fornece leitura de recibos históricos completos da árvore correspondente;
as mutações gravam exclusivamente no journal do catálogo. Registros novos de catálogos
usam a versão técnica 3 do journal, com identidade do livro. A original continua
escrevendo a versão 2; versões 1 e 2 seguem legíveis. O formato de backup não mudou.

A interface normal permite adicionar e-book/áudio, substituir com confirmação,
desvincular e verificar. Permanecem um slot por categoria, posição preservada para
conteúdo comprovadamente idêntico e invalidação expressamente confirmada para conteúdo
diferente. Substituição usa a transação/rollback existentes. Desvinculação não elimina
bytes físicos. Capas anteriores de catálogos restaurados também são retidas.

O recovery de startup e o botão de recuperação consultam o journal selecionado.
`LINKING` é reconciliado com o SQLite, sem recibo de sucesso antecipado. O bootstrap
admite esse estado para que uma perda do reconhecimento do commit não impeça abrir o
catálogo e executar recovery; exportar/trocar continua bloqueado até resolver.
Uma cópia sem intenção de vínculo recupera somente o arquivo, conservado sem associação
implícita; a interface não anuncia vínculo reconciliado nesse caso. Estados ambíguos continuam sujeitos a revisão; não há descarte/limpeza nova.

`LibraryOperationFence` mantém a seleção SAF e a confirmação de anexos bloqueando a
troca. O coordenador e o recovery completos capturam o adaptador. O nativo também
recusa contextos atrasados, biblioteca divergente e chamadas incompatíveis com leases.
A preparação de outro destino pelas Configurações consulta a configuração SAF do
catálogo ativo, permitindo continuar B → backup → novo destino sem fallback para A.
Mensagens atualizadas nos seis idiomas; nenhuma alteração de desenho/navegação.

## Exportação

Permanecem `BackupV2ExportCoordinator`, snapshot, manifesto v2, streaming, CRC/SHA,
recibos e readback do pipeline nativo 4.2B. A revisão inclui o domínio atual, a prova de
origem preservada, os hashes das capas, o vínculo físico SAF e as intenções de importação.
Alterações incompatíveis durante a exportação impedem confirmação. A seleção de livros
é comparada ao inventário nativo atual; descritores de mídia/capas são conferidos
novamente antes da leitura. Não há outro exportador, executor, merge ou replace.

## Verificações executadas

- `npm test`: **54 arquivos, 1.142 testes aprovados**.
- `npm run lint`: TypeScript aprovado.
- Gradle offline com Java 21: `compileDebugKotlin`, `compileDebugJavaWithJavac` e
  `testDebugUnitTest`; **137 casos JVM, 134 aprovados, três ignorados, zero falhas**.
- Builds Vite público/PWA e `vite.app-dev.config.ts`, em `/tmp`, aprovados. Não foi
  usado `npm run build`, pois inclui `cap sync android || true`; não houve sincronização
  ou alteração dos assets Android da aplicação instalada.
- Auditoria do bundle público: ausentes `LibraryActivation`, `SyntheticBackupExport`,
  `RestoredSafStorageProvider` e a bridge por catálogo; componentes correspondentes
  presentes no DEV. Autoridade nativa nova permanece em `src/debug`.
- `git diff --check`: aprovado.

Os testes novos dirigem UUID atual/estrangeiro, namespace de capa, persistência da
intenção de importação, isolamento da bridge, compatibilidade dos journals e bloqueio
de alternância. As regressões existentes cobrem rollback, posições, retenção e recovery.
Testes JVM de arquivos usam filesystem local; não são SAF Android.

O teste integrado `mutable_library_backup.test.ts` restaura uma fixture em B, cadastra
um terceiro livro com UUID novo, edita título/status, acrescenta EPUB/MP3, força rollback
de substituição EPUB→PDF, recupera, desvincula um PDF original, muda capa/progresso,
exporta pelo coordenador/codec existentes e restaura o ZIP em D. Compara UUIDs, campos,
capas verificadas, quatro mídias atuais, posição, sessão e progresso; A sintética e B
permanecem iguais após a restauração em D. Usa SQLite desktop real e arquivos simulados.
Não comprova seleção/ativação/persistência nas telas Android.

Artefatos exclusivamente sintéticos: `/tmp/minhaestante49-automated/`.
O ZIP final tem **90.153 bytes, oito entradas, três livros, uma capa, quatro mídias,
uma posição, uma sessão e um progresso**. SHA-256:
`057d8e012a1af4c1d4b1ede33b1e724165299c39309dda916eaf585a4e688185`.
Uma leitura independente com Python confirmou CRC de todas as entradas e tamanho/SHA
de cada payload do manifesto. `evidence.json` e `independent-zip-verification.json`
registram recibo, restauração `RECONCILED` e essa conferência independente.

## Arquivos alterados nesta tarefa

- Nativo debug: `CurrentLibraryCatalog.kt` (novo), `LibraryActivationPlugin.kt`,
  `SyntheticExportCatalog.kt`, `SyntheticExportPolicy.kt`, `SyntheticBackupExportPlugin.kt`.
- Nativo compartilhado: `DigitalLibraryStoragePlugin.kt`, `DigitalStorageCore.kt`.
- SQLite/fence: `databaseService.ts`, `bookRepository.ts`, `LibraryOperationFence.ts`.
- Integração: `RestoredSafStorageProvider.ts`, `library/messages.ts`,
  `DigitalAttachmentsSection.tsx`, `backupV2/android/SyntheticExportRuntime.ts`,
  `backupV2/settings/android.ts`.
- Serviços digitais: `DigitalAttachmentCoordinator.ts`, `composeDigitalLibrary.ts`,
  `attachmentsPresentation.ts`, `contracts.ts`, `operations.ts`, `startup.ts`,
  `android/AndroidSafStorageProvider.ts`, `android/bridge.ts`.
- Testes: `DigitalStorageCoreTest.kt`, `SyntheticExportPolicyTest.kt`,
  `library_activation.test.ts`, `digital_attachments_ui.test.tsx`,
  `mutable_library_backup.test.ts` (novo); este relatório.

As alterações anteriores, inclusive staged/untracked, foram preservadas. Não houve
commit, push, release, alteração de assinatura/versão ou geração/instalação de APK/AAB.

## Limites e validação física pendente

O aparelho aparece em `adb devices` como **no permissions (missing udev rules)**.
Nenhum comando acessou seus bancos, capas, mídias ou catálogos. A biblioteca pessoal
e B/C históricos não foram fixtures nem destinos de mutação. Não há nesta execução
uma nova comparação de hashes da biblioteca pessoal no aparelho; a preservação
comprovada pelo teste integrado refere-se somente à biblioteca sintética A.

É necessário restabelecer acesso ADB e obter autorização explícita para gerar/instalar
a atualização DEV antes do cenário físico com novos B/D sintéticos: telas normais,
SAF, readback, substituição, ativação de D, fechar/reabrir e retorno à original.
A instalação não é implicitamente autorizada pela conexão do aparelho.
Permanecem os limites 8 MiB/16 arquivos, gates DEV, reconfiguração da pasta SAF
desabilitada no provider restaurado e ausência de exclusão física automática.
A disponibilização pública continua bloqueada pelos gates existentes e pela validação
Android real ainda pendente. Nenhuma prova simulada foi tratada como conclusão física.

## Retomada física e correção de contratos — 10/11/2026

O ADB voltou a responder. O hash do APK DEV instalado coincidiu com o artefato local
preexistente; nesta retomada não houve geração/instalação de APK. O usuário selecionou
manualmente `B49-initial.zip` pelo SAF, pois `adb input tap` foi recusado pelo Android
com `INJECT_EVENTS`. Não foi alterada a configuração de segurança do aparelho.

Pelas Configurações normais, um novo catálogo B vazio
(`3ac2a879-7d86-45f9-a9ed-d00cf7063fe5`) recebeu dois livros, uma capa, três anexos,
uma posição, uma sessão e um progresso. O painel confirmou recibo, catálogo,
arquivos e capas; a reconciliação foi repetida sem nova importação. B foi ativado
pelo fluxo normal. Dois cadastros manuais adicionais persistiram: um sem posse nem
status, outro sem posse, com e-book/audiolivro e Quero ler. A prévia nativa mostrou
quatro livros, conferidos também numa cópia local somente do SQLite sintético B.

O teste encontrou um bloqueio antes da seleção de mídia: ambos os slots do novo
livro indicavam recuperação pendente. `listOperations` nativo retornava três
operações `COMPLETED`, mas seus recibos de restauração têm somente
`attachmentId/bookId/type/format`. O normalizador TypeScript exige uma
`AttachmentLinkIntent` versionada e recusava esses recibos históricos.

Correção em código, ainda **não instalada nem homologada no aparelho**:

- A projeção nativa omite `linkContext` somente de recibos completos de origem
  interna `restore-entry-<operationId>`, sem identidade de importação por catálogo.
  O journal original permanece intacto. Operações incompletas continuam expostas e
  sujeitas à revisão; nenhuma intenção, identidade ou associação é inventada.
- A análise encontrou também que `CurrentLibraryCatalog` exigia `format` na intenção
  de novos anexos, embora esse campo não pertença ao contrato TypeScript. A validação
  agora usa a identidade/intenção versionada e conserva a conferência de formato no
  `ImportSpec` nativo e no anexo SQLite. Recibos históricos ainda exigem seu formato.
  Comparações de livro, catálogo, árvore, referência, tamanho e SHA permanecem.

Regressões adicionadas em `DigitalStorageCoreTest`, `SyntheticExportPolicyTest` e
`library_activation.test.ts`: preservação binária do journal, distinção entre recibo
completo e intenção pendente, recusa de identidade/tipo/versão divergentes e recusa
de formato divergente entre anexo e importação. A bridge do teste TypeScript é
simulada; testes JVM não são prova de SAF físico.

Validação desta correção: **1.143 testes Vitest/54 arquivos**, TypeScript, builds
Vite público/PWA e DEV aprovados; compilação Kotlin/Java DEV e **139 casos JVM,
136 aprovados, três ignorados, zero falhas/erros**. Usado
`build_android_saf_debug.sh --compile-only :app:testDebugUnitTest`; sem assemble,
`cap sync`, alteração de versão/assinatura, commit ou push. `git diff --check` passou.

A biblioteca original terminou ativa, confirmado pelo bootstrap nativo. Seu SQLite,
os valores SAF anteriores e os metadados de instalação de produção mantiveram hashes.
Dos 291 arquivos preexistentes ao retomar, apenas `profileInstalled` e o registro
de seleção de biblioteca mudaram; os outros 289 mantiveram hashes. B foi retido,
sem limpeza. Evidências sintéticas/checkpoints: `/tmp/minhaestante49b-physical/`.

Próximo passo: autorização explícita para gerar/instalar uma atualização somente DEV
com a correção nativa, preservando versão, assinatura e dados. Depois, reativar B e
retomar inclusão/substituição/desvinculação, exportação do catálogo atual, restauração
em D novo, reabertura e retorno à original. A inclusão de novos anexos e esse ciclo
completo **ainda não foram comprovados no Android**.

## Atualização DEV e retomada de B49 — 12/11/2026

Após autorização explícita do usuário, o script existente
`build_android_saf_debug.sh`, com `DIGITAL_DEBUG_CONFIG=vite.app-dev.config.ts` e
Gradle 8.14.3 offline, gerou somente o APK DEV. TypeScript, Vite/PWA DEV e
`assembleDebug` passaram. Não houve `cap sync`, mudança de código funcional ou
repetição das suítes Vitest/JVM já comprovadas na correção anterior.

Auditoria anterior à instalação: package `com.booknookapp.dev`, versão
`31 / 2.0-31`, entrada normal do aplicativo, marker DEV isolado, sem servidor
externo e sem payloads de backup/mídia nos assets públicos. O certificado SHA-256
`855a6a2bace93549c4d2436f61c1163c858200f00928da902d5b3c73c209135c`
é idêntico ao instalado. APK corrigido: 15.523.547 bytes, SHA-256
`4f71b918e519da9d361cc924d6075235951425c26c697ed165c1d98d543a3fb6`.
`adb install --no-streaming -r` retornou `Success` somente para DEV. A instalação
de produção conservou versão e data de atualização anteriores.

Checkpoint sem conteúdo pessoal: 304 arquivos DEV preexistentes, nenhum ausente
após atualizar/abrir. SQLite original e todos os 47 valores SAF anteriores mantiveram
hashes; mudaram somente `profileInstalled`, `WebViewChromiumPrefs.xml` e
`AwOriginVisitLoggerPrefs.xml`. Evidências locais desta retomada:
`/tmp/minhaestante49c-physical/`. Os diretórios `/tmp` das execuções anteriores já
não estavam disponíveis; seus resultados históricos não foram reexecutados nem
tratados como novos checkpoints.

B49 existente (`3ac2a879-7d86-45f9-a9ed-d00cf7063fe5`) foi visualizada e ativada
pelas Configurações normais, sem recriação. Prévia e bootstrap nativo confirmaram
quatro livros, integridade verificada, uma posição, uma sessão e um progresso.
O livro sintético novo “Horizonte com anexos” apresentou os dois botões de inclusão
habilitados, sem a recuperação pendente indevida observada antes da correção.

Três fontes pequenas, geradas pelo helper sintético existente, foram acrescentadas
à pasta nova `Download/MinhaEstante-49C-Fixtures`: EPUB (1.281 bytes), PDF
(663 bytes) e MP3 (41.700 bytes). O botão normal “Adicionar e-book” solicitou o SAF;
a seleção manual do EPUB ainda não foi confirmada neste checkpoint. O DEV ficou
em segundo plano; a interação nativa não foi automatizada nem substituída por
injeção de uma seleção. B49 permanece ativa enquanto essa interação está pendente;
o retorno à original ainda faz parte da continuação do roteiro. Inclusão efetiva,
substituição, desvinculação, persistência dos novos vínculos e ciclo de exportação/
restauração em D49 ainda não foram comprovados nesta retomada. A fase permanece
parcial; build e botões habilitados não comprovam essas operações.

### Continuação física: anexos e exportação do estado modificado

O usuário selecionou manualmente o EPUB e o MP3 pelo SAF no cadastro novo
“Horizonte com anexos” (UUID `32740038-9380-4576-8440-2601794998b9`). A interface
normal confirmou os dois vínculos; SQLite e recibos nativos `COMPLETED` concordaram
com 1.281/41.700 bytes e SHA-256 das fontes sintéticas. Após `force-stop` somente
DEV e reabertura, domínio, revisão e os cinco recibos completos eram idênticos.

Em Aurora, o EPUB restaurado foi substituído pelo PDF sintético de 663 bytes.
O usuário confirmou também o diálogo de substituição, conforme esclarecimento
explícito nesta conversa; o diálogo dessa troca não foi capturado independentemente
pelo agente antes do clique humano. O recibo nativo durável registra `replace`,
identidade esperada do anexo anterior e `positionPolicy: invalidate-current`.
SQLite confirmou o novo PDF e a remoção da CFI antiga. Livros, sessões, progresso e
recibo SQLite da restauração original não mudaram. O EPUB anterior foi reaberto
pelo motor SAF existente e conservou tamanho/SHA-256.

O diálogo normal de desassociação do PDF de Travessia foi conferido e confirmado.
Somente esse vínculo foi removido: outros anexos, livros, histórico, recibo SQLite
e journal de importações permaneceram iguais. Releitura do PDF desassociado
confirmou seus bytes e SHA-256 preservados. Nova reabertura DEV conservou exatamente
o domínio, revisão e recibos posteriores às duas operações. Estado resultante:
**quatro livros, uma capa, quatro anexos, zero posições, uma sessão e um progresso**.
Zero posições é a consequência confirmada da troca de conteúdo, não perda de
histórico deliberado. Não houve operação incompleta nova exigindo recuperação;
não foi provocado outro rollback nem criado journal/mecanismo de recuperação.

Pelas Configurações normais, ambas as categorias de mídia foram selecionadas.
O coordenador e a autoridade nativa aceitaram os quatro UUIDs atuais, incluindo
os dois cadastros posteriores à restauração, sem `OWNERSHIP_MISMATCH`. A prévia
mostrou quatro livros, uma capa, dois e-books, dois áudios, oito entradas e nenhuma
omissão. O ZIP novo foi efetivamente salvo pelo SAF em `MinhaEstante-49C-Fixtures`:

- Operação: `backup-e3caa1b3-04ff-4e60-92e2-ec655b9089a1`.
- Arquivo: `MinhaEstante_Backup_v2_backup-e3caa1b3-04ff-4e60-92e2-ec655b9089a1.zip`.
- Tamanho: **5.352 bytes**; SHA-256:
  `81f1f04a80669530ba9b3b1a8819f093646dd2ab3d2934dcb459ad59ef7d76e9`.

A tela terminou com integridade verificada. O journal nativo persistiu `completed`
com recibo de fechamento/readback: tamanho, SHA do ZIP, manifesto e oito descritores
com CRC32, método, tamanho e SHA-256. A revisão nativa posterior retornou `READY`,
sem operação bloqueante. Nenhum encerramento administrativo foi usado.

Uma cópia **somente desse ZIP sintético** foi conferida por Python `zipfile`: CRC de
todas as entradas, inventário exato, tamanhos e SHA de todos os payloads do manifesto.
Os oito descritores e o manifesto conferiram também com o recibo nativo. O inspector
existente `inspectRestoreZip` retornou `verified`; o comparador `semanticInventory` /
`compareInventories` existente retornou `equivalent`, sem diferenças entre o ZIP e
o estado SQLite atual de B49, incluindo capa e mídias verificadas. O inventário fonte
veio de consultas reais ao SQLite Android, com revisão nativa igual antes/depois;
a projeção local reutilizou somente os mapeadores de linhas dos repositórios.
Essa conferência local não foi chamada de restauração física em D49.

A interface foi colocada em “Novo destino vazio” e solicitou a seleção SAF desse
ZIP para D49. Neste checkpoint a seleção/restauração/ativação de D49 e o retorno à
original ainda estão pendentes. B49 permanece ativa. As respostas nativas ficaram
pendentes quando a WebView foi para segundo plano e continuaram ao trazer DEV à
frente, sem reinício/renovação artificial do lease. Uma reconexão USB perdeu o
encaminhamento CDP; ele foi refeito, sem alterar dados ou repetir mutações.

### Preservação e alcance do checkpoint anterior a D49

Após inclusão/substituição/desassociação, reaberturas e exportação, nova conferência
dos 304 arquivos preexistentes encontrou **zero ausentes**. Mudaram somente um
SQLite B49 (as alterações sintéticas solicitadas), a seleção ativa, o arquivo de
preferências SAF e os três arquivos técnicos de perfil/WebView já identificados.
Os quatro arquivos privados novos correspondem aos três recibos de importação B49
e ao journal da exportação nova. Todos os demais arquivos preexistentes mantiveram
hashes, incluindo SQLite original, capas, journals históricos e bancos dos outros
catálogos. Os **47 valores SAF anteriores** permaneceram idênticos; as seleções novas
acrescentaram referências sem substituí-los. Produção manteve `31 / 2.0-31` e sua
data de atualização anterior. Não foi copiado conteúdo da biblioteca pessoal.

| Questão | Evidência nova / estado |
| --- | --- |
| A. Correção de contratos no Android físico | Sim: novos vínculos EPUB/MP3 e substituição PDF concluíram com recibos nativos completos; os recibos históricos completos não bloquearam a UI. |
| B. Adicionar, substituir e desassociar | Sim, nas telas normais, com retenção física comprovada por releitura/hash e persistência após reabrir. |
| C. Novos UUIDs legítimos no Backup v2 | Sim: os quatro UUIDs de B49, incluindo os dois cadastrados posteriormente, constam no ZIP; somente B49 foi incluída. |
| D. ZIP v2 real pelo SAF | Sim: 5.352 bytes; recibo nativo e conferências CRC/SHA/manifesto/semântica concordam. |
| E. Restaurar e ativar D49 | Sim, após nova instalação DEV expressamente autorizada: `74aa94d2-1880-4200-9e3c-2519b3c4297d`, restauração `RECONCILED`, integridade verificada e ativação pelo diálogo normal. |
| F. Persistência após reinício do app | Sim para B49 antes da remoção manual e para D49 na nova instalação: domínio, revisão e journal idênticos após fechar/reabrir. O aparelho não foi reiniciado. |
| G. Biblioteca original intacta | Original DEV anterior comprovada por hashes até o checkpoint anterior à remoção manual; retenção/retorno atuais não comprovados. O banco DEV vazio da nova instalação manteve hash. Produção conserva versão/data anteriores. |
| H. Bloqueios reais restantes | Nenhum bloqueio funcional nos cenários D49 concluídos. A B49 e a original DEV anteriores não estão disponíveis nesta instalação; o retorno e a preservação atual desses catálogos não foram demonstrados após a remoção manual. |

A Fase 4.9 **continua parcial** até as provas de D49 e o retorno final. Nesta
continuação somente este relatório foi alterado no repositório; nenhuma mudança
funcional, componente diagnóstico, SQL, migração ou suíte de testes nova foi
necessária. Foram executadas as verificações físicas e independentes descritas,
além de `git diff --check`; as suítes automatizadas históricas não foram repetidas.

### Retomada interrompida: localização do ZIP e ausência atual do DEV

O usuário relatou dificuldade para localizar a pasta/ZIP no seletor e ausência do
rótulo “Armazenamento interno”. A existência do ZIP exportado foi novamente
confirmada por ADB. Para facilitar a escolha manual, foi acrescentada uma cópia
binariamente idêntica diretamente em `Download/B49-para-D49-81f1f04a.zip`, sem
gerar outra exportação. O hash no aparelho correspondeu ao recibo e à cópia local.
O índice Downloads do Android confirmou `application/zip` e 5.352 bytes. Isso
comprova a presença/indexação da cópia, não sua seleção efetiva pelo usuário.

Durante as tentativas, o DEV deixou de responder e foi reaberto sem instalação.
`ApplicationExitInfo` registrou uma saída `SIGNALED`, status 9, e outra `OTHER KILLS
BY SYSTEM`; havia também uma saída `LOW_MEMORY` do renderer WebView. Esses códigos
não demonstram a causa exata dos encerramentos. As respostas do usuário e as
consultas não comprovaram seleção/inspeção concluída desse ZIP. Não foi criada
restauração D49 nem contornado o seletor com URI/caminho injetado.

Após a interrupção e o reenvio do roteiro inicial, a consulta somente leitura
encontrou **`com.booknookapp.dev` ausente do Package Manager**, tanto entre os
instalados quanto na lista `-u` do usuário Android 0. `pm path` não retornou APK e
`run-as` respondeu `unknown package`. O usuário posteriormente confirmou que
removeu manualmente o MinhaEstante DEV. Não houve comando de uninstall/limpeza ou
nova instalação pelo agente. A autorização anterior cobriu atualização DEV com
preservação de dados; não foi usada para instalar outra biblioteca ou recriar B49.

O ZIP no caminho original da pasta de fixtures já não foi encontrado nessa
consulta. A cópia curta em Download e `B49-modified.zip` local continuam com
5.352 bytes e SHA-256
`81f1f04a80669530ba9b3b1a8819f093646dd2ab3d2934dcb459ad59ef7d76e9`.
Produção permanece em `31 / 2.0-31`, com a data de atualização anterior. Os
checkpoints históricos de preservação continuam válidos para os momentos em que
foram feitos; a ausência atual do DEV impede afirmar retenção/acesso atuais ao
SQLite original DEV, B49 e demais catálogos privados. Não foi lido conteúdo pessoal
da produção para tentar suprir essa falta de evidência.

Estado mínimo salvo em `/tmp/minhaestante49c-physical/resume-package-state.json`;
cópia curta e motivos de encerramento em `d49-selection-copy.json` e
`dev-exit-reasons.json`. A Fase 4.9 permanece parcial, com as operações de anexos e
exportação já comprovadas e o ciclo D49/retorno ainda não executado.

### Esclarecimento do usuário: remoção manual do DEV

O usuário confirmou explicitamente: “Removi o MinhaEstante DEV”. A ausência do
pacote está esclarecida; o diagnóstico de localização do arquivo não será tratado
como explicação dessa remoção. Os códigos de encerramento registrados antes são
evidências separadas e não demonstram a causa da desinstalação manual.

O APK DEV existente continua idêntico ao artefato auditado nesta sessão, com
`31 / 2.0-31`, mesmo certificado e SHA-256. O ZIP sintético local também manteve
tamanho/hash. Não foi gerado outro APK nem realizada nova instalação.

Continuar a restauração desse ZIP em D49 numa nova instalação DEV é uma entrega
distinta da retomada da B49 existente pedida no roteiro. A autorização anterior
era de atualização preservando dados. Uma autorização específica para a nova
instalação e teste D49 não converterá essa prova em preservação/retorno à B49 e
à biblioteca original DEV anteriores; essa limitação permanecerá registrada.
Não foi afirmada perda definitiva nem retenção atual dos dados privados sem prova.

### Nova instalação autorizada e prova física de D49

O usuário autorizou explicitamente “Autorizar nova instalação DEV e teste D49”,
ciente de que essa prova não comprovaria a preservação da B49 anterior. O APK
existente foi novamente conferido por hash, `aapt` e `apksigner`: somente
`com.booknookapp.dev`, `31 / 2.0-31`, mesmo certificado e SHA-256 do artefato já
auditado. `adb install --no-streaming` retornou `Success`. Não houve novo build,
`cap sync`, alteração de versão/assinatura ou atualização de produção.

A consulta inicial da nova instalação encontrou somente o catálogo `original`,
vazio, com zero livros e geração 0. B49 e os demais catálogos DEV anteriores não
apareceram. Esse banco vazio recebeu um checkpoint próprio de seis arquivos;
ele não foi tratado como a biblioteca pessoal DEV anterior.

Pelas Configurações normais, o usuário selecionou manualmente
`Download/B49-para-D49-81f1f04a.zip`. A inspeção preliminar mostrou os quatro
livros sintéticos antes de criar o destino. O usuário também escolheu e autorizou
manualmente a pasta SAF `Download/MinhaEstante-D49-81f1f04a`. O fluxo criou um
catálogo novo vazio, aqui denominado **D49**:
`74aa94d2-1880-4200-9e3c-2519b3c4297d`.

A verificação integral nativa confirmou o SHA-256 e os 5.352 bytes do ZIP esperado.
O plano tinha quatro livros, uma capa, quatro mídias, zero posições, uma sessão e
um progresso, sem conflitos e sem operação anterior no destino. O único blocker
era `UNKNOWN_SPACE`; foram usados os consentimentos normais existentes para a
tentativa DEV limitada a 8 MiB/16 arquivos. Ownership, lease, verificações e limites
permaneceram ativos.

O botão normal executou a operação
`restore-55bae4d3-5652-466b-9d56-3da596d5c9aa`, que terminou **`RECONCILED`**.
A conferência real da aplicação retornou **`verified`** para recibo transacional,
catálogo/histórico, arquivos e capa. O destino contém um recibo SQLite de commit;
os quatro recibos de mídia estão `COMPLETED`. Não houve merge, replace, replay de
INSERTs, limpeza de journal/staging ou exclusão de arquivos.

O comparador existente `semanticInventory` / `compareInventories` retornou
**`equivalent`, sem diferenças**, entre o domínio restaurado D49 e o inventário
físico da B49 modificado capturado antes da remoção. Essa comparação inclui campos,
UUIDs, posse/modalidades/status, capa, mídias e histórico, normalizando somente as
identidades locais remapeadas. A evidência dos bytes de D49 veio dos recibos e do
readback nativo verificado, não de arquivos simulados. A prévia nativa de ativação
também aprovou integridade; a capa sintética foi decodificada pela WebView com
**96 × 128 pixels**. Não foi alegada inspeção visual humana da capa.

D49 foi ativado pelo diálogo normal das Configurações. A seleção durável passou a
`active: 74aa94d2-1880-4200-9e3c-2519b3c4297d`, `previous: original`, geração 1.
Após `force-stop` somente DEV e reabertura, bootstrap nativo, revisão, todas as
tabelas de domínio/recibo e o journal de mídia permaneceram idênticos. O digest do
catálogo restaurado e do SQLite reaberto, usando os mapeadores e o helper existentes,
coincidiu:
`10452d304da019479c85055e8451fc4738ea6012f4d66399b13b1be9fa110296`.

Nas telas normais de detalhes, Horizonte apresentou o EPUB de 1.281 bytes e MP3 de
41.700 bytes disponíveis. Aurora apresentou o PDF de 663 bytes e seu MP3 disponível;
o histórico mostrou a sessão deliberada e **3 / 20 páginas**, sem posição antiga.
Essas consultas não iniciaram leitura nem alteraram status ou posse.

Na conferência final, nenhum dos seis arquivos do checkpoint da nova instalação
desapareceu. O banco original DEV vazio manteve SHA-256; mudaram somente um arquivo
técnico de perfil e um de preferências WebView. O APK instalado coincide com o
artefato auditado. A cópia curta do ZIP fonte conservou SHA-256. Produção permaneceu
em `31 / 2.0-31`, com a data de atualização anterior. **D49 permanece ativa**; o banco
`original` desta instalação continua sendo o banco vazio criado agora.

Evidências exclusivamente sintéticas/metadados em `/tmp/minhaestante49d-physical/`:
`initial-catalogs.json`, `verified-plan-state.json`, `restored-state.json`,
`d49-semantic-verification.json`, `d49-persistence-verification.json`,
`d49-catalog-digest.json`, consultas de detalhes e `final-preservation.json`.
As capturas de estado leram o controlador já existente da UI e o SQLite nativo;
não foi acrescentado componente diagnóstico ao aplicativo.

O teste D49 autorizado está concluído no Android físico. Nesta retomada somente
este relatório foi alterado no repositório; as suítes Vitest/JVM históricas não
foram repetidas, pois não houve alteração funcional. `git diff --check` e a
verificação de whitespace do relatório passaram. Sem commit, push ou release.

O ciclo de dados **B49 modificado → ZIP v2 → D49 → ativação/reabertura** foi
comprovado, com D49 numa instalação nova. A Fase 4.9 permanece **parcial segundo os
critérios originais de continuidade**: não houve retorno à B49 nem à biblioteca
pessoal DEV anteriores após a remoção manual. Esses catálogos não foram recriados
para simular preservação, e a prova do novo banco vazio não substitui a prova dos
catálogos antigos. Nenhuma Fase 5.0 foi iniciada.
