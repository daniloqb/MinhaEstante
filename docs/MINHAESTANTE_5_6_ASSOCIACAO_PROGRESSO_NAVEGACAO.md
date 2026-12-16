# MinhaEstante 2.0 — Fase 5.6

Implementação local na branch `feature/posse-independente`, iniciada com workspace
limpo em 16/12/2026. A entrega inicial foi preparada sem APK/instalação ou mudança
de versão. Em seguida, o usuário solicitou instalar o APK e preparar a geração do
AAB como versão 33: a homologação foi atualizada para **33 / 2.0-33**, conforme
adendo ao final. Sem nova assinatura, publicação, commit/push ou arquivos pessoais.
O briefing citava 2.0-33, mas o Gradle e os dois apps consultados ainda estavam na
32; a nova configuração segue a solicitação atual. O histórico da Play Console
não foi consultado.

## Respostas A–O

| Item | Resultado |
|---|---|
| A — Causa do bloqueio | Falhas deixavam journal em `RECOVERY_REQUIRED`/`CREATING` ou `LINKING`. A UI só oferecia `recover()`, que repetia leitura/verificação/associação; um arquivo inválido falhava novamente. Abortar sinalizava a cópia, mas não encerrava seu recibo. Cópias `FILE_READY` sem intenção de vínculo também ficavam retidas fora da recuperação visível. |
| B — Botão | “Rever operação pendente” foi substituído por “Cancelar operação”, ligado a `cancelPending()`, sem replay da importação. A tradução foi atualizada nos seis idiomas. |
| C — Cancelamento real | Sim, nas verificações técnicas: identifica operação/livro/UUID/modalidade, consulta SQLite, encerra o recibo como `DISCARDED`, atualiza a ficha e permite outra seleção. AbortSignal continua ativo durante a cópia; streams nativos registrados recebem close fora da UI. Um retorno tardio não chega ao coordenador de associação. A confirmação de substituição também encerra a cópia ao cancelar. |
| D — Segurança dos anexos | O coordenador serializa por slot e reconsulta referências. Um commit já persistido é reconciliado, não desfeito. Cópia sem vínculo só admite exclusão de seu URI exato registrado no journal. Bytes de `LINKING`, duplicatas compartilhadas, recibos concluídos e criações sem URI comprovado são preservados. A origem nunca é excluída. |
| E — Rodapé EPUB | Exibe `Localização atual/total · percentual`, dentro do mesmo overlay. Enquanto prepara: “Calculando progresso…”. Índice sem medida válida: “Progresso indisponível”, mantendo CFI/leitura. |
| F — Cálculo e armazenamento | epub.js **0.3.93**: `generate(1600)`, `locationFromCfi`, `percentageFromCfi`; posição apresentada começa em 1, fração do motor é convertida para 0–100. Índice em memória por abertura; CFI em `reader_positions`; percentual em `reading_tracking.current_value`, total 100. Sem páginas EPUB inventadas, tabela ou migração nova. |
| G — Barra no acompanhamento | A barra existente recebe o percentual persistido. O card EPUB mostra percentual localizado, sem duplicar um valor bruto `/100`. Home e Lendo reutilizam o mesmo serviço. |
| H — Persistência | CFI e tracking são gravados na transação existente. Reabertura de SQLite desktop comprovou os valores; Chrome comprovou retomada da mesma CFI e percentual. Um checkpoint sem índice pronto preserva o último percentual calculado. Dados antigos só com CFI são enriquecidos na próxima abertura do EPUB disponível, sem descartar a âncora. Não há acompanhamento/status automático. |
| I — Ir para PDF | Implementado no indicador atual (`página / total · Ir para`), sem ampliar o conjunto de botões. Diálogo numérico valida 1–total e usa `go()` existente. Cancelar não navega; renderer, zoom/cache e checkpoints não são reconstruídos. Compilado e validação pura JVM aprovada; interação visual nativa pendente. |
| J — Ir para EPUB | Implementado por percentual 0–100, via `cfiFromPercentage()` e `rendition.display()`. Desabilitado durante indexação/indisponibilidade; não bloqueia anterior/próximo/sumário. Pode ser aproximado pela localização/trecho visual confirmado pelo motor. |
| K — Imersão | Barras escuras translúcidas e viewport integral preservados. Auto-hide continua 3,5 s. O diálogo fixa a visibilidade independentemente de pointer/key release e retoma o prazo ao fechar. Chrome e testes de timer aprovados; aparência/gestos Android pendentes. |
| L — Arquivos | Inventário abaixo. |
| M — Testes | Verificações e resultados abaixo. São testes desktop/JVM/Chrome, não SAF/SQLite/WebView físicos. |
| N — Homologação física | Cenários A–E abaixo. Instalação posterior autorizada e verificada no adendo; os cenários funcionais não foram executados. |
| O — Limitações | Índice não é cacheado entre aberturas; resíduos sem prova ou sem permissão de exclusão são retidos. I/O de um provedor que ignore fechamento/cancelamento não pode ter seus locks quebrados à força. Ambiguidade de commit/ownership continua bloqueando a tentativa até poder ser provada, protegendo os dados. |

## Garantias de associação

O bootstrap deixa de repetir cópias/metadados de fontes com falha; continua a
reconciliar intenções `LINKING` existentes. Operações incompletas com identidade
pertencente à obra aparecem como canceláveis após reabrir o aplicativo. O journal
existente é a única fonte persistente da tentativa; não foi criado journal paralelo.
Os novos imports do catálogo original passam a persistir também livro/UUID no
codec v3 já existente, continuando a ler os codecs v1/v2.

A ordem é abortar/drenar trabalho ativo, recusar publicação tardia, consultar
SQLite e encerrar somente a tentativa identificada. Cancelamento repetido não
repete exclusão. No catálogo Android isolado, a autoridade nativa ainda confere
origem, catálogo e ausência de referências antes de permitir cancelamento.
Nenhuma associação confirmada é substituída antes da transação existente.

`DISCARDED` é persistido antes da limpeza opcional. Falha de exclusão deixa um
resíduo técnico comprovado, sem voltar a bloquear novas associações. Não há
varredura nem limpeza global. Uma criação interrompida antes de registrar o URI
fica retida mesmo que haja um nome aparentemente compatível. OPFS mantém seus
bytes porque a implementação atual não oferece autoridade de exclusão e pode
compartilhar tokens entre cópias idênticas. O cancelamento nesse caso invalida só
o recibo da tentativa, protegendo a cópia confirmada.

Não há timeout de tamanho/duração. Leituras/escritas nativas abertas pelo motor
são registradas por operação; o pedido de cancelamento marca a flag e tenta
fechá-las em executor separado, mantendo o fence até o escritor terminar.
Operações de metadados do sistema/provedor que não respondam a cancelamento ou
close continuam dependendo do retorno do provedor; o app não simula sucesso nem
solta um lock de escrita ainda ativo.

## Progresso e acompanhamento

As APIs foram conferidas nos fontes/tipos instalados e no
[código da versão 0.3.93 do epub.js](https://github.com/futurepress/epub.js/blob/v0.3.93/src/locations.js).
A geração começa depois da primeira página, pela fila assíncrona de seções do
motor. Não é repetida a cada navegação, mudança de fonte ou checkpoint. A fila
processa seções e descarrega seus documentos; não há cópia adicional do EPUB no
SQLite/localStorage. O índice é descartado com o shell e, portanto, não pode ser
reutilizado por outro arquivo/revisão. Não foi adicionado cache persistente nesta
fase: o percentual de acompanhamento já fica disponível sem abrir o leitor de
novo ao visitar Lendo/ficha/Home.

O modelo atual de PDF/EPUB registra **posição visitada**, não máximo histórico.
Assim, voltar reduz o percentual atual também no EPUB, conforme a regra existente;
sessões históricas permanecem intactas. Não foi introduzida uma regra de maior
avanço. `reading_sessions`/`reading_progress` continuam registrando eventos pelas
ações explícitas existentes (trocar/parar acompanhamento). Abrir/fechar/ir para
não inicia acompanhamento, não muda status nem marca livro como Lido.

Sem índice pronto, o checkpoint ainda salva CFI/capítulo e mantém o último
percentual confiável do acompanhamento. A próxima medida válida atualiza a mesma
linha. Um acompanhamento novo baseado somente em CFI antiga passa a ter percentual
na próxima abertura do arquivo; não há varredura automática da biblioteca. Backup
utiliza os campos portáteis já existentes, sem novo formato ou campanha de backup.

## Verificações

- **210 testes JavaScript aprovados em oito arquivos**, via `npm test --`:
  `digital_attachments_ui`, `digital_attachment_coordinator`, `reading_tracking`,
  `reader_refinement`, `epub_progress_navigation`, `opfs_storage`,
  `android_managed_storage`, `pdf_reader` em `src/__tests__`.
  Cobrem falhas EPUB/PDF/áudio sintéticas, permissões/espaço/cópia simuladas,
  cancelamento repetido/reabertura, callback tardio, rollback de substituição,
  commit sem acknowledgement, OPFS com bytes deduplicados, percentuais/CFIs,
  transação real de SQLite desktop, diálogo/timer e validação de navegação.
- **42 testes JVM aprovados**, zero falhas/ignorados: `DigitalStorageCoreTest`
  (**36**), `ReaderOverlayTimerTest` (**4**), `ReaderNavigationTest` (**2**).
  Incluem fechamento de stream sintético bloqueado, descarte após erro,
  reinicialização do journal, ausência de exclusão de bytes vinculados/incertos,
  retenção explícita, idempotência, pin do diálogo e intervalo PDF.
- `npm run lint` / TypeScript: aprovado. Nenhuma alteração de esquema/migração;
  a nova atualização de tracking durante indexação tem cinco parâmetros
  posicionais conferidos por SQLite desktop e rollback transacional.
- Builds Vite/PWA **público**, aplicação **homologação** e **shell EPUB**: aprovados.
  Assets separados em `/tmp/minhaestante-56-public` e
  `/tmp/minhaestante-56-final-assets`. Avisos existentes de chunks/importações
  grandes/deprecações persistem. O script `npm run build` não foi usado porque
  executa `cap sync` com falha mascarável; TypeScript/Vite e compilação nativa
  foram executados separadamente, sem sincronizar assets do aplicativo instalado.
- `:app:compileHomologationKotlin`, `:app:compileHomologationJavaWithJavac` e
  `:app:testHomologationUnitTest` com filtro dirigido em init script: **BUILD
  SUCCESSFUL**, usando Gradle 8.14.3 offline e Java 21. Sem tarefas assemble/bundle,
  APK, instalação ou testes instrumentados. A primeira execução restrita não
  carregou a biblioteca nativa do Gradle; repetição com acesso ao cache existente
  concluiu as verificações.
- **Chrome headless isolado, EPUB exclusivamente sintético**, viewport 390 × 844:
  índice calculado (46 localizações), rodapé e navegação 50% aproximada,
  rejeição de 101%, Cancelar sem navegação, diálogo visível após 3,8 s,
  CFI exata após fonte 140%, mudança efetiva Um → Dois pelo sumário,
  recarga com mesma CFI/percentual e auto-hide sem reserva de viewport.
  Captura do diálogo inspecionada. Nenhuma bridge Android/SAF foi simulada como
  se fosse prova física. Um seletor inicial do ensaio usava href presumido;
  foi corrigido para a opção real do sumário e o cenário final passou.
- `git diff --check`: aprovado.

Evidências locais, fora do repositório:
`/tmp/minhaestante-56-{tests,lint,build,app-final,public,jvm-final,browser-final}.log`;
`/tmp/minhaestante-56-browser/{result.json,reader.png}`. Fixtures, perfis Chrome,
assets compilados e logs não foram adicionados ao repositório.

## Homologação Android pendente

A atualização autorizada descrita no adendo foi instalada, sem ensaio com
biblioteca pessoal. Para a homologação funcional, usar somente obras/arquivos sintéticos:

1. **A — Associação:** EPUB/PDF/áudio inválidos; falhas de cópia/permissão/espaço;
   cancelar duas vezes; associar válido sem reiniciar. Repetir substituindo anexo
   existente e após interrupção/reabertura, conferindo a preservação do anterior.
2. **B — EPUB:** indexação sem bloquear leitura, rodapé, CFI/percentual após navegação,
   capítulos, aparência, saída/reabertura e reinício do app. Conferir barra/card em
   Lendo, ficha/Home e sessões explícitas. Ensaiar EPUB grande e índice indisponível.
3. **C — PDF:** diálogo, número válido/inválido, Cancelar, retomada, zoom/cache/gestos.
4. **D — EPUB:** percentual válido/inválido, extremos 0/100, CFI e retomada aproximada.
5. **E — Imersão:** diálogos/teclado, controles translúcidos, 3,5 s após fechamento,
   seleção/links, ausência de faixas, recortes e barras do sistema no WebView real.

JVM não comprova I/O SAF, transações nativas concorrentes ou gesto/renderização
Android. SQLite desktop não comprova `@capacitor-community/sqlite` no dispositivo.
A homologação anterior de outras fases não é atribuída a estas alterações.

## Arquivos alterados

- `android/app/build.gradle` (versionCode 33 / versionName 2.0-33, por solicitação posterior)
- `android/app/src/backup/java/com/booknookapp/CurrentLibraryCatalog.kt`
- `android/app/src/backup/java/com/booknookapp/EpubReaderPlugin.kt`
- `android/app/src/backup/java/com/booknookapp/LibraryActivationPlugin.kt`
- `android/app/src/backup/java/com/booknookapp/PdfReaderPlugin.kt`
- `android/app/src/backup/java/com/booknookapp/ReaderNavigation.kt`
- `android/app/src/backup/java/com/booknookapp/ReaderOverlayTimer.kt`
- `android/app/src/main/java/com/booknookapp/DigitalLibraryStoragePlugin.kt`
- `android/app/src/main/java/com/booknookapp/DigitalStorageCore.kt`
- `android/app/src/test/java/com/booknookapp/DigitalStorageCoreTest.kt`
- `android/app/src/test/java/com/booknookapp/ReaderNavigationTest.kt`
- `android/app/src/test/java/com/booknookapp/ReaderOverlayTimerTest.kt`
- `docs/MINHAESTANTE_2_0_ARCHITECTURE.md`
- `docs/MINHAESTANTE_2_0_CONTEXT.md`
- `docs/MINHAESTANTE_5_6_ASSOCIACAO_PROGRESSO_NAVEGACAO.md`
- `src/__tests__/digital_attachments_ui.test.tsx`
- `src/__tests__/epub_progress_navigation.test.ts`
- `src/__tests__/opfs_storage.test.ts`
- `src/__tests__/reading_tracking.test.ts`
- `src/components/DigitalAttachmentsSection.tsx`
- `src/components/EpubReaderAction.tsx`
- `src/components/PdfReaderAction.tsx`
- `src/components/ReadingArea.tsx`
- `src/i18n/translations.ts`
- `src/reader/epub/index.html`
- `src/reader/epub/main.ts`
- `src/reader/epub/overlay.ts`
- `src/reader/epub/progress.ts`
- `src/reader/epub/reader.css`
- `src/services/reader/ReadingTracking.ts`
- `src/services/reader/navigationMessages.ts`
- `src/services/storage/digital/DigitalAttachmentCoordinator.ts`
- `src/services/storage/digital/android/AndroidSafStorageProvider.ts`
- `src/services/storage/digital/android/bridge.ts`
- `src/services/storage/digital/attachmentsPresentation.ts`
- `src/services/storage/digital/composeDigitalLibrary.ts`
- `src/services/storage/digital/operations.ts`
- `src/services/storage/digital/web/WebOpfsStorageProvider.ts`

## Instalação autorizada e preparação da versão 33 — 16/12/2026

O usuário solicitou: “instale o .apk e depois deixe pronto para eu gerar o .aab
para o google console. será a versão 33”. `android/app/build.gradle` passou a
**versionCode 33 / versionName 2.0-33**. A assinatura existente foi preservada.
Nenhuma mudança nos scripts de publicação foi necessária; `build_android_aab.sh`
consulta essa configuração e reutiliza o pipeline Release funcional existente.

`build_android_homologation.sh --apk` concluiu com **BUILD SUCCESSFUL**. APK
`com.booknookapp.homolog`, **17.116.527 bytes**, SHA-256
`b7ee78cc6cd560b9fa42f302101f7368ab759801fc39f41b4cff1d998c21e587`.
Artefato local: `/tmp/minhaestante-56-v33-install/MinhaEstante-5.6-homologacao-v33.apk`.

A auditoria confirmou pacote/versão reais, certificado idêntico ao da homologação
anterior, CRC/alinhamento, depuração desabilitada, ausência de servidor remoto e
de arquivos privados nos assets, classes novas no DEX e pixels dos 15 ícones.
**53 arquivos Web e quatro do shell EPUB** conferem byte a byte com os assets
preparados. Nomes de recursos otimizados do APK foram resolvidos por `aapt2`
para verificar os ícones efetivamente empacotados.

`adb install --no-streaming -r` retornou **Success**. O APK relido confere em
SHA-256/tamanho; versão instalada **33 / 2.0-33**, abertura **Status: ok / COLD**
e processo ativo. Certificado, primeira instalação e diretório de dados da
homologação foram preservados. O principal `com.booknookapp` estava em
**32 / 2.0-32**; base, três splits, hashes, certificado e metadados permaneceram
idênticos após a atualização da homologação. Não foi consultado o banco privado
nem executada campanha funcional A–E; abertura não equivale a homologação dos
leitores/SAF/SQLite. Sem limpeza, uninstall, restauração, nova biblioteca ou
manipulação de livros.

A preparação foi validada por:

```bash
npm run build:aab -- --version-code 33 --version-name 2.0-33 --check
```

Resultado: **aprovado**, sem novo APK/AAB de produção. `npm run lint`, **1.307
testes JavaScript** em 69 arquivos, build Web/PWA, `cap sync android`, preparação
separada de assets/shell, compilação Kotlin/Java Release, merge de manifesto/assets
e testes JVM Release (**188 aprovados, quatro ignorados**, 192 casos em 26 classes).
A auditoria Release confirmou versão/pacote, capabilities, plugins, classes de
produto, shell/licenças, assets sem material privado e 15 ícones oficiais.
`git diff --check` aprovado. Os dois arquivos rastreados gerados pelo cap sync
(index/sw públicos), inicialmente limpos, foram devolvidos ao estado anterior;
o Release usa os assets isolados auditados em `/tmp/minhaestante-release.xgoDTr`.
A sincronização não atualizou o aplicativo principal no aparelho. Nenhuma senha
foi solicitada/registrada no modo de verificação.

### Gerar o AAB posteriormente

Na raiz do repositório, em terminal interativo:

```bash
npm run build:aab
```

A configuração atual gera **33 / 2.0-33** para o pacote de produção
`com.booknookapp`. O fluxo solicitará as senhas do keystore e da chave privada no
terminal, usando a chave existente. Não inserir senhas em código, commits ou
relatórios. O script produz APK e AAB assinados pelos mesmos assets auditados;
para upload, o arquivo esperado é:

```text
release/booknook-v2.0-33-build33.aab
```

Não foi gerado novo AAB nesta preparação, nem feito upload/publicação. Antes do
envio, conferir se **33 ainda não foi utilizado** na Play Console: códigos usados
não podem ser reutilizados, conforme a
[regra de versionamento do Android/Google Play](https://developer.android.com/studio/publish/versioning).
O pacote principal instalado na 32 não prova o histórico de uploads da Console.

Evidências locais: `/tmp/minhaestante-56-v33-apk-build.log`,
`/tmp/minhaestante-56-v33-release-check.log` e
`/tmp/minhaestante-56-v33-install/{before.json,audit.json,install.log,after.json,launch.log,outcome.json}`.
