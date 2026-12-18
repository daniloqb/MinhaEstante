# Booknook / MinhaEstante 2.1.3 — Integração com obras e leitores

Implementação local de 17/12/2026, na branch `feature/posse-independente`, iniciada
com workspace limpo e a Fase 2.1.2 presente. Pronta para homologação Android.
Não foi realizada homologação física nesta fase.

Não houve commit, push, merge, release, APK/AAB, instalação, exclusão de biblioteca,
limpeza de banco, acesso a dados pessoais, mudança de versão/assinatura ou alteração
de artefatos da versão 2.0-33. SQLite permanece na versão 3, backup no formato v4.
A Fase 2.1.4 não foi iniciada.

## A. Meus Registros na ficha

`BookEntriesSection` aparece na ficha de obras persistidas com ID e UUID válidos.
Usa `PaperCard` e a paleta atual, mostrando o total e a contagem por tipo: anotação,
citação, reflexão e registro livre. Sem registros, apresenta um estado vazio
discreto; carregamento e falhas têm mensagens próprias e ação de nova tentativa.

**Ver todos os registros** incorpora a própria `JourneyScreen` em um `JourneyDialog`,
filtrada por `bookUuid`, sem as quatro abas gerais ou outro cabeçalho principal.
Busca, tipo, favoritos, ordenação, carregamento progressivo, leitura completa,
edição e exclusão com confirmação são os mesmos da Jornada. A consulta não cria
ou duplica registros. É possível abrir a ficha das obras associadas pela navegação
existente.

## B. Criação pela ficha

**Adicionar registro** abre `PersonalEntryForm`, preenchendo a obra e seu vínculo
principal. O usuário pode selecionar qualquer um dos quatro tipos e acrescentar
outros livros do catálogo carregado. A ação Novo registro na consulta da obra usa
o mesmo contexto. A data é automática; `homeEligible` continua desmarcado por
padrão e exclusivo de citações.

Texto e vínculos são gravados juntos pelo `PersonalEntryService.saveWithBooks`.
Somente após sucesso o formulário fecha e a seção é atualizada. Um evento de
interface `personal-entries-changed` invalida as consultas montadas; obras abertas
posteriormente leem os dados atuais. Um registro vinculado a duas obras conserva
um único UUID e aparece nas duas. Editar ou excluir altera essa mesma identidade.

## C. Localização EPUB

O cabeçalho existente do shell EPUB recebe um botão discreto de escrita com o
rótulo acessível traduzido **Adicionar anotação**. Só é habilitado pelo contrato
de abertura quando a integração com o formulário está disponível.

No clique, o shell consulta `rendition.currentLocation()` do epub.js e captura
CFI e capítulo conhecido pelo índice. Não usa a última posição SQLite nem o último
poll nativo como origem. O snapshot fica fixo até o usuário salvar ou cancelar.
Se o motor ainda não fornecer posição, o formulário permite escrever sem ela;
um capítulo conhecido pode ser conservado como `chapter_text` na falta de CFI.

O polling já existente transporta a solicitação ao plugin, em até aproximadamente
500 ms com a aplicação ativa. A posição pertence ao instante da ação no shell,
independentemente desse atraso de transporte. Uma sequência por ação evita
repetição por callbacks antigos.

`EpubReaderPlugin` oculta seu diálogo com `hide()`, mantendo WebView, arquivo,
descritor e instância do leitor. Emite `readerAnnotation` com `readerId` e um
`requestId` exclusivo. O callback JavaScript abre o formulário no WebView principal.
Depois que o formulário desmonta, `resumeAnnotation` valida ambas as identidades
e reapresenta o mesmo diálogo. Não há `display`, navegação, recriação do WebView
ou reabertura do EPUB como parte dessa ação.

O `ReadingAnchor` persistido usa `epub_cfi` e capítulo, quando disponíveis. A
consulta mostra uma descrição legível de localização EPUB registrada e capítulo;
o CFI permanece preservado no domínio/formulário. Não há seleção de texto ou salto
para a referência.

## D. Página PDF

O cabeçalho nativo existente recebe o botão de escrita. `PdfReaderPlugin` captura
a variável da página visível no clique, validando inicialização/renderização e o
intervalo `1..pageCount`. Se ainda não houver página confirmada, envia localização
nula e o formulário mostra uma mensagem discreta, sem impedir a escrita.

O evento passa `page`/`total` para a mesma ponte de anotações. A referência
persistida é `ReadingAnchor { type: 'pdf_page', value: página }`.

O diálogo PDF é apenas ocultado e reapresentado, com validação de solicitação.
O renderer, cache, zoom, deslocamentos e página permanecem na instância anterior.
Os controles ficam fixados durante o formulário e retornam ao temporizador normal
após fechar. Não se chama `go`, `scale` ou a renderização por causa da anotação.

## E. Tempo do audiolivro

`AudioPlayerView` oferece **Adicionar anotação** próximo às opções do player,
separado do Play/Pause. A ação consulta `Audiobook.status()` uma vez; o plugin já
retorna a posição corrente de `player.currentPosition` do Media3 em segundos.
São conferidos catálogo, livro, anexo, estado ativo e posição finita não negativa.
O valor é capturado antes de abrir o formulário e não é consultado de novo ao salvar.

O registro recebe `audio_seconds`, preservando o número e suas frações. A referência
é formatada por `formatAudioTime`, por exemplo `1:24:35`; essa representação não
é convertida de volta em fonte de verdade. Capítulo conhecido é incluído.

A ação não envia comandos `pause`, `play`, `seek`, `speed`, `checkpoint` ou `stop`.
O diálogo do player permanece montado sob o formulário HTML, que ocupa o topo da
pilha modal. Reprodução, velocidade, temporizador e comportamento em segundo
plano seguem o ciclo de vida anterior. Não houve alteração de `AudiobookService`,
`AudiobookPlugin`, SQL de áudio ou política Media3.

## F. Formulário compartilhado e coordenação modal

`ContextualEntryProvider`, montado em `App`, mantém uma única solicitação contextual
por vez e o catálogo de livros já carregado. O contexto opcional identifica
catálogo, ID/UUID da obra, origem da ação e `ReadingAnchor`. É um contrato de
interface, sem novo modelo persistente.

`PersonalEntryForm` recebe `initialContext`; permanecem os quatro tipos, as mesmas
validações, Unicode/parágrafos, salvamento explícito, trava contra submissões
repetidas, erro com rascunho conservado e confirmação de descarte. Não foram
criados formulários alternativos.

O formulário é renderizado depois do conteúdo da aplicação. Assim, o Voltar
existente encontra o diálogo mais profundo; confirmação de descarte funciona
sobre o formulário, inclusive quando a consulta da obra ou o player já é modal.
O callback só termina depois da desmontagem do formulário, evitando restaurar
o diálogo nativo enquanto o formulário ainda está ativo. Ao retornar ao leitor,
a ponte também solicita ocultação do teclado do WebView principal.

## G. Preservação dos leitores

O evento de anotação não entra nas filas de `visit`, `checkpoint` ou `finish` de
`EpubReading`/`PdfReading`. Os eventos normais de leitura, fechamento, background e
checkpoints anteriores continuam intactos. Uma gravação normal já pendente pode
terminar enquanto o usuário escreve; não se cria uma gravação de progresso como
efeito de anotar.

Criar/cancelar registro não inicia sessão deliberada, não altera `status_leitura`,
não modifica anexos e não movimenta o leitor. A abertura do formulário não fecha
o leitor nativo. Os IDs da instância/solicitação impedem que uma resposta antiga
reapresente outra abertura. O snapshot EPUB tem sequência própria, e a ponte
JavaScript ignora solicitações duplicadas e de outro leitor.

Os testes verificam separação entre anotação e dados de leitura com SQLite desktop
e leitores simulados. Zoom, foco/teclado, retorno visual e Media3 no aparelho ainda
precisam de homologação física; compilação não substitui esses cenários.

## H. Vínculos, referência de origem e bibliotecas

A criação contextual confere catálogo e obra no catálogo carregado antes de abrir.
Mantém `DatabaseService.beginLibraryInteraction()` durante todo o formulário,
usando o fence existente contra troca de biblioteca. A chave React do provider
é a identidade do catálogo; desmontagem libera a interação e cancela a solicitação.
Resultados e pedidos de outra biblioteca são recusados.

No salvamento, catálogo é revalidado e `saveWithBooks` pode receber a identidade
esperada da obra. O `BookRepository` existente confere ID/UUID **dentro da mesma
transação** antes de inserir o registro; referências ausentes/divergentes fazem
rollback. Livros adicionais continuam sujeitos às FKs/regras do catálogo local.
Não há novo SQL, banco, conexão de escrita, armazenamento paralelo ou migração.

Quando há localização contextual, a obra de origem permanece associada e principal.
Enquanto a localização existir, o formulário impede remover esse vínculo ou mudar
seu principal. O serviço também valida essa condição em criações contextuais.
Outras obras podem ser adicionadas sem receber implicitamente essa posição.
A edição reutiliza a identificação da origem pelo principal quando ele existe.

A interface informa que a referência pode diferir em outros arquivos/edições.
O modelo anterior não guarda a identidade/revisão do anexo em `ReadingAnchor`;
nesta fase não há nova inferência de compatibilidade nem salto automático. Registros
históricos sem principal não recebem uma origem inventada.

Textos, UUIDs, localizações e vínculos usam as tabelas anteriores, já integradas ao
backup v4. Exportação, restauração, `CURRENT_DB_VERSION = 3` e o formato v4 não
foram alterados.

## I. Arquivos alterados

| Área | Arquivos |
| --- | --- |
| Composição e ficha | `src/App.tsx`, `src/screens/BookDetailScreen.tsx` |
| Jornada reutilizada | `src/screens/JourneyScreen.tsx`, `src/components/journey/PersonalEntryForm.tsx` |
| Contexto e seção da obra | `src/components/journey/ContextualEntryProvider.tsx`, `src/components/journey/BookEntriesSection.tsx` |
| Domínio e apresentação da referência | `src/services/journey/PersonalEntryService.ts`, `src/services/journey/context.ts` |
| Traduções dos seis idiomas | `src/i18n/journey.ts` |
| Ações dos leitores e player | `src/components/EpubReaderAction.tsx`, `src/components/PdfReaderAction.tsx`, `src/components/AudioPlayerAction.tsx`, `src/components/AudioPlayerView.tsx` |
| Ponte JavaScript | `src/services/reader/annotations.ts`, `src/services/reader/epubAndroid.ts`, `src/services/reader/android.ts` |
| Shell EPUB | `src/reader/epub/main.ts`, `index.html`, `annotation.ts` |
| Android | `android/app/src/backup/java/com/booknookapp/EpubReaderPlugin.kt`, `PdfReaderPlugin.kt`, `ReaderControlsOverlay.kt` |
| Testes e documentação | `src/__tests__/journey_reader_integration.test.tsx`, este relatório |

`JourneyDialog`, confirmações e componentes visuais anteriores foram reutilizados.
Nogueira escura, Carvalho claro, navegação, fontes e seis idiomas seguem as paletas
e a internacionalização existentes. Nenhum gating de leitores/player foi ampliado.

## J. Verificações executadas

Todos os dados são sintéticos. Não houve campanha completa da suíte.

| Verificação | Resultado |
| --- | --- |
| Vitest dirigido, seis arquivos | **54 aprovados**, incluindo oito testes novos |
| `npm run lint` / TypeScript | Aprovado |
| Bundle Web/PWA | Aprovado, saída temporária |
| Bundle de homologação | Aprovado, saída temporária |
| Shell EPUB | Aprovado, saída temporária |
| `compileHomologationKotlin` + `compileHomologationJavaWithJavac` | Aprovadas, sem empacotamento |
| JVM dirigido: `ReaderOverlayTimerTest`, `ReaderNavigationTest` | **6 aprovados**, zero falhas/ignorados |
| Chrome desktop isolado, 390 px, interface normal e IndexedDB real | **12 verificações aprovadas** |
| `git diff --check` | Aprovado |

Comando JavaScript:

```sh
npx vitest run src/__tests__/journey_reader_integration.test.tsx \
  src/__tests__/journey_interface.test.tsx \
  src/__tests__/reading_tracking.test.ts \
  src/__tests__/epub_progress_navigation.test.ts \
  src/__tests__/pdf_reader.test.ts src/__tests__/audiobook.test.ts \
  --maxWorkers=1 --no-file-parallelism
```

Cobertura nova: criação pela ficha e dois livros para o mesmo UUID; consulta da
Jornada filtrada e edição refletida na segunda obra; identidade de origem e
principal validados; CFI/página atuais distintos dos checkpoints antigos; gravação
e reabertura da referência; status e tabelas de leitura preservados durante a
anotação; captura do relógio de áudio sem comandos de controle; callback com
retorno à mesma instância; cancelamento; repetição/atraso e troca de biblioteca;
erro de persistência com texto conservado. Leitores/clock são doubles, e o SQLite
é desktop; não são testes Android nativos.

Chrome isolado verificou a seção vazia, obra pré-selecionada, atualização da contagem,
um UUID para dois livros, consulta filtrada, criação sobre a consulta modal,
cancelamento de volta à consulta, abertura completa, confirmação de descarte sobre
outros diálogos, retorno ao detalhe, texto persistido intacto e ausência de overflow.
A pilha HTML real foi exercitada; não foi simulado um `Dialog` Android como prova física.

Builds finais:

```sh
npm run lint
npx vite build --outDir /tmp/minhaestante-2-1-3-web --emptyOutDir
npx vite build --config vite.app-homologation.config.ts \
  --outDir /tmp/minhaestante-2-1-3-homolog --emptyOutDir
npx vite build --config vite.epub-reader.config.ts \
  --outDir /tmp/minhaestante-2-1-3-epub
```

A preparação anterior por `build_android_homologation.sh` gerou somente assets em
`/tmp/minhaestante-homologation.RQeUkH`; a compilação Kotlin/Java foi concluída com:

```sh
android/gradlew -p android :app:compileHomologationKotlin \
  :app:compileHomologationJavaWithJavac --offline --no-daemon \
  -PbackupHomologationAssets=/tmp/minhaestante-homologation.RQeUkH
```

Os seis testes JVM usaram `:app:testHomologationUnitTest` com o mesmo parâmetro de
assets e um init script temporário filtrando somente as duas classes acima.
O filtro via `--tests` foi substituído pelo init script para respeitar a proteção
existente de nomes das tarefas Homologation. Os resultados XML têm 4 + 2 testes,
sem falhas/erros/ignorados.

Avisos de tamanho de chunk/imports e depreciações Android/Gradle permanecem.
`npm run build` não foi usado porque inclui `cap sync android`; TypeScript e
bundles foram executados separadamente. Não houve cap sync, assemble/bundle de
aplicativo, APK/AAB, instalação ou execução no dispositivo.

## K. Verificações pendentes no Android físico

- EPUB: botão acessível, CFI/capítulo da posição ativa, ocultação/reapresentação do
  diálogo sem recarga e retorno com a mesma posição/aparência.
- PDF: captura da página visível, criação sem página confirmada, retorno com a
  mesma página, zoom, deslocamento e renderização estável.
- Áudio: tempo capturado em reprodução/pausa, velocidade e Media3 preservados,
  segundo plano, tela bloqueada e retorno do formulário ao player.
- Teclado, rolagem, foco, Salvar/Cancelar, Voltar físico, descarte e sobreposição
  real entre o WebView principal e os diálogos Android nos dois temas.
- CRUD/reabertura SQLite nativo, concorrência com checkpoints, falhas de gravação,
  troca bloqueada durante edição e isolamento entre bibliotecas sintéticas.
- Permanecem as pendências físicas anteriores de fundação/backup v4. Esta fase
  não declara homologação SQLite/SAF nem repete campanhas desses subsistemas.

## L. Limitações conhecidas

- EPUB/PDF/player mantêm os gates Android anteriores; não há novos leitores Web/PWA.
  A ficha e a Jornada continuam utilizáveis na Web conforme a implementação atual.
- A transferência da solicitação EPUB usa o polling anterior; não é abertura
  instantânea do formulário, mas a referência fica capturada no clique.
- As consultas da Jornada continuam usando `list()` e só mantêm prévias no estado
  da lista. Não foi introduzida paginação SQL ou otimização adicional de contagens
  nesta fase; permanece o custo transitório descrito no relatório 2.1.2.
- O vínculo principal identifica a obra de origem da localização. O domínio atual
  não registra versão do arquivo/edição nesse campo; não há equivalência automática
  entre anexos, livros ou edições, nem navegação para a posição registrada.
- Rascunho não salvo permanece apenas no formulário e não sobrevive a encerramento
  forçado do processo. Há salvamento explícito e confirmação de descarte.
- Nenhuma Citação do Dia na Home, captura de seleção, destaque, salto automático,
  interface de conexões, estatística nova, importação, nuvem ou IA foi antecipada.
