# MinhaEstante 2.0 — Fase 5.5.2: Estante e filtros independentes

Implementação e verificação local em **16/12/2026**, branch
`feature/posse-independente`, base observada na conferência final `f46ac08`.
**Concluída com aceitação funcional do usuário em 16/12/2026**, após geração,
auditoria e instalação autorizadas na homologação. O usuário confirmou:
“tudo funcionou corretamente”. A instalação e a observação limitada pelo agente
estão registradas no adendo final, separadas desse aceite. Trabalho anterior
preservado; nenhum commit/push executado pelo agente.

## Diagnóstico e implementação

O `App` mantinha um único estado de agrupamento, ordenação, modo de visualização,
busca e filtros avançados para as abas da Estante. `BookStorage` persistia apenas
modo/agrupamento/ordenação em chaves globais. O atalho da Home ainda limpava os
filtros. `HomeScreen` tinha as prateleiras de capas e a lista, sem agrupamento
Nenhum; a ordenação já acontecia antes da apresentação. A barra de abas era
duplicada em Emprestados, sem Lendo nessa cópia. O botão Lendo consultava o serviço
correto, mas formatava a quantidade entre parênteses e com outro estilo.

`ShelfTabs` reutiliza a barra existente em Estante e Emprestados, na sequência
**Meus Livros → Lendo → Lido → Quero Ler → Emprestado**. `ShelfTabButton` concentra
os mesmos estilos de botão/contador anteriores. O botão Lendo conserva seu gate
e sua contagem por `ReadingTrackingService`; a quantidade não vem de
`status_leitura`. Agora usa o mesmo contador, inclusive zero, sem parênteses.
Os demais contadores continuam contando o catálogo inteiro pelos critérios
existentes, independentemente dos filtros de apresentação.

O gate de Lendo não foi ampliado para Web/PWA. Nesses ambientes, a aba continua
ausente. A tela própria Lendo, seus cards, ordem do serviço e controles não foram
alterados. Em Emprestados, a barra compartilhada inclui o acesso gated a Lendo;
critérios de empréstimo, histórico, métricas e ações permanecem os anteriores.

Agrupamento oferece **Nenhum, Ano de leitura, Autor e Gênero**. A opção Nenhum
também está no seletor já existente de Configurações, com o mesmo estilo. Foram
adicionados os novos rótulos nas seis línguas, incluindo o nome singular
Emprestado somente para a aba; outros cabeçalhos de empréstimos foram preservados.

No modo **Capas + Nenhum**, uma única CSS Grid usa
`repeat(auto-fill, minmax(108px, 1fr))`, sem títulos de grupo/prateleiras ou
carrosséis. Reutiliza `BookCoverView` em **108 × 160**, abertura por clique/teclado
e menu de contexto. O número de colunas resulta da largura disponível. A opção
Lista continua disponível e conserva seus cartões; não foi substituída por outro
design. Ano/Autor/Gênero no modo Capas continuam em prateleiras horizontais.

Os predicados e comparadores foram extraídos de `App` para funções puras em
`features/shelf/presentation.ts`, sem alterar seus corpos. O agrupamento foi
extraído de `HomeScreen` da mesma forma, acrescentando apenas o caso sem grupos.
A coleção inteira é filtrada e ordenada antes de formar linhas da grade. Título
continua usando `localeCompare` crescente. Data de leitura conserva a regra
existente: mês crescente, depois ano crescente; registros sem mês/ano válidos
ficam ao final com ordem estável. Grupos de ano continuam em ordem decrescente.
Lido usa ano de leitura, sem substituí-lo pelo de publicação. Nas outras abas,
o agrupamento por ano conserva o fallback de publicação anterior; não grava nem
inventa um ano de leitura no cadastro.

Ao abrir a ficha a partir da Estante, a posição vertical é guardada em memória e
restaurada ao voltar. Isso cobre a remontagem da grade; não cria histórico de
leitura ou escreve dados do livro.

## Preferências e transição

O serviço existente **BookStorage** ganhou leitura/gravação de preferências
versionadas. Não foi criado outro serviço de armazenamento. Helpers puros em
`storage/shelfPresentation.ts` definem padrões, aliases e validação. Chaves:

```text
minha_estante_shelf_v1:<ID do catálogo codificado>:<aba>
```

`todos` e `meus_livros` representam a mesma aba e compartilham uma preferência.
O identificador legado `ebook` continua aceito separadamente, sem nova aba visual.
Cada registro contém agrupamento, ordenação, Capas/Lista, busca, ano, gênero,
nota mínima e formato. A seleção aplicável a uma aba não passa às demais.
Limpar filtros restaura somente os padrões da aba atual, conservando a escolha
Capas/Lista. Reabrir pelo atalho da Home também conserva os filtros da aba.

A carga inicial acontece **depois** da resolução do catálogo pelo bootstrap SQLite
existente, antes de liberar a interface. Não se lê/migra preferência da biblioteca
original como se pertencesse ao catálogo restaurado. A troca de biblioteca continua
usando a seleção/recarga existentes, sem retarget de repositórios nesta fase.
Os controles de apresentação existentes em Configurações afetam a última aba
selecionada da Estante, sem voltar a gravar uma escolha global para todas.

| Aba sem escolha anterior | Agrupamento | Ordenação/apresentação |
| --- | --- | --- |
| Meus Livros | Nenhum | Título crescente; Capas em grade |
| Lido | Ano de leitura | Data de leitura com a direção existente; Capas |
| Quero Ler | Nenhum | Título crescente; Capas em grade |
| Lendo | Comportamento existente | Serviço, cards e ordem preservados; sem controles novos |
| Emprestado | Comportamento existente | Ativos e busca vazia; persistem depois as escolhas Ativos/Histórico e busca |

Escolhas globais antigas não informam de qual aba vieram. A transição aproveita
valores persistidos **uma única vez, somente em Meus Livros do catálogo original**,
quando ainda não existe seu registro novo. As demais abas e bibliotecas recebem
seus próprios padrões. Os valores antigos não são apagados nem reaplicados após
uma escolha nova. Assim, uma escolha legada explícita pode prevalecer sobre o
novo padrão inicial em Meus Livros; não é um reset silencioso das preferências.

Preferências inválidas/desconhecidas usam os padrões validados sem bloquear o
acesso aos livros. Se localStorage estiver indisponível/cheio, o estado da tela
continua utilizável em memória, mas não se garante persistência após encerrar o
processo. São opções locais de apresentação: não entram nos contratos de backup
ou no modelo bibliográfico e não alteram tabelas/migrações SQLite.

## Respostas A–M

| Item | Resultado e alcance |
| --- | --- |
| A — Sequência? | Barra compartilhada na ordem solicitada em Estante/Emprestados; Lendo conserva o gate Android existente. |
| B — Contador Lendo? | Mesmo componente/estilos dos outros, sem parênteses, mantendo a consulta ao acompanhamento explícito. |
| C — Nenhum? | Disponível nos seletores existentes, com rótulos nas seis línguas. |
| D — Grade responsiva? | Implementada no modo Capas/Nenhum. Chrome sintético conferiu duas colunas a 390 px e sete a 1024 px, sem overflow; a observação Android encontrou capas em duas colunas. Aceitação funcional informada pelo usuário. |
| E — Agrupamentos anteriores? | Corpos dos algoritmos preservados; ano, primeiro autor/gênero, rótulos de ausência e prateleiras horizontais mantidos. |
| F — Independência? | Agrupamento, ordem, modo e filtros avançados separados por aba; Emprestados conserva separadamente busca e Ativos/Histórico. Lendo não recebe filtros fictícios. |
| G — Padrões? | Meus Livros/Quero Ler Nenhum + Título; Lido Ano + Data de leitura. Escolhas próprias/legadas elegíveis prevalecem conforme a transição acima. |
| H — Persistência? | Gravação local versionada, carga após bootstrap; testes de recarga de módulos e da aplicação desktop passaram. O agente não executou um cenário físico de alteração de filtros e reinício. O aceite do usuário não discrimina esse cenário. |
| I — Biblioteca ativa? | Chaves por catálogo e aba, resolução antes da carga, aliases consistentes. Testado com destinos sintéticos e catálogo do processo simulado; sem nova troca física. |
| J — Lendo/Emprestado? | Critérios e ações preservados. Lendo muda apenas o botão de navegação; Emprestados passa a lembrar seus controles existentes. Sem ensaios de leitura/reprodução/devolução. |
| K — Testes? | 14 dirigidos, TypeScript, builds público/homologação/shell, tarefas Kotlin/Java, Chrome isolado e diff-check; detalhes abaixo. |
| L — Android físico? | APK 5.5.2 gerado/auditado e instalado com Success, hash relido idêntico e abertura COLD. Observação somente de leitura da Estante pelo agente; aceite funcional posterior pelo usuário. |
| M — Limitações? | Armazenamento indisponível não persiste; preferências são locais e não são transportadas pelo backup. Grade sem virtualização/campanha com acervos enormes. Os cenários A–E não foram executados integralmente pelo agente; fase encerrada com o aceite do usuário. |

O briefing atual informa que o gerenciamento de bibliotecas já está homologado.
Essa aceitação foi respeitada; não se reabriu sua campanha nem se atribuem a esta
execução testes físicos de criação/exclusão.

## Verificação executada

- `npm test -- src/__tests__/shelf_presentation.test.tsx src/__tests__/book_cover_accessibility.test.tsx --maxWorkers=2`:
  **14 aprovados em dois arquivos** (12 da fase e dois de acessibilidade das
  capas). Defaults, transição, independência, aliases, persistência/reabertura,
  catálogo do processo, campos inválidos/falha de storage, seleção/ordenação
  global, agrupamentos anteriores e componentes. A sequência de cinco abas usa
  gate simulado; o botão real Lendo foi renderizado em SSR com contador zero.
  SSR não executa efeitos/consulta nativa nem comprova valores do aparelho.
- `npm run lint` aprovado. Preparador de homologação **sem `--apk`** aprovado:
  TypeScript, aplicação, shell EPUB e tarefas Kotlin/Java (`UP-TO-DATE`, sem mudança
  nativa). Assets em `/tmp/minhaestante-homologation.TBIrmu`; **BUILD SUCCESSFUL**.
  Build público Vite/PWA também aprovado em `/tmp/minhaestante-552-public`.
  Auditoria dos bundles confirmou preferências/grade nos dois e os registros
  nativos de PDF/EPUB/áudio/ativação apenas na homologação, ausentes dos 14 JS públicos.
- Chrome isolado, perfil temporário, **40 registros sintéticos** e rede externa
  bloqueada: padrões, agrupamentos e ordenações independentes ao alternar abas;
  recarga da aplicação conservou as escolhas; busca de Meus Livros não afetou
  Lido e permaneceu ao retornar pelo atalho da Home; Ativos/Histórico foi conservado
  após sair/voltar de Emprestados. Grade em 390/1024 px com capas 108 × 160,
  coleção globalmente ordenada e sem overflow horizontal. Abrir uma ficha e voltar
  conservou a rolagem em **500 px**. Capturas inspecionadas. É o build público:
  Lendo permanece oculto pelo gate, portanto não é prova das cinco abas no Android.
- Comparação com o estado anterior: **80 arquivos preservados**, abrangendo Home
  dinâmica, leitores, backups, código nativo e componentes de capas/prateleiras.
  Predicados/comparadores e agrupamentos extraídos sem mudança nos corpos;
  `ReadingArea` difere somente pela importação e retorno do botão de navegação.
  `git diff --check` aprovado.

Essas verificações pertencem à preparação, ainda sem APK/instalação naquele
momento. O empacotamento e a atualização autorizados ocorreram depois, conforme
o adendo. Não repetidas campanhas de Home dinâmica, backup, leitores, áudio ou
exclusão de bibliotecas. Sem SQL/DDL, cap sync, AAB, mudança de versão/assinatura,
alteração do pacote principal, dados pessoais usados como fixture, limpeza,
commit ou push. Avisos existentes de bundle grande/depreciações Gradle continuam
sem impedir os builds.

Os cenários físicos A–E do briefing não foram executados integralmente pelo
agente. A confirmação posterior do usuário encerra funcionalmente esta fase,
sem atribuir ao seu relato testes individuais que ele não descreveu.

## Arquivos e evidências

Alterados: `App.tsx`, `HomeScreen.tsx`, `LoansScreen.tsx`, retorno de navegação de
`ReadingArea.tsx`, `FilterModal.tsx`, opção Nenhum em `SettingsBackupScreen.tsx`,
`BookStorage`, união de apresentação `GroupByMode` e rótulos/tipos i18n. Novos:
`ShelfTabs.tsx`, `ShelfTabButton.tsx`, `features/shelf/presentation.ts`,
`storage/shelfPresentation.ts` e `shelf_presentation.test.tsx`. Relatório, contexto
e arquitetura atualizados.

Evidências sintéticas fora do repositório:
`/tmp/minhaestante-552-tests-final.log`, `...-lint.log`, `...-homologation.log`,
`...-public.log`, `...-preservation.json`, `...-bundles.json` e `/tmp/minhaestante-552-browser/`
(`result.json`, `grid-390.png`, `grid-1024.png`, scripts/logs). Nenhuma dessas
fixtures/capturas foi adicionada ao repositório.

## Geração, instalação autorizada e aceitação — 16/12/2026

Após o pedido explícito **“instale o apk”**, o preparador existente foi executado
com `--apk`: **BUILD SUCCESSFUL**, incluindo TypeScript, aplicação, shell EPUB e
empacotamento Android. Assets separados em
`/tmp/minhaestante-homologation.FkTcyy`, sem cap sync. Os testes dirigidos
anteriores não foram repetidos, pois não houve nova alteração funcional.

APK `com.booknookapp.homolog`, **32 / 2.0-32**, **16.805.005 bytes**, SHA-256
`f879716fa265de0d91e023794287f780ddfff00e860c373080741fb11d6dffb1`.
Versão e certificado iguais aos da homologação instalada antes da atualização.
A auditoria aprovou assinatura, identidade, CRC, gates e depuração nativa/WebView
desativada. Os **54 arquivos Web e quatro do shell** são idênticos aos assets
verificados na preparação. Licenças presentes; sem servidor externo, permissão
ampla de armazenamento ou bancos/backups/mídias nos assets.

`adb install --no-streaming -r`: **Success**. O APK relido após atualizar tem o
mesmo tamanho e SHA-256 do auditado. MainActivity com **Status: ok / COLD** e
processo ativo. Versão, certificado, instalação original e diretório de dados da
homologação preservados. APK e metadados comparados de `com.booknookapp` ficaram
inalterados; o pacote principal não foi atualizado.

A observação somente de leitura por acessibilidade encontrou a sequência de
cinco abas na árvore da Estante, com Emprestado fora da área visível da barra,
contador Lendo sem parênteses e capas dispostas em duas colunas. O agente não
alternou filtros, abriu fichas/leitores nem executou um cenário de persistência
de preferências com reinício. Não foram guardados títulos ou conteúdo dos livros
nessa evidência, nem consultado/extraído banco privado.

Depois da instalação, o usuário informou **“tudo funcionou corretamente”**.
Essa confirmação registra a **aceitação funcional e o encerramento da 5.5.2**.
O relato não detalha os cenários individuais A–E; não se atribui ao agente sua
execução. Nenhuma nova fase foi iniciada. Neste registro final foram alterados
somente relatório, contexto e arquitetura; sem repetição de testes funcionais.

Evidências locais: `/tmp/minhaestante-552-apk-build.log`,
`/tmp/minhaestante-552-apk/` (APK auditado, SHA-256 e `audit.json`) e
`/tmp/minhaestante-552-install/` (`before.json`, `after.json`, `outcome.json`,
`install.log`, `launch.log`, APKs relidos e `ui-observed.json` sem conteúdo dos
livros). Sem uninstall, limpeza de dados, edição de cadastros, importação,
restauração, troca/exclusão de biblioteca, AAB, alteração de versão/assinatura,
commit ou push pelo agente.
