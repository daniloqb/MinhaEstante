# MinhaEstante 2.0 — Fase 5.5.3: detalhes, leitores e audiolivro

Implementação em **16/12/2026**, branch `feature/posse-independente`.
**Refinamento implementado e verificado localmente; atualização da homologação
instalada por solicitação explícita do usuário.** Abertura Android aprovada;
cenários funcionais A–D desta interface continuam pendentes. Ver adendo ao final.

## Respostas A–J

| Item | Resultado |
| --- | --- |
| A — Posição do bloco | Sim. Após a capa/cabeçalho e o card principal de informações, antes de Resumo da Obra (IA) e Onde Comprar. Os demais cards continuam abaixo. |
| B — Card único | Sim. Acompanhar leitura/trocar formato, EPUB, PDF e áudio ficam no mesmo `PaperCard`, em uma coluna, quando aplicáveis. |
| C — Padronização PDF/áudio | Sim. `BookActionButton` é usado pelas quatro ações: largura total, 48 px de altura, raio de 8 px, mesma cor, fonte e alinhamento; espaçamento vertical de 12 px. |
| D — PDF | Sim, no código Android: barras sobrepostas marrom escuro translúcido, ícones/textos claros, toque alterna visibilidade e auto-hide de 3,5 s. Voltar, página, navegação e zoom preservados. Compilação/JVM aprovados; visual e gestos nativos aguardam aparelho. |
| E — EPUB | Sim. Cabeçalho e rodapé no shell confiável seguem o mesmo prazo, estilo e alternância por toque, inclusive dentro dos iframes dos capítulos. Fonte, entrelinha, tema, sumário e navegação preservados. Verificado em Chrome com EPUB sintético, sem afirmar prova WebView Android. |
| F — Audiolivro | Sim. Capa maior, título/autor e capítulo atual quando disponível na parte superior; progresso, tempos, play/pause destacado, saltos, velocidade e temporizador na parte inferior. Lista de capítulos, retorno ao app e encerramento conservados. |
| G — Reutilização | `PaperCard`, `BookCoverView`, gates existentes, `ReadingArea`/editor de acompanhamento, serviços de leitura e bridge do áudio. Extraídos apenas `BookActionButton`, a apresentação `AudioPlayerView` e pequenos helpers de overlay. |
| H — Testes | 24 testes JavaScript dirigidos; oito testes JVM dirigidos; lint TypeScript, bundles de homologação/shell, compilação Kotlin/Java e `git diff --check`. Conferência adicional de interface em navegador isolado, descrita abaixo. |
| I — Android físico | APK gerado/auditado e instalado como atualização da homologação a pedido do usuário; hash relido idêntico e abertura COLD aprovada. Nenhum cenário funcional A–D foi executado. As aceitações físicas de fases anteriores não são evidência da nova interface. |
| J — Limitações | Atualização instalada; validar A–D no Android. JVM não prova toque/zoom/PdfRenderer; Chrome não prova WebView/SAF/SQLite/Media3. Sem campanha ampla de backup, Home ou bibliotecas nesta tarefa. |

## Composição e comportamento

A ficha conserva o conteúdo do card principal e dos cards de resumo/compra;
apenas sua ordem foi ajustada para obter informações → ações → resumo/compra →
acompanhamento/histórico/anexos. O modo `actions` de `ReadingArea` reutiliza o editor
e consulta `ReadingTrackingService.formats` para a elegibilidade; o modo `detail`
continua apresentando o acompanhamento existente na região inferior.

A presença de EPUB/PDF/áudio continua vindo dos anexos consultados pelos componentes
atuais, com os gates de plataforma/build preservados. Uma modalidade digital sem
anexo não inventa um botão de abertura. Uma obra física sem anexos conserva apenas
o acompanhamento; uma obra sem ação elegível não mostra card vazio. EPUB e PDF
são alternativas para o único anexo de e-book permitido; o áudio pode coexistir.
O texto de troca do formato acompanhado permanece quando já há acompanhamento.

O card permanece montado enquanto revalida a elegibilidade após eventos de
progresso. Isso preserva o diálogo do player durante comandos/atualizações.
Nenhuma ação abre acompanhamento implícito ou altera status/posse.

O PDF usa `FrameLayout` com barras Android e `ReaderOverlayTimer` no Handler da UI.
`GestureDetector` distingue toque simples de rolagem, long press e gesto de escala;
os eventos continuam chegando aos componentes existentes de rolagem/zoom.
Interações nas barras reiniciam o prazo; pressionar um controle suspende o prazo
até soltar/cancelar. Fechar o leitor remove o callback pendente.

O EPUB usa `createReaderOverlay` e listeners tanto no shell quanto nos documentos
dos capítulos. Movimento, gesto multitoque, toque longo, seleção de texto e links
não alternam o overlay. Interações nos controles reiniciam o prazo. O botão de
voltar e o título foram transferidos para o cabeçalho do shell, permitindo ocultar
todo o conjunto simultaneamente. A solicitação de fechar é lida pelo polling
nativo já existente; o fechamento continua usando o mesmo checkpoint/liberação.
Não há nova JavascriptInterface, parser, acesso de rede ou API nativa para o livro.

Ambos mantêm margens fixas de leitura para que ocultar/mostrar as barras não
redimensione o conteúdo nem altere a posição. Os avisos de erro ficam fora da
ocultação. O painel de aparência EPUB conserva sua seleção quando oculto.

`AudioPlayerView` recebe o estado/callbacks de `AudioPlayerAction`; não possui motor
ou persistência próprios. Os comandos originais, polling, checkpoint ao voltar,
seek por toque/teclado, velocidades e temporizador continuam no fluxo existente.
A capa reutiliza também a resolução de capas locais já implementada.

## Arquivos desta implementação

- Ficha e composição: `src/screens/BookDetailScreen.tsx`,
  `src/components/ReadingArea.tsx` e novo `BookActionButton.tsx`.
- Ações e player: `PdfReaderAction.tsx`, `EpubReaderAction.tsx`,
  `AudioPlayerAction.tsx` e novo `AudioPlayerView.tsx`, em `src/components`.
- Shell EPUB: `src/reader/epub/{index.html,main.ts,reader.css,overlay.ts}`.
- UI Android: `PdfReaderPlugin.kt`, `EpubReaderPlugin.kt`,
  `ReaderControlsOverlay.kt` e `ReaderOverlayTimer.kt`, em
  `android/app/src/backup/java/com/booknookapp`.
- Testes: `src/__tests__/reader_refinement.test.tsx` e
  `android/app/src/test/java/com/booknookapp/ReaderOverlayTimerTest.kt`.
- Este relatório.

As alterações locais preexistentes em `MINHAESTANTE_2_0_CONTEXT.md`,
`MINHAESTANTE_2_0_ARCHITECTURE.md` e `MINHAESTANTE_5_5_2_ESTANTE_FILTROS.md`
foram preservadas, sem edição nesta tarefa. Nenhuma mudança em SQL, modelos,
backup/restauração, serviços de mídia, gerenciamento de bibliotecas, versão ou
assinatura. Sem commit/push, cap sync, release, limpeza ou início de nova fase.

## Verificação executada

- `npm test -- src/__tests__/reader_refinement.test.tsx src/__tests__/pdf_reader.test.ts src/__tests__/reading_tracking.test.ts src/__tests__/audiobook.test.ts`:
  **24 aprovados em quatro arquivos**. Inclui ordem dos blocos, botão compartilhado,
  timers/gestos, composição e callbacks do player, além dos testes já existentes
  dos adaptadores de leitores/áudio. SQLite desktop e doubles não são Android.
- `npm run lint`: aprovado (`tsc --noEmit`).
- Build Vite da aplicação com `vite.app-homologation.config.ts` e shell com
  `vite.epub-reader.config.ts`: aprovados, assets separados em
  `/tmp/minhaestante-homologation.qvxx0N`. Avisos existentes de chunks/imports
  dinâmicos continuam presentes.
- Gradle offline: `:app:compileHomologationKotlin`,
  `:app:compileHomologationJavaWithJavac` e `:app:testHomologationUnitTest` aprovados.
  Filtro em init script restrito a `ReaderOverlayTimerTest` (**3**) e
  `PdfPageRenderBudgetTest` (**5**), zero falhas/ignorados. Sem assemble/package.
  A preparação usa o script de homologação e Gradle instalado/cache existente;
  não se usou `npm run build`, cujo cap sync pode mascarar erros.
- `git diff --check`: aprovado.

Chrome isolado em 390 × 844 px, exclusivamente com registros sintéticos e bridges
de abertura/reprodução substituídas por doubles, conferiu:

1. Card após as informações e antes do resumo; EPUB/PDF mutuamente exclusivos;
   áudio coexistente; botão único físico e ausência de card sem ação elegível.
2. Botões de **328 × 48 px**, mesmo raio, fonte e fundo dentro do mesmo card.
3. Abertura do editor de acompanhamento, chamadas de PDF/EPUB/áudio e manutenção
   do player aberto durante play/pause/saltos/velocidade, seguido de retorno ao app.
4. Shell EPUB real com livro sintético descompactado: toque nos capítulos oculta e
   mostra ambas as barras, inatividade oculta efetivamente o CSS do cabeçalho e
   rodapé, interação reinicia o prazo, navegação continua funcionando e o botão
   voltar publica a solicitação de fechamento. Mostrar/ocultar não mudou a CFI.
5. Capturas inspecionadas para alinhamento, player e legibilidade do EPUB com e sem
   barras. A primeira inspeção revelou conflito de especificidade CSS no cabeçalho;
   a versão final corrige o conflito e verifica o estilo computado oculto.

Evidências locais sintéticas, não adicionadas ao repositório:
`/tmp/minhaestante-553-browser/result.json`, capturas no mesmo diretório,
`/tmp/minhaestante-553-tests-final.log`, `-lint.log`, `-app-final.log`, `-shell.log`
e `-native.log` (estes últimos com prefixo `/tmp/minhaestante-553`).

## Homologação pendente

Com a atualização instalada conforme adendo, conferir os cenários A–D do briefing no Android:
ordem/card/estilos; PDF toque/rolagem/pinça/auto-hide/zoom/retomada; EPUB
toque/seleção/links/auto-hide/aparência/sumário/voltar/retomada; áudio capa,
progresso/seek/play/pause/saltos/velocidade/temporizador/fechar/encerrar.
Preservar a biblioteca e a instalação existentes. Nenhuma prova funcional física
foi atribuída aos testes JVM ou de navegador.


## Atualização instalada por solicitação explícita — 16/12/2026

O usuário pediu “instale o .apk”. Geração via
`build_android_homologation.sh --apk`, com Gradle instalado e cache offline,
concluída com **BUILD SUCCESSFUL**. Sem cap sync ou alteração de versão/assinatura.
Assets independentes e separados dos arquivos rastreados.

APK `com.booknookapp.homolog`, versão **32 / 2.0-32**,
**16,822,195 bytes**, SHA-256
`910aae1bf0ac81a94fbf66cc00c0e9ae3c9967a4238b3bf48de60619ee4806a4`.
Artefato local: `/tmp/minhaestante-553-apk/MinhaEstante-5.5.3-homologacao.apk`.

Auditoria verificou CRC, pacote/versão/certificado correspondente ao instalado,
ausência de depuração/servidor externo e arquivos pessoais nos assets. Confirmou
classes nativas de overlay, ações unificadas e shell EPUB com ocultação efetiva de
cabeçalho/rodapé. Os **53 arquivos Web** e
**4 arquivos do shell EPUB** no APK
conferem byte a byte com os bundles desta geração, incluindo licenças.

`adb install --no-streaming -r` retornou **Success**. APK relido da instalação
com SHA-256/tamanho idênticos ao auditado. Abertura da MainActivity com
**Status: ok / COLD**, processo ativo. Versão, certificado,
data original de instalação e diretório de dados da homologação preservados.
O APK e os metadados de `com.booknookapp` permaneceram inalterados.

Esta é uma verificação de atualização e abertura, sem execução dos cenários
funcionais A–D, testes de interação PDF/EPUB/áudio ou consulta a banco privado.
Sem uninstall, limpeza, importação, restauração, troca de biblioteca, AAB,
commit/push ou início da próxima etapa. Nenhuma inspeção de conteúdo pessoal.

Evidências locais: `/tmp/minhaestante-553-apk-build.log`,
`/tmp/minhaestante-553-apk/audit.json`,
`/tmp/minhaestante-553-install/before.json`, `after.json`, `install.log`,
`launch.log` e `outcome.json` no mesmo diretório de instalação.
