# 5.1B — Lendo e leitor EPUB integrado

Implementação de 07/12/2026. Prioridade: Android DEV/homologação, com os gates
existentes. **Encerramento funcional aceito pelo usuário em 10/12/2026**, com base
nas evidências físicas registradas ao final. As menções a aceite pendente abaixo
são registros históricos anteriores a essa decisão; os limites de cobertura
continuam documentados, sem reabrir a fase na ausência de defeito concreto.
Após autorização específica em 07/12, o APK 5.1B foi gerado, auditado e
instalado como atualização da homologação. Instalação/abertura não comprovam os
cenários funcionais A–C; detalhes ao final.

O briefing confirma a validação do PDF 5.1A pelo usuário, inclusive a correção de
flicker. Essa é evidência da versão anterior; não substitui a conferência das
mudanças 5.1B no aparelho. O cache, zoom, renderer e política de acesso do PDF foram
preservados. Não foi repetida uma campanha de backup/restauração ou de PDF.

## Respostas A–L

| Pergunta | Resultado implementado e limite da evidência |
| --- | --- |
| A. Como funciona Lendo? | Entrada junto às abas de organização da Estante; tela com capa, título, autor, formato, posição/progresso, continuar, atualização manual e confirmação para parar. A seleção usa livros já cadastrados, incluindo registros sem posse. A Home reutiliza o carrossel para Continue lendo. Ambas consultam a mesma tabela/serviço. |
| B. Livro físico manual? | Sim, sem exigir anexo ou posse. O formato físico é oferecido conforme o cadastro. Página inicial é opcional; total bibliográfico positivo e inteiro pode ser ajustado. Atualizações rejeitam negativos, frações de página e posição superior ao total. Sem total, não há percentual. Áudio associado aceita segundos manuais, sem player fictício. |
| C. Abrir arquivo é independente? | Sim. PDF/EPUB salvam posição por anexo sem criar acompanhamento, sessão ou alterar o livro. Somente uma ação explícita inclui a obra em Lendo. |
| D. Botão do PDF mudou? | Sim. Acompanhar leitura fica na ficha, perto de Ler PDF/Ler EPUB. Foi retirado do diálogo PDF. Checkpoints do PDF atualizam o acompanhamento somente se o livro, formato e anexo coincidirem. |
| E. EPUB navega e personaliza? | Motor EPUB real, anterior/próximo, capítulos/sumário, fonte, entrelinha e temas claro/escuro/sépia. Aparência é persistida como preferência do leitor. Funciona com conteúdo local servido por interceptação privada, sem servidor de rede. Renderização e controles foram exercitados em Chrome desktop isolado; Android pendente. |
| F. CFI sobrevive à reabertura? | Modelo persiste CFI em reader_positions e o shell a valida contra o documento antes de retomar. Mudança de fonte/layout conserva a âncora confirmada, sem substituir a CFI apenas pelo início de uma tela repaginada. Caso exercitado com o motor real em desktop; SAF/WebView Android pendentes. |
| G. Card reflete progresso? | PDF usa página/total confirmados; EPUB mostra capítulo/posição salva. Não se gera percentual EPUB por quantidade de telas. O serviço admite percentual confiável, mas o motor nesta integração não o fornece. Físico/áudio usam valores manuais. Fechar o leitor atualiza os cards. |
| H. Parar preserva os dados? | Remove somente o vínculo corrente, após confirmação. Livro, arquivos, posições e histórico ficam. Atualizações manuais, troca de formato e encerramento registram eventos concluídos no histórico; não deixam sessão técnica ativa por semanas e não marcam o livro como Lido. |
| I. Bibliotecas são isoladas? | Serviço, transações e leitor ficam vinculados ao catálogo do processo. Livro é conferido por ID/UUID e arquivo por identidade/revisão. Troca de catálogo recusa ações tardias; o fence existente dura até drenar I/O e checkpoints. Cobertura desktop/doubles; prova física pendente. |
| J. Backup v2? | Campo opcional tracking em reading.json, com UUID do livro e ID lógico do anexo. O executor/transação/recibo existentes inserem o vínculo e remapeiam IDs. V2 anteriores continuam aceitos; um vínculo digital sem mídia incluída volta sem arquivo disponível, sem botão Continuar fictício. V1 permanece cadastro/capas e não exporta acompanhamento. A interface explica essa diferença. |
| K. Android físico validado? | APK 5.1B instalado como atualização, abertura com Status: ok, processo ativo e hash instalado conferidos. Nenhum cenário funcional A–C executado pelo agente. Compilação, desktop SQLite, testes JVM de regras e Chrome desktop não comprovam leitura WebView, SAF, migração/transações do plugin ou persistência no aparelho. |
| L. Limitações concretas? | EPUB protegido/encryption.xml não suportado, inclusive fontes ofuscadas declaradas por esse arquivo; conteúdo interativo/scripts/áudio/vídeo e links externos ficam desativados. Percentual EPUB não é inventado. Limites e temporários descritos abaixo. Sem leitor EPUB/Lendo anunciado no público/Web/PWA. Aceitação Android depende dos três cenários curtos do briefing. |

## Dados e compatibilidade

`ReadingTrackingService` é a única fonte da seção Lendo. `status_leitura` continua
informação catalográfica, não outro índice de pertencimento à seção. Acompanhar uma
releitura não apaga a marcação anterior de Lido, ano ou nota. Não se faz transição
silenciosa de status, nem se transforma um status Lendo legado em acompanhamento.

`reading_tracking` é a extensão aditiva mínima: ID, book_id único, formato,
attachment_id opcional, valor/total, capítulo e datas. FKs vinculam livro e anexo;
remoção de anexo põe somente o vínculo em null e preserva a decisão/histórico.
Consulta da seção não cria tabela nem migra biblioteca. A primeira inclusão
explícita cria a extensão idempotente dentro da transação existente; falha no commit
reverte DDL e dados. Não há backfill, rename, reset, mudança de user_version ou de
schema_migrations 1/2. Novos destinos isolados recebem a extensão pelo DDL gerado;
a comparação nativa aceita catálogos anteriores sem a tabela e confere sua estrutura
quando presente. A migração/extensão ainda precisa de prova nativa no Android.

PDF e EPUB gravam posição e progresso acompanhado na mesma transação serializada.
Atualização manual e fim/troca de acompanhamento usam eventos completed das
tabelas históricas existentes, sem tomar uma sessão manual independente. A
reconciliação reader_device/pages passa a tratar somente o legado 5.1A: os novos
leitores não criam segmentos ativos automaticamente. EPUB não usa páginas/telas
como progresso percentual.

No backup, tracking ausente/vazio não altera os fingerprints antigos. O catálogo
nativo também omite a tabela vazia do snapshot histórico. Novos vínculos entram no
digest do domínio/recibo e na verificação de destino vazio. A validação recusa
duplicidade por obra, referências entre livros, campos privados, valores e datas
inválidos. Não há outro executor ou journal. O ZIP padrão v1 segue inalterado;
selecionar uma categoria no fluxo existente gera v2, que também transporta o
acompanhamento físico. A observação foi adicionada às seis traduções da interface.
Compatibilidade significa que esta versão continua lendo v2 antigos; versões
antigas do aplicativo com validadores estritos podem recusar a extensão nova.

## Leitor EPUB e segurança

Avaliação: [epub.js](https://github.com/futurepress/epub.js) oferece CFI e API
publicada adequada à integração; [Foliate.js](https://github.com/johnfactotum/foliate-js)
é uma alternativa ativa, cujo upstream informa não ter API/release estável.
Foi escolhido epubjs **0.3.93**, fixado no lockfile, com DOMPurify **3.5.1**.
A versão npm do epubjs é de 2023, embora o upstream tenha alterações posteriores;
isso exige acompanhamento de manutenção, não uma promessa de atualizações frequentes.
O parser XML transitivo depreciado foi substituído por override fixo
`@xmldom/xmldom` **0.9.12**. Os avisos de licença acompanham o shell separado.

`NativeReaderAccess` extrai a mesma validação antes usada pelo PDF: identidade
lógica, SQLite somente leitura, catálogo, propriedade/recibo, formato, tamanho,
hash e lease do provider SAF. Não aceita URI/caminho livre do JavaScript. EPUB
copia incrementalmente para um arquivo privado novo, confere SHA/tamanho dos bytes
copiados e mantém a origem intacta.

O diálogo usa uma WebView nova, sem Capacitor/JavascriptInterface, sem acesso a
file/content URLs, armazenamento DOM ou rede. O shell confiável e os recursos do
livro usam uma origem virtual com nonce e allowlist por operação, atendida somente
por shouldInterceptRequest. Não há porta/servidor HTTP no app. Outros caminhos,
métodos e origens são recusados. Cada recurso é lido sob exclusão mútua e limitado
antes de devolver bytes; fechar aguarda esse I/O antes de soltar ZIP/descritor.

Conteúdo é sanitizado antes da inserção; iframes usam allow-same-origin sem
allow-scripts/popups, com CSP sem scripts no livro. Eventos inline, scripts,
frames, objetos e formulários são removidos. URLs externas não são autorizadas,
inclusive em CSS/imagens; links externos ficam sem href. O shell não recebe URIs
SAF ou caminhos privados. O processo principal consulta somente CFI/capítulo e
preferências por evaluateJavascript, sem expor uma interface nativa ao conteúdo.
Console do leitor é consumido sem registrar conteúdo pessoal.

Limites: ZIP 64 MiB; 2.048 entradas; 16 MiB por entrada; 128 MiB descompactados;
expansão até 200×; caminhos contidos, sem travessia/ambiguidades. Temporários
preexistentes não são apagados. Há orçamento de 128 MiB e até três temporários
retidos; excesso impede nova abertura. O arquivo criado por esta abertura é
liberado ao fechar. Morte do processo pode reter um temporário; esta fase não cria
uma limpeza geral de órfãos, journals ou anexos. O original nunca é reescrito.

## Arquivos

| Área | Arquivos principais |
| --- | --- |
| Domínio | `src/services/reader/ReadingTracking.ts`, `EpubReading.ts`, `epubAndroid.ts`, `trackingMessages.ts`; adaptação de `PdfReading.ts`/`android.ts`; `readingSessionRepository.ts` e snapshot Web em `databaseService.ts` |
| Interface | `ReadingFeatureGate.tsx`, `ReadingArea.tsx`, `EpubReaderAction.tsx`; entrada de retomada no `PdfReaderAction.tsx`; ficha, Estante, Home, App e seleção visual da navegação |
| Android | `NativeReaderAccess.kt`, `EpubArchivePolicy.kt`, `EpubReaderPlugin.kt`; adaptação pontual de `PdfReaderPlugin.kt`, registro na MainActivity, extensão opcional na comparação/snapshot nativos |
| Shell | `src/reader/epub/`, `vite.epub-reader.config.ts`; scripts existentes de homologação/DEV/restoretest; package.json/lock |
| Backup | contratos e validação opcionais, catálogo/serializer, planner e gravação na transação existente; nota de compatibilidade em BackupExportSection |
| Testes | novo `reading_tracking.test.ts`, adaptação de `pdf_reader.test.ts`, dois casos selecionados em `backup_v2_restore_execution.test.ts`, tipagem opcional do helper sintético; novo `EpubArchivePolicyTest.kt` |

Demais alterações locais anteriores foram preservadas. Sem commit/push,
publicação, alteração de versão/assinatura, pacote de produção, limpeza de dados,
exclusão de biblioteca/anexos ou uso de dados pessoais como fixture.

## Verificação executada

- `npm test -- src/__tests__/reading_tracking.test.ts src/__tests__/pdf_reader.test.ts --maxWorkers=2`:
  **10 aprovados**. SQLite real desktop e bridge simulada; abertura independente,
  unicidade, rollback da extensão aditiva, físico/áudio manual, reabertura, troca e
  parada preservando dados, CFI, revisão de anexo e recusa após troca de catálogo.
- `npm test -- src/__tests__/backup_v2_restore_execution.test.ts --maxWorkers=2 -t 5.1B`:
  **dois aprovados**, em SQLite desktop e snapshot Web; **44 testes históricos
  intencionalmente não executados**. Cobre contrato anterior, extensão opcional,
  remapeamento/restauração/reexportação e recuperação sem duplicação. Não é
  campanha física de backup nem prova de transação do plugin Android.
- `:app:testHomologationUnitTest`, filtrado por init script temporário para
  `EpubArchivePolicyTest` e `PdfPageRenderBudgetTest`: **sete aprovados**, sem
  falhas/ignorados. São regras puras JVM: caminhos/expansão EPUB e orçamento de
  renderização PDF; não executam Canvas, SAF, WebView ou SQLite nativo.
- `npm run lint` (`tsc --noEmit`) aprovado. Build Vite/PWA público em
  `/tmp/minhaestante-51b-public` aprovado. Build de homologação sem `--apk` passou
  durante a implementação. Na última conferência, TypeScript e os dois bundles
  foram preparados pelo mesmo script em `/tmp/minhaestante-homologation.3w97AV`;
  o processo recebeu SIGTERM ao iniciar Gradle. A compilação final Kotlin/Java
  foi concluída separadamente com esses mesmos assets: **BUILD SUCCESSFUL**.
  Sem `cap sync`, alteração de assets rastreados ou geração de pacote nessas
  verificações de implementação; o empacotamento autorizado posterior está abaixo.
- Auditoria dos bundles: controles/módulos Lendo e shell EPUB ausentes do público;
  presentes na homologação. Shell separado sem registro Capacitor e com licenças
  incluídas. Source set nativo continua restrito a DEV/restoreDebug/homologação.
- Motor EPUB real em Chrome desktop isolado, viewport confirmado **390 × 780**:
  navegação, mudança de fonte **110% → 170%**, entrelinha **1,6 → 1,8**, tema
  claro → sépia, abertura/fechamento de controles e reload conservaram a mesma
  âncora CFI. O ensaio identificou e corrigiu uma retomada prematura para o início
  e a deriva causada por repaginação. EPUB sintético com tentativas de script,
  evento inline e iframe terminou sem esses elementos/eventos, sem execução da
  tentativa e sem Capacitor no conteúdo; sandbox `allow-same-origin`, sem scripts.
  Não é Android e não comprova isolamento do WebView instalado no aparelho.
- `bash -n` nos três scripts alterados e `git diff --check` aprovados. As seis
  traduções possuem os 41 rótulos do acompanhamento. Avisos conhecidos de bundle
  grande e depreciações Gradle/API permanecem sem impedir os builds.

Evidências locais sem dados pessoais:
`/tmp/minhaestante-51b-tests-final.log`,
`/tmp/minhaestante-51b-backup-tests-final.log`,
`/tmp/minhaestante-51b-jvm-final.log`,
`/tmp/minhaestante-51b-lint-final.log`,
`/tmp/minhaestante-51b-final.log`,
`/tmp/minhaestante-51b-native-final.log`,
`/tmp/minhaestante-51b-public-final.log`,
`/tmp/minhaestante-51b-isolation.json` e
`/tmp/minhaestante-51b-browser/result-final.json`.

## Próxima validação autorizada

Preparado fora do repositório: `/tmp/minhaestante-51b-sintetico.epub`, dois capítulos,
seis entradas, **2.819 bytes**, CRC conferido, mimetype inicial sem compressão,
sem scripts/DRM/dados pessoais. SHA-256
`947e8c82aa901d4c0cfa891206056790211904e9409a646b319df8076ad45c53`.
Inventário em `/tmp/minhaestante-51b-fixture.json`. Após a instalação autorizada,
uma cópia foi disponibilizada em Downloads conforme registrado abaixo, sem
associação a livro ou importação pelo app.

Com a homologação 5.1B já instalada sob autorização específica, executar os
cenários curtos A–C do briefing com registros sintéticos: físico com
progresso/reabertura/parada; PDF sem acompanhamento e depois acompanhado, conferindo
posição/card e ausência de flicker; EPUB com capítulos, aparência, CFI, retomada
pelo card e persistência após reiniciar. Conferir o hash do original antes/depois.
A extensão SQLite deve ser exercitada somente pela inclusão explícita sintética,
sem campanha ou migração da biblioteca pessoal. **A fase não está aceita no Android
somente por compilação e ensaios desktop.**

## Geração e instalação autorizadas — 07/12/2026

O usuário pediu explicitamente gerar o APK e instalar no aparelho.
`bash scripts/build_android_homologation.sh --apk` concluiu com **BUILD SUCCESSFUL**,
usando assets independentes em `/tmp/minhaestante-homologation.WJAEOs`, sem cap sync
ou alteração dos assets rastreados. APK: pacote `com.booknookapp.homolog`, versão
**31 / 2.0-31**, **14.030.964 bytes**, SHA-256
`7b207547ae684a077f84ca66b18130a702070f8460d700919aa9a30901e61022`.

Assinatura verificada e igual à do APK relido da homologação anteriormente
instalada. Auditoria confirmou módulos Lendo, leitor EPUB nativo/shell separado
com licenças e PDF/orçamento de renderização; depuração nativa/WebView desativada,
sem servidor externo, MANAGE_EXTERNAL_STORAGE ou arquivos de dados nos assets.
Versão e configuração de assinatura permaneceram inalteradas.

`adb install --no-streaming -r` retornou **Success**. Abertura explícita da
MainActivity: **Status: ok**, processo ativo. O APK relido após a atualização tem
o mesmo hash do auditado. A data original de instalação da homologação permaneceu
igual; versão e datas de instalação/atualização de `com.booknookapp` permaneceram
iguais às anteriores. Essas verificações não consultaram bancos ou arquivos
pessoais. Não houve uninstall, limpeza, associação de anexo, importação,
restauração ou troca de biblioteca.

O EPUB sintético foi copiado para a pasta nova
`Download/MinhaEstante-5-1B-e09f3c78/minhaestante-51b-sintetico.epub`, com SHA-256
conferido no aparelho. Nenhum arquivo preexistente foi sobrescrito e nenhum livro
foi criado/alterado pelo agente. A cópia permite seleção normal pelo SAF; não
comprova que o leitor EPUB já foi exercitado no Android.

Os cenários funcionais A–C e a prova de persistência/transações nativas continuam
pendentes. Não foi feita nova campanha de backup/PDF, geração de AAB, publicação,
alteração de produção, commit ou push. Evidências sem serial/conteúdo pessoal:
`/tmp/minhaestante-51b-install-build.log`,
`/tmp/minhaestante-51b-install-audit.json`,
`/tmp/minhaestante-51b-install-before.json`,
`/tmp/minhaestante-51b-install-outcome.json` e
`/tmp/minhaestante-51b-device-fixture.json`.

## Retomada da validação — 09/12/2026

O usuário confirmou que ainda não executou os cenários funcionais e pediu continuar
a validação no aparelho. O ADB respondeu normalmente fora do sandbox, mas não
encontrou dispositivos conectados. **Nenhum cenário A–C foi executado nesta
retomada; a aceitação Android continua pendente.** O registro de instalação de
07/12 acima é histórico, sem nova conferência do pacote instalado nesta sessão.

A preparação encontrou e corrigiu dois bloqueios pequenos do estado local atual:

- O validador compartilhado de manifesto havia perdido o diagnóstico v2 para
  `backupVersion` ausente e apontava erros de versão para `formatVersion`.
  `backupV2/validation.ts` conserva a recusa e restaura código/campo anteriores;
  `backup_v2_contracts.test.ts` também confere o campo do erro.
- `BackupV2ExportPlugin.kt` usava `!in` com `ConcurrentHashMap`, recusado pelo
  compilador Kotlin. A consulta usa `containsKey` explicitamente, preservando a
  intenção de verificar a operação pelo ID, sem mudar os prazos ou gates.

O teste JVM `RestoreReceiptPolicyTest.kt` ainda esperava rejeitar v3, embora o
backup híbrido já implementado no workspace use essa versão. O teste agora inclui
v3 entre as versões aceitas com recibo correspondente e continua recusando
versões divergentes entre journal/recibo e a versão não suportada 4. A política
funcional de recibos não foi alterada. Demais alterações locais foram preservadas.

Verificação final:

- `npm test -- --maxWorkers=4`: **1.196 aprovados em 60 arquivos**. A primeira
  execução tinha uma falha de diagnóstico do manifesto; a repetição completa
  após a correção passou. Inclui SQLite desktop/doubles, sem prova Android.
- Testes dirigidos de PDF/acompanhamento: **10 aprovados**. Contratos v2 e backup
  híbrido: **114 aprovados** após a correção.
- `npm run lint` aprovado após a alteração TypeScript.
- Builds Vite/PWA público e de homologação, mais shell EPUB separado, aprovados
  em `/tmp`. Leitores `PdfReader`/`EpubReader` ausentes dos assets JS públicos e
  presentes na homologação; shell e avisos de licença presentes no pacote de
  assets separado. Sem execução de `cap sync` ou regeneração de assets rastreados.
- `compileHomologationKotlin` e `compileHomologationJavaWithJavac` aprovados após
  a correção do mapa. `:app:testHomologationUnitTest`: **156 aprovados, quatro
  ignorados, zero falhas** na execução final. São testes JVM, sem SAF, WebView ou
  transações do plugin SQLite no aparelho.
- `git diff --check` aprovado. Avisos de tamanho de bundle, SDK e depreciações
  Gradle continuam presentes, sem impedir os builds finais.

Para prosseguir, conectar o Android por USB com depuração autorizada e conferir
a homologação antes de usar somente registros sintéticos:

| Cenário | Ação e resultado a conferir no aparelho |
| --- | --- |
| A — físico | Incluir explicitamente em Lendo, atualizar página/total, reiniciar e conferir persistência; parar com confirmação e conferir livro/histórico preservados. |
| B — PDF | Abrir sem acompanhamento e conferir somente posição; depois acompanhar explicitamente, navegar e reabrir pelo card, conferindo posição/progresso e ausência de flicker. |
| C — EPUB | Abrir, navegar capítulos, mudar fonte/entrelinha/tema, acompanhar e retomar pelo card; reiniciar e conferir CFI/aparência, além do hash do original antes/depois. |

Nenhum APK/AAB foi gerado ou instalado nesta retomada. Sem consulta ou alteração
de dados pessoais, importação, restauração, troca de biblioteca, limpeza, mudança
de versão/assinatura, commit ou push. As correções desta sessão não foram instaladas.

Logs locais: `/tmp/minhaestante-51b-continuacao-tests-final.log`,
`/tmp/minhaestante-51b-continuacao-reader-tests.log`,
`/tmp/minhaestante-51b-continuacao-contracts.log`,
`/tmp/minhaestante-51b-continuacao-lint.log`,
`/tmp/minhaestante-51b-continuacao-public.log`,
`/tmp/minhaestante-51b-continuacao-homologation-final.log`,
`/tmp/minhaestante-51b-continuacao-native.log` e
`/tmp/minhaestante-51b-continuacao-jvm-final.log`.

## Atualização instalada por solicitação explícita — 09/12/2026

Após conectar o smartphone, o usuário pediu instalar o APK. O script
`build_android_homologation.sh --apk` concluiu com **BUILD SUCCESSFUL**, incluindo
TypeScript, bundles da aplicação/shell EPUB e empacotamento Android. Assets
independentes em `/tmp/minhaestante-homologation.Nz6zKa`, sem `cap sync`.

APK `com.booknookapp.homolog`, versão **31 / 2.0-31**, **14.074.971 bytes**,
SHA-256 `ffdf667bb5b89ca3d04e03a13b648636022a76fcb89cd19f73b22764ee9b5d70`.
Assinatura verificada e igual à do APK relido da homologação instalada antes da
atualização. Auditoria confirmou leitores PDF/EPUB, orçamento PDF e shell EPUB
com licenças, depuração nativa/WebView desativada, ausência de servidor externo,
`MANAGE_EXTERNAL_STORAGE` e arquivos de dados nos assets.

`adb install --no-streaming -r` retornou **Success**. O APK relido após a instalação
tem o mesmo SHA-256 do auditado. Abertura da MainActivity com **Status: ok** e
processo ativo. A data original de instalação da homologação foi preservada;
versão e datas de instalação/atualização de `com.booknookapp` permaneceram iguais.
As correções da preparação de 09/12 acima agora estão incluídas no APK instalado.

Nenhum cenário funcional A–C foi executado nesta instalação. Abertura do app não
comprova persistência, transações SQLite nativas, SAF ou leitura WebView. Não houve
consulta a bancos/arquivos pessoais, limpeza, uninstall, importação, restauração,
troca de biblioteca, alteração de versão/assinatura, geração de AAB, commit ou push.
As suítes da preparação acima não foram repetidas, pois não houve nova alteração
funcional entre a verificação e o empacotamento.

Evidências locais sem serial/conteúdo pessoal:
`/tmp/minhaestante-51b-install-09-build.log`,
`/tmp/minhaestante-51b-install-09/before.json`,
`/tmp/minhaestante-51b-install-09/audit.json`,
`/tmp/minhaestante-51b-install-09/after.json` e
`/tmp/minhaestante-51b-install-09/outcome.json`.

## Continuação no aparelho — 10/12/2026

Retomada pelo pedido “continuar o trabalho”. ADB conectado; os testes usaram
somente os três registros sintéticos já visíveis na homologação: físico, PDF e
EPUB, todos com status Quero Ler e sem posse. Os acompanhamentos já existiam ao
iniciar esta sessão. Não se atribui a esta execução a criação inicial da extensão
`reading_tracking`, nem se presume quem executou os testes anteriores.

Pacote observado: `com.booknookapp.homolog`, versão **31 / 2.0-31**, instalação
original em 01/12 e última atualização em 09/12. APK relido: **14.060.421 bytes**,
SHA-256 `e1daf4d12c6ede4e788006f285a4b397fb01a8266c5901ab40ecd145ac8606e7`.
Esse hash difere do registro anterior; sua causa não foi estabelecida. Para
delimitar a evidência, foram reconstruídos os bundles de homologação e do shell
EPUB em `/tmp`, sem empacotamento: **51/51 arquivos Web e 4/4 arquivos do shell
idênticos, byte a byte, aos contidos no APK instalado**. Isso vincula a interface e
o shell ao código atual; não é uma comparação do bytecode Kotlin/Java com fontes.
Não houve nova geração ou instalação de APK/AAB.

| Cenário | Resultado observado nesta sessão |
| --- | --- |
| A — físico | Progresso atualizado de 25/200 para 40/200, card em 20%. Após encerramento confirmado do processo e abertura COLD, 40/200 permaneceu. Parada pela confirmação normal conservou cadastro, capa, formato físico, posse desmarcada, status Quero Ler e evento histórico concluído em 40/200. Novo acompanhamento foi incluído explicitamente em 40/200; também permaneceu após outra abertura COLD. |
| B — PDF | Acompanhamento sintético anterior encerrado com confirmação, preservando posição 5 e registrando evento histórico. Abrir sem acompanhamento e avançar até 6 mudou a última posição para 6; a ficha continuou oferecendo Acompanhar leitura. Após inclusão explícita, avançar até 7 atualizou posição e card para 7/12, 58,3%. Abertura COLD conservou o card; Continuar leitura retomou a página 7. |
| C — EPUB | Continuar leitura retomou o capítulo 2 em trecho intermediário. Fonte e entrelinha foram alteradas, o sumário navegou ao capítulo 1, o tema mudou de escuro para sépia e o botão de avanço chegou ao parágrafo 4. Após fechar normalmente, encerrar o processo e reabrir pelo card, o mesmo trecho e aparência permaneceram. O capítulo no card acompanhou a navegação. A inclusão inicial do EPUB em Lendo não foi repetida nesta sessão. |

As verificações ocorreram pelos controles normais do APK no Android físico, com
SAF/leitores/SQLite do aplicativo, sem bridge simulada ou escrita SQL externa.
Para os ensaios de persistência, o leitor foi fechado e sua gravação concluída
antes de encerrar o processo; não se apresenta isso como interrupção concorrente
durante commit. A primeira tentativa de `am kill` do ensaio físico manteve o
processo vivo; essa tentativa foi descartada como prova de reinício. A repetição
com processo encerrado e lançamento `COLD` forneceu a evidência registrada acima.

**Limites restantes:** criação/rollback da extensão aditiva em catálogo Android
anterior sem a tabela; interrupções durante escrita e concorrência; comparação
independente da CFI exata e dos hashes do original antes/depois; inclusão explícita
inicial do EPUB; isolamento na troca de catálogo. A retomada EPUB foi conferida
visualmente por capítulo/trecho, sem extrair banco privado. As capturas PDF
mostraram conteúdo renderizado; um vídeo sintético de seis segundos foi guardado,
mas não analisado quadro a quadro. Não se declara uma nova comprovação contínua
de ausência de flicker. Esses limites impedem aceitar integralmente a fase.

Estado final: três livros sintéticos preservados e acompanhados; físico 40/200,
PDF 7/12 e EPUB no capítulo 1 com posição salva. Tema EPUB sépia, fonte/entrelinha
alteradas pelo ensaio; eventos de atualização/parada sintéticos preservados.
Homologação deixada na seção Lendo, sem leitor aberto. Nenhum cadastro pessoal foi
aberto ou alterado; sem restauração, importação, troca de biblioteca, limpeza,
exclusão de anexos, alteração de versão/assinatura, commit ou push.

Somente este relatório, o contexto e a arquitetura foram editados nesta sessão.
Builds Vite de homologação e shell aprovados; `git diff --check` aprovado.
Sem mudança funcional, as suítes Vitest/JVM, lint, build público, sync e compilação
Android anteriormente aprovados não foram repetidos e não contam como testes
executados nesta continuação.

Evidências sintéticas locais em `/tmp/minhaestante-51b-*.png` e
`/tmp/minhaestante-51b-pdf-stability.mp4`; comparação dos bundles em
`/tmp/minhaestante-51b-resume-build-comparison.json`; logs em
`/tmp/minhaestante-51b-resume-app-build.log` e
`/tmp/minhaestante-51b-resume-shell-build.log`. Não adicionadas ao repositório.

## Complemento físico após retorno do usuário — 10/12/2026

O usuário informou não ter encontrado problemas e pediu continuar. O complemento
usou os mesmos registros sintéticos e a instalação existente. Sem código novo,
build, empacotamento, instalação, restauração ou troca de catálogo.

### EPUB: decisão explícita, CFI e integridade

- A ficha exibiu a posição persistida `epubcfi(/6/2!/4/10/1:0)` antes do ensaio.
  Após parar o acompanhamento com confirmação, abrir o EPUB sem acompanhar,
  aumentar a fonte e fechar normalmente, a ficha mostrou **a mesma CFI exata**,
  com data atualizada. A obra continuou sem acompanhamento, com posse e status
  preservados; a abertura não acrescentou evento ao histórico. O evento de parada
  anterior e o histórico sintético preexistente permaneceram.
- A inclusão explícita foi exercitada na ficha: seleção
  `EPUB · sintetico.epub`, confirmação em Salvar e leitura acompanhada. A navegação
  ao capítulo 2 atualizou o acompanhamento sem inventar percentual.
- Com o EPUB ainda aberto, após a janela de checkpoint, o processo foi encerrado
  por `am force-stop`, sem fechamento normal do leitor. `pidof` confirmou ausência
  de processo; o lançamento seguinte foi `COLD`. O card conservou o capítulo 2 e
  Continuar leitura abriu esse capítulo com a aparência salva. A ficha posteriormente
  exibiu `epubcfi(/6/4!/4/2/1:0)`. A fonte foi retornada ao ajuste anterior do ensaio;
  tema sépia e entrelinha foram conservados.
- **Integridade confirmada antes e depois** pelo botão Verificar arquivo do mesmo
  anexo. O fluxo existente recalcula tamanho/SHA-256 pelo provider nativo e compara
  com os metadados registrados, sem atualizar o hash esperado. Não é uma medição
  externa independente do arquivo nem prova sobre todos os anexos. O áudio
  sintético coexistente permaneceu vinculado, sem ser aberto ou substituído.

O encerramento forçado pode reter um temporário EPUB conforme a política já
documentada. Não houve limpeza de cache ou de órfãos; nova abertura após essa
interrupção funcionou. Não se afirma que o cache privado foi inventariado.

### PDF: interrupção e observação de renderização

O PDF sintético foi retomado em 7/12, recebeu dois incrementos de zoom, navegação
para 8 e dois decrementos de zoom. Após a janela de checkpoint, o processo foi
encerrado com o leitor aberto. Abertura `COLD` conservou **8/12, 66,7%**, e Continuar
leitura abriu a página 8. O leitor foi fechado normalmente ao terminar.

A gravação anterior estática foi decodificada em Chrome temporário isolado: duração
informada de 8,77 s e três quadros entregues ao callback. A nova gravação durante
zoom/navegação informou 21,59 s, com **136 quadros analisados** e oito apresentações
intermediárias não entregues ao callback. Vídeo Android é a fonte; Chrome serviu
somente para decodificar a gravação, não para simular o renderer do aparelho.

As amostras não mostraram o ciclo persistente de expulsão/re-renderização em repouso.
Houve uma transição branca breve ao entrar na página 8 ainda não renderizada:
quadros em aproximadamente 5,144 e 5,161 s; o quadro em 5,15 s foi inspecionado.
Essa observação **não equivale a ausência absoluta de flicker**, análise de todos os
quadros ou campanha com documentos reais e diferentes pressões de memória.

### Estado e limites atuais

Home sem leitor aberto; físico 40/200, PDF 8/12 e EPUB capítulo 2, todos sintéticos
e acompanhados. Os eventos de parada do ensaio foram preservados. A inclusão EPUB,
a comparação da CFI na ficha, a integridade nativa antes/depois e a recuperação
após encerramento com os dois leitores abertos deixam de ser pendências integrais.
O encerramento ocorreu depois da janela de checkpoint, **não durante um commit
conhecido**; concorrência, rollback/criação da extensão em catálogo Android anterior
sem `reading_tracking` e isolamento durante troca de biblioteca permanecem pendentes.
Hash externo independente e campanha ampla de renderização também não foram feitos.
Aceitação integral da fase continua pendente desses limites; nenhuma nova falha
funcional persistente foi identificada neste complemento.

Somente relatório/contexto/arquitetura alterados; `git diff --check` aprovado.
Vitest/JVM, lint, builds e sync não foram repetidos sem mudança funcional.
Capturas sintéticas em `/tmp/minhaestante-51b-epub2-*.png` e
`/tmp/minhaestante-51b-pdf2-*.png`; vídeo em
`/tmp/minhaestante-51b-pdf-zoom-stability.mp4`; análise em
`/tmp/minhaestante-51b-video-zoom-check-result.json`; quadro inspecionado em
`/tmp/minhaestante-51b-video-peak.png`. Nenhum desses artefatos foi adicionado ao
repositório. Sem limpeza, alteração de versão/assinatura, commit ou push.
