# MinhaEstante 2.0 — Fase 5.5.4

Implementação em **16/12/2026**, branch `feature/posse-independente`.
**Quatro refinamentos implementados e atualização instalada na homologação por
solicitação explícita.** APK auditado, hash instalado idêntico e abertura Android
aprovada. Cenários funcionais físicos A–E ainda pendentes; ver adendo ao final.

## Respostas A–N

| Item | Resultado |
| --- | --- |
| A — Prateleiras por linha | Sim. Capas + Nenhum usa uma base de madeira compartilhada sob cada linha real da grade, inclusive a última incompleta; sem rótulos/grupos fictícios. |
| B — Responsividade | Sim. CSS Grid continua definindo as colunas pela largura. Chrome sintético conferiu 2/6/7 colunas em 390/844/1024 px, com 20/7/6 prateleiras para 40 livros. |
| C — Nogueira escura | Sim. Cards café/nogueira, textos creme e secundários quentes, bordas e estados com contraste. Ajustes em tokens compartilhados, com correções pontuais de cores fixas. |
| D — Carvalho claro | Superfícies, borda de papel e textos principais/secundários originais preservados. Conferidos em teste e navegador. |
| E — Ícone Android | Sim. Imagem oficial existente em `public/app-icon.jpg`, cinco densidades, launcher, round e foreground adaptativo; fundo marrom e Manifest apontando para mipmap. |
| F — Google Play | PNG RGBA 512 × 512, 280.505 bytes, preparado em `resources/google-play/app-icon-512.png`. Sem publicação. |
| G — PDF sem faixas | Padding de 64 dp superior/inferior removido; o ScrollView preenche o container útil. Renderizador/cache/zoom/posição/checkpoints preservados. Compilado; prova visual nativa pendente. |
| H — Overlay PDF | FrameLayout e barras sobrepostas existentes mantidos. O timer só muda visibilidade, sem alterar tamanho/zoom/scroll/cache. Pressionar controles suspende o prazo até soltar/cancelar. |
| I — EPUB sem faixas | `#book` agora ocupa todo o shell com `inset: 0`; barras continuam absolutas sobre o conteúdo. Chrome conferiu viewport de 390 × 844 sem reservas para as barras. |
| J — Posição/CFI | No shell real com EPUB sintético, alternância não mudou viewport nem CFI; reabertura com a CFI salva retomou a posição exata. Aparência e sumário também exercitados. Não é prova WebView Android. |
| K — Componentes | Listados abaixo; layout/estilos/assets e helpers de overlay, sem mudança de serviços de domínio. |
| L — Testes | 24 testes JavaScript, oito JVM, TypeScript, builds público/homologação/shell, recursos/Kotlin/Java Android, checagem de ícones e interface Chrome sintética. `git diff --check` aprovado. |
| M — Android físico | APK 5.5.4 gerado/auditado e instalado como atualização a pedido do usuário; hash relido idêntico e abertura COLD aprovada. Nenhum cenário funcional A–E executado. Compilação/JVM/Chrome não são testes físicos. |
| N — Limitações | Faltam cenários A–E do briefing no aparelho, especialmente launcher/máscaras reais, recortes/barras/gestos do sistema, PDF pinça/cache/retomada e EPUB WebView/seleção/links/retomada. |

## Grade e prateleiras

`ResponsiveShelfGrid` envolve a mesma coleção de capas, na mesma ordem e com as
mesmas chaves. CSS Grid conserva `repeat(auto-fill, minmax(108px, 1fr))`, capas
**108 × 160** e espaçamento horizontal anterior. O espaço vertical acomoda a base
compacta sem sobrepor a próxima linha.

Um ResizeObserver mede as linhas efetivamente distribuídas pelo navegador. Uma
camada decorativa absoluta, `aria-hidden` e sem eventos, posiciona um `WoodShelf`
compacto por linha, atravessando toda a largura. Não há divisão do acervo em novos
grupos/arrays nem remontagem das capas ao mudar a orientação. A medição também é
feita ao mudar os filhos e no resize, com desconexão dos listeners no unmount.
O fallback sem ResizeObserver conserva a medição inicial e o evento resize.

Clique, teclado/menu de contexto, ordenação e restauração de scroll continuam nos
mesmos callbacks. Ano/Autor/Gênero continuam com suas prateleiras horizontais;
Lista permanece disponível. Nenhuma mudança nos predicados ou preferências por
aba/biblioteca. A prateleira compacta é uma opção do componente existente, cujo
modo padrão permanece igual.

## Temas

Nogueira escura usa `paperSurface #2B1D16`, elevado `#39271D`, texto principal
`#F4E7D2` e secundário `#D3BA9D`. Bordas e acentos diferenciam o card do fundo de
madeira. Os pares de texto usados nos cards, incluindo estados/acentos, passaram
na verificação dirigida de contraste mínimo **4,5:1** contra ambas as superfícies.
Isso verifica esses tokens, não constitui auditoria completa de acessibilidade.

`PaperCard` aplica a borda escura própria; `WoodBackground` informa color-scheme ao
navegador para manter campos nativos coerentes. Os consumidores existentes da
Home, Estante, Detalhes, Lendo e Configurações recebem os tokens. Estados e badges
na ficha/Configurações deixam de depender de textos escuros fixos. Um token de
texto sobre madeira evita branco com baixo contraste nos botões de ordenação,
agrupamento e outras ações que usam `woodBorder` como fundo.

Os valores originais do Carvalho claro permanecem nas superfícies/textos/borda.
Os ajustes pontuais de estados são compatíveis com o tema claro. Temas próprios
do EPUB (claro/escuro/sépia) não foram alterados; o PDF continua renderizando as
páginas do documento. Nenhuma mudança na lógica de áudio ou da Home dinâmica.

## Ícones e origem

A imagem quadrada já presente no repositório contém exatamente a composição
descrita no briefing: fundo marrom, arco ornamental dourado, cinco livros e base
de madeira. Fonte: `public/app-icon.jpg`, **1024 × 1024**, SHA-256
`4d77030977d984c1838be2f0b147042013fbb58292f0549f287864b06242f928`.
Não foi criada outra ilustração nem obtida uma imagem substituta.

`/usr/bin/python3 scripts/prepare_android_icons.py` usa Pillow para redimensionar
proporcionalmente a arte. Gera launchers de **48/72/96/144/192 px**, versões round
e foregrounds de **108/162/216/324/432 px**. O Manifest referencia
`@mipmap/ic_launcher` e `@mipmap/ic_launcher_round`; os XMLs adaptativos existentes
continuam usando foreground mipmap e cor de fundo, agora marrom amostrado da arte.
O drawable de compatibilidade também recebe a mesma imagem.

O foreground centraliza a imagem inteira na região de 66 dp de uma camada de
108 dp, conforme a [documentação Android de ícones adaptativos](https://developer.android.com/develop/ui/compose/system/icon_design_adaptive).
Somente a borda vazia marrom recebe uma transição de alfa para integrar o fundo;
livros, arco e base são preservados. Prévia local com máscaras quadrada, circular
e arredondada inspecionada sem cortes na composição. Isso não comprova todos os
launchers/OEMs nem a legibilidade dos pequenos textos das lombadas no aparelho.

O arquivo de publicação está separado em
[resources/google-play/app-icon-512.png](../resources/google-play/app-icon-512.png),
**PNG RGBA 512 × 512**, abaixo de 1.024 KB, sem máscara ou sombra externa adicional,
seguindo os [requisitos da ficha Google Play](https://support.google.com/googleplay/android-developer/answer/9866151)
e as [especificações do ícone](https://developer.android.com/distribute/google-play/resources/icon-design-specifications).
Preparar o asset não publicou nem modificou uma ficha da loja. Ícones Web/PWA não foram alterados. A marca interna das barras passou a
reutilizar a imagem oficial no complemento registrado ao final.

## Leitores

No PDF foi removido apenas o padding reservado às barras. O ScrollView continua
preenchendo o FrameLayout e os controles ocupam camadas superiores. A alternância
usa `INVISIBLE`/`VISIBLE`, sem tocar nos cálculos de páginas, cache, zoom ou
checkpoints. Views invisíveis não constituem alvos de toque. Nenhum novo parser ou
renderizador foi introduzido.

No EPUB foi removido o inset fixo de 64/72 px; o container ocupa a área útil inteira.
Barras absolutas ficam sobre o texto, com o estilo escuro/translúcido da 5.5.3.
Ocultas, usam `display: none`, liberando os eventos para o iframe. A alternância
não muda o viewport nem chama display/resize da rendition. A ampliação inicial
reutiliza a validação/restauração de CFI existente; não converte a posição para
número de telas nem descarta uma CFI válida por causa do novo tamanho.

Os dois containers nativos reutilizam um pequeno helper de insets para considerar
barras do sistema e recortes, sem reservar espaço às barras do leitor. Não há novo
modo imersivo, configuração, permissão ou JavascriptInterface. O temporizador
permanece em **3,5 s**; pressionamento de ponteiro/teclado mantém os controles
visíveis até release/cancelamento. Interações reiniciam o prazo. Erros essenciais
continuam fora da camada auto-ocultável.

## Arquivos alterados

- Grade: `src/components/ResponsiveShelfGrid.tsx`, `WoodShelf.tsx` e
  `src/screens/HomeScreen.tsx`.
- Tema compartilhado: `src/theme/woodTheme.ts`, `PaperCard.tsx`, `WoodBackground.tsx`.
- Ajustes de contraste: `BookDetailScreen.tsx`, `SettingsBackupScreen.tsx`,
  `FilterModal.tsx` e `BookEditModal.tsx`. Somente estilos, sem mudar seus fluxos.
- Leitores: `src/reader/epub/{reader.css,main.ts,overlay.ts}`;
  `PdfReaderPlugin.kt`, `EpubReaderPlugin.kt`, `ReaderControlsOverlay.kt` e
  `ReaderOverlayTimer.kt` em `android/app/src/backup/java/com/booknookapp`.
- Ícones: Manifest, 15 PNGs mipmap, drawable de compatibilidade, cor de fundo,
  `scripts/prepare_android_icons.py` e asset Google Play em `resources/google-play`.
- Testes: novo `src/__tests__/visual_refinement.test.tsx`, ajuste de interação
  mantida em `reader_refinement.test.tsx` e `ReaderOverlayTimerTest.kt`.
- Este relatório.

O workspace estava limpo no início. Nenhuma mudança em SQLite, modelos,
backup/restauração, catálogos, acompanhamento, reprodução, autenticação,
sincronização, versões ou assinatura. Sem commit/push, cap sync, publicação,
limpeza, uso de arquivos pessoais ou próxima fase.

## Verificações e evidências

- `npm test -- src/__tests__/visual_refinement.test.tsx src/__tests__/reader_refinement.test.tsx src/__tests__/shelf_presentation.test.tsx src/__tests__/book_cover_accessibility.test.tsx`:
  **24 aprovados em quatro arquivos**. Contraste/tokens, aparência compartilhada,
  overlays/gestos/callbacks, preferências e acessibilidade das capas. Sem nova
  campanha de backup, bibliotecas, áudio ou Home dinâmica.
- `npm run lint`: aprovado (`tsc --noEmit`).
- Builds Vite/PWA público e aplicação de homologação, além do shell EPUB: aprovados.
  Preparação em `/tmp/minhaestante-homologation.4YukjO`; público em
  `/tmp/minhaestante-554-public`. Builds finais da aplicação refeitos após o ajuste
  de contraste dos botões. Avisos existentes de tamanho de chunks/imports mantidos.
- Preparador `build_android_homologation.sh` **sem `--apk`**, Gradle offline instalado:
  **BUILD SUCCESSFUL**, incluindo `mergeHomologationResources`,
  `processHomologationResources`, `compileHomologationKotlin` e
  `compileHomologationJavaWithJavac`. Assets separados, sem cap sync.
- `:app:testHomologationUnitTest`, filtro de init script limitado a
  `ReaderOverlayTimerTest` (**3**) e `PdfPageRenderBudgetTest` (**5**): oito aprovados,
  zero falhas/ignorados. JVM, sem transações/gestos/renderização física Android.
- Ícones: dimensões/modo RGBA/tamanho Play, igualdade de pixels com a fonte
  redimensionada, limites do alfa dos foregrounds, round icon e referências
  Manifest/adaptive conferidos por script local. Fonte original preservada.
- Chrome isolado com 40 livros e EPUB exclusivamente sintéticos, rede externa
  bloqueada: linhas reais/orientação, ordem global, elementos estáveis no resize,
  clique/contexto, retorno da ficha em scroll 500, temas, viewport integral do
  EPUB, ausência de repaginação na alternância, ausência de bloqueio por controles
  ocultos, pressão contínua/auto-hide, CFI exata na retomada, aparência e sumário.
  Capturas visuais inspecionadas. Nenhuma bridge nativa, SAF ou Media3 foi exercitada.
- `git diff --check`: aprovado.

Logs locais: `/tmp/minhaestante-554-{tests-final,lint-final,public-final,app-final,homologation,jvm}.log`.
Evidências de navegador/ícones: `/tmp/minhaestante-554-browser/result.json`,
`icons.json`, `icon-masks.png` e capturas no mesmo diretório; não adicionadas ao repo.

## Pendências físicas

Com a atualização instalada conforme adendo, conferir A–E do briefing: prateleiras/orientação/retorno; temas e legibilidade; launcher/máscaras;
PDF auto-hide sem faixas, pinça/zoom/navegação/cache/posição; EPUB viewport,
seleção/links, aparência/sumário e retomada. A instalação da 5.5.3 é histórica e
não comprova os cenários funcionais desta fase. A atualização/abertura descrita
abaixo não comprova esses cenários.


## Atualização instalada por solicitação explícita — 16/12/2026

O usuário pediu “instale o .apk”. O preparador
`build_android_homologation.sh --apk`, com Gradle instalado/cache offline,
concluiu com **BUILD SUCCESSFUL**. Sem cap sync ou mudança de versão/assinatura.
Aplicação e shell EPUB empacotados a partir de assets independentes.

APK `com.booknookapp.homolog`, versão **32 / 2.0-32**,
**17,114,999 bytes**, SHA-256
`7eff10fa0115a6299662718a1633223705039c67327ebfa0b2c598f5869e96ca`.
Artefato: `/tmp/minhaestante-554-apk/MinhaEstante-5.5.4-homologacao.apk`.

Auditoria aprovou CRC, pacote/versão/certificado correspondente ao instalado,
configuração sem depuração/servidor externo e ausência de dados pessoais nos
assets. Conferiu prateleiras por linha, tokens escuros, viewport integral do EPUB
e helper nativo de insets. **53 arquivos Web**
e **4 arquivos do shell** conferem byte
a byte com os bundles desta geração. As referências mipmap do Manifest foram
conferidas; os pixels dos **15 PNGs Android** e as
referências dos **2 XMLs adaptativos compilados**
correspondem aos recursos oficiais preparados na fase.

`adb install --no-streaming -r` retornou **Success**. O APK relido da instalação
confere em SHA-256 e tamanho com o auditado. Abertura da MainActivity com
**Status: ok / COLD**, processo ativo. Versão, certificado,
data original de instalação e diretório de dados da homologação preservados.
APK e metadados de `com.booknookapp` permaneceram inalterados.

Esta verificação comprova atualização e abertura, não a execução funcional dos
cenários A–E ou a aparência do ícone no launcher físico. Não houve consulta ao
banco privado, manipulação de livros, limpeza, uninstall, restauração, importação,
troca de biblioteca, AAB, publicação, commit/push ou início da próxima fase.

Evidências locais: `/tmp/minhaestante-554-apk-build.log`,
`/tmp/minhaestante-554-apk/audit.json`, `packaged-icons.json` no mesmo diretório,
`/tmp/minhaestante-554-install/before.json`, `after.json`, `install.log`,
`launch.log` e `outcome.json` no diretório de instalação.


## Complemento — ícone interno junto ao título Booknook — 16/12/2026

A pedido do usuário, `src/components/MaShelfLogo.tsx` passou a exibir a imagem
oficial já existente `public/app-icon-512x512.png`, substituindo o desenho SVG
antigo. Home e Minha Estante reutilizam esse componente e conservam tamanho
**32 × 32**, alinhamento, título e navegação. O rodapé das Configurações também
recebe a mesma arte pela reutilização existente. A URL respeita o BASE_URL da
aplicação. Não foram criados novos assets ou alterados leitores/temas/dados.

**14 testes dirigidos aprovados** (shelf_presentation/book_cover_accessibility),
TypeScript e build/empacotamento de homologação aprovados. Chrome isolado sem
biblioteca pessoal verificou a imagem carregada nos dois cabeçalhos, resolução
natural 512 px e tamanho de exibição 32 × 32; capturas inspecionadas. Não é teste
visual no Android físico. `git diff --check` aprovado.

Como complemento da atualização 5.5.4 já solicitada para instalação, o APK foi
gerado/auditado e aplicado somente à homologação. Versão **32 / 2.0-32** e
certificado preservados; **17,114,559 bytes**, SHA-256
`44a620b9a54273e09406d39af4d45eb0c5589eae0c03a8ff9d437bef99859818`. Artefato local: `/tmp/minhaestante-554-logo-apk/MinhaEstante-5.5.4-homologacao.apk`.
Os assets JS incluem a referência à imagem oficial; todos os arquivos Web/shell
conferem com os bundles da geração, incluindo a própria imagem. Recursos de ícone
Android também conferidos com os preparados anteriormente.

`adb install --no-streaming -r`: **Success**; APK relido idêntico, abertura
**Status: ok / COLD**, processo ativo. Instalação original e
diretório de dados preservados; APK/metadados do principal inalterados. Sem limpeza,
consulta a banco privado, importação, restauração, AAB, commit/push ou nova fase.
Os cenários funcionais físicos A–E não foram repetidos neste complemento.

Evidências locais: `/tmp/minhaestante-554-logo-tests.log`,
`/tmp/minhaestante-554-logo-browser/result.json` e capturas no mesmo diretório,
`/tmp/minhaestante-554-logo-apk-build.log`,
`/tmp/minhaestante-554-logo-apk/audit.json` e
`/tmp/minhaestante-554-logo-install/outcome.json`.
