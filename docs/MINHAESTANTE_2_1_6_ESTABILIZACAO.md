# Booknook / MinhaEstante 2.1.6 — Estabilização

17/12/2026, branch `feature/posse-independente`. Workspace iniciado com alterações
das fases 2.1.3–2.1.5, preservadas. Consultados AGENTS.md, contexto, arquitetura e
relatórios 2.1.1, 2.1.1A, 2.1.2, 2.1.3, 2.1.4 e 2.1.5. SQLite v3 e backup v4
mantidos. Sem commit, push, merge, release, publicação, AAB ou limpeza de dados.

O usuário autorizou expressamente gerar/instalar APK e testar o smartphone,
informando **2.1 (Build 34)**. Atualizada somente a homologação existente
`com.booknookapp.homolog`, com o mesmo certificado, por `adb install -r`.
O principal `com.booknookapp` continua em 32 / 2.0-32. APK anterior de homologação
33 / 2.0-33 preservado localmente fora do repositório; artefatos de release não
foram substituídos. Não houve uninstall, `pm clear`, exclusão de biblioteca ou
restauração sobre dados pessoais.

## A. Estado consolidado

Minha Jornada reúne Diário, Citações, Reflexões e Trajetória. Ficha, registros
contextuais, Home e conexões reutilizam os mesmos registros/UUIDs e serviços.
Trajetória incorpora as estatísticas existentes. Registro livre, anotação, citação
e reflexão conservam seus tipos; pergunta em aberto é atributo de reflexão.

Criação/edição com vários livros, principal, texto Unicode/parágrafos, exclusão
confirmada, navegação entre ideias e ficha, reflexão inspirada, encerramento de
pergunta, filtros e eventos de atualização estão cobertos pelas verificações
dirigidas. Citação do Dia exige citação válida com autorização explícita; a
preferência guarda metadados de rotação por catálogo, sem copiar o texto.

## B. Problemas encontrados

- Rodapé das configurações ainda informava v1.0.0 / Build 20.
- Consulta por livro carregava todos os corpos antes de filtrar pelos vínculos.
- Consulta de conexões de uma ideia carregava todo o grafo antes de filtrar os
  dois extremos.
- O runner inicial AndroidX `startActivitySync` ficou bloqueado no MIUI durante a
  remoção da tarefa anterior pela instrumentação. A abertura normal via ADB estava
  funcional. Ajustado somente o teste para iniciar a atividade assincronamente e
  observar seu ciclo de vida, sem flags de depuração no aplicativo.

## C. Correções implementadas

Rodapé **Booknook · v2.1 (Build 34)**; configuração nativa 34 / 2.1 conforme a
autorização adicional do usuário. Não se mudou o package ID ou a assinatura.

`PersonalEntryRepository.list({bookUuid})` aplica subconsulta parametrizada antes
de devolver os corpos, usando o índice existente de `entry_books(book_uuid,
entry_uuid)` e a chave dos registros. Os outros filtros e a ordenação continuam
combinados na mesma consulta/snapshot. O intérprete Web existente reconhece esse
predicado dentro do mesmo CAS, sem novo armazenamento.

`EntryLinkRepository.list(uuid)` consulta os extremos `source_uuid` e `target_uuid`
com seus índices existentes, reúne por UUID e mantém a ordenação anterior. A
consulta sem UUID continua integral para exploração global e validação de ciclos.
Não se mudou DDL, migração, regras de conexão, leitores, player ou backup nesta fase.

## D. Integridade e isolamento

As operações continuam vinculadas ao banco selecionado. O salvamento com livros
e a criação de reflexão inspirada usam a fronteira transacional existente.
Os testes SQLite desktop e Web CAS cobrem rollback, referências, exclusão de livro
sem excluir o texto, reabertura, relações e isolamento. Os novos casos combinam
livro/tipo/favorito/data/etiqueta/busca, livro inexistente e os dois sentidos de
conexão; em SQLite verificam também quantas linhas retornam das consultas.

O teste instrumental adicional usa a interface de produção para criar bibliotecas
novas antes do CRUD. Toda consulta direta de texto/contagem SQLite é restrita ao
UUID recém-criado pelo teste. Uma falha deliberada de trigger é restrita a esse
banco sintético, removida em `finally`; não há leitura de livros/textos pessoais.
O teste restaura a seleção inicial e conserva as bibliotecas sintéticas.

## E. Desempenho

Medição dirigida em SQLite **desktop**, 5.000 registros sintéticos, corpo
`Texto sintético\n` repetido 256 vezes, dez vínculos com um livro, 4.999 conexões e
12 citações autorizadas. Contabilizados bytes UTF-8 de `JSON.stringify(rows)` das
respostas SQL, representando o volume que atravessaria a bridge. Não é medição
de memória/latência do plugin no aparelho, nem campanha de backup de volume.

| Consulta | Antes: ms / bytes SQL | Depois: ms / bytes SQL | Resultado |
| --- | ---: | ---: | ---: |
| Todos os registros | 208 / 24.186.251 | 254 / 24.186.251 | 5.000 |
| Livro com dez registros | 206 / 24.188.182 | 1 / 48.373 | 10 |
| Conexões da primeira ideia | 23 / 949.811 | 1 / 193 | 1 |
| Citações autorizadas | 2 / 58.057 | 2 / 58.057 | 12 |
| Busca textual global | 228 / 24.186.251 | 323 / 24.186.251 | 5.000 |

Tempos de uma execução antes/depois, sujeitos a variação; não constituem SLA.
`EXPLAIN QUERY PLAN` confirmou busca pela chave de `personal_entries` e índice
de `entry_books`. As consultas nativas continuam dentro das transações existentes,
com parâmetros posicionais, sem montar UUIDs em SQL ou criar índices/migrações.

Limitação preservada: listagem/busca global ainda carrega os corpos correspondentes
antes de produzir prévias; a Home lê integralmente as citações elegíveis. A interface
limita cartões/previews, não a coleção persistida. Não houve limite artificial ou
reconstrução antecipada dos adaptadores. Paginação/projeção global continua sendo
uma melhoria futura pertinente para catálogos com muitos textos extensos.

## F. Backup v4

Reutilizada a suíte escalável existente, com seleção de oito verificações e nove
casos não selecionados: ciclo sintético de 100 registros/vínculos/conexões,
compatibilidade v3 embutido → v4 externo, Jornada obrigatória independentemente de
opções de mídia, integridade e cancelamento/falhas. Textos, identidades, âncoras,
vínculos, hashes e recibo são comparados no ciclo exportar/restaurar/reexportar.
Não foram repetidas as campanhas de 1.500/5.000 registros nem o índice >1 MiB.
Sem alteração de contrato, quotas ou checkboxes de backup. Esses testes usam
arquivos/ZIP reais e SQLite desktop; não comprovam SAF físico.

## G. Verificações e resultados

- `npm run lint`: aprovado (TypeScript).
- Jornada: cinco arquivos, **65 testes aprovados**, incluindo as duas regressões
  novas (SQLite e Web CAS).
- Regressões SQLite/transações, leitura deliberada, EPUB/navegação, PDF e áudio:
  cinco arquivos, **50 testes aprovados**.
- Backup escalável dirigido: **8 aprovados, 9 não selecionados**.
- Build público Vite, build UI de homologação e shell EPUB: aprovados.
- `build_android_homologation.sh --apk`: Gradle offline, **BUILD SUCCESSFUL**;
  compilação Kotlin/Java e empacotamento reais, sem `cap sync` ou `|| true`.
- APK: pacote homologação, 34 / 2.1, **18.329.636 bytes**, SHA-256
  `c6ac948282becbdbd094e5596a0b129a71aec5e7ef6071b0fc2298e0b1040421`.
- Certificado SHA-256 igual ao APK instalado anterior:
  `855a6a2bace93549c4d2436f61c1163c858200f00928da902d5b3c73c209135c`.
- Atualização física: `Success`, abertura COLD, primeira instalação e diretório
  de dados preservados; hash do APK instalado idêntico ao compilado.
- Principal: hashes dos quatro APKs e metadados conferidos, todos inalterados.
- Teste instrumental compilado separadamente; resultado físico registrado abaixo
  após a execução. APK de produto não contém hooks de teste nem depuração WebView.

Não foi executada a suíte completa `npm test`; a seleção é intencional conforme
o pedido de estabilização enxuta. Avisos anteriores de chunks/imports Vite,
depreciações Gradle/Media3 e versões XML do SDK não impediram os builds.

## H. Pendências físicas e roteiro

Smartphone conectado: Xiaomi 22101316G. Resultados efetivamente executados devem
ser distinguidos do roteiro abaixo; teste desktop não substitui Android.

Para concluir a homologação manual, somente em biblioteca sintética:

1. Conferir quatro áreas, Meus Registros na ficha e estatísticas da Trajetória.
2. Criar/editar/reabrir os quatro tipos, texto longo e dois livros; testar excluir,
   salvar/cancelar, descarte, Voltar, rolagem e teclado nos dois temas.
3. Criar/remover conexão, percorrer três ideias, voltar, derivar reflexão e encerrar
   pergunta explicitamente. Confirmar atualização sem recarregar.
4. Autorizar/revogar citação na Home, reabrir/retomar e conferir virada do dia.
5. EPUB sintético: navegar, anotar e salvar/cancelar; comparar CFI, capítulo,
   instância/posição, status e progresso antes/depois.
6. PDF sintético: página intermediária com zoom/deslocamento; salvar/cancelar nota
   e comparar página, zoom, renderização, status e progresso.
7. Áudio sintético: anotar tocando e pausado, em velocidades distintas; comparar
   segundos capturados e comprovar ausência de comandos Play/Pause/seek pela nota.
8. Trocar entre duas bibliotecas sintéticas; conferir ausência de registros/quotes
   da outra, reabrir o processo e conferir persistência/vínculos.
9. SAF real: exportar v4 (inclusive sem mídia), conferir `jornada/` e conclusão,
   restaurar em **nova** biblioteca sintética; comparar textos/UUIDs/âncoras/vínculos.
   Cancelar uma operação e confirmar ausência de sucesso parcial.
10. Conferir seis idiomas e Nogueira escura/Carvalho claro com teclado real.

Não homologados fisicamente por testes locais: seleção/permissões SAF, exportação
e restauração v4 por DocumentsUI, leitores contextuais completos, teclado/layout
nos dois temas/seis idiomas, virada diária e comportamento sob encerramento do
processo/segundo plano. Não se declara homologação integral desses fluxos.

## I. Web/PWA

`vite.config.ts` mantém flags digitais desabilitadas; a configuração de homologação
habilita os serviços e ainda exige plataforma/plugin/pacote suportados. A aba Lendo
também depende de disponibilidade e do serviço de acompanhamento. Isso explica parte
das diferenças entre `npm run dev` e Android; não se alteraram gates ou visibilidade.
Revisão de experiência Web/PWA fica para tarefa própria. A Jornada Web conserva
seu domínio IndexedDB/CAS e as mesmas regras.

## J. Riscos para uso pessoal

Não há regressão conhecida introduzida nas verificações executadas. Isso não
equivale a garantia de todos os cenários Android: leitores contextuais e SAF ainda
exigem o roteiro físico. Rascunhos não salvos não sobrevivem a encerramento forçado;
a UI preserva o texto após erro de salvamento e confirma o descarte normal.
Bibliotecas grandes com textos longos ainda têm custo transitório na busca global.
Conservar backup externo verificado antes de adotar a versão no acervo pessoal.

## K. Preparação da homologação 2.1

APK gerado por pipeline isolado, auditado e instalado sob autorização. Android
permanece sem depuração WebView e sem telas diagnósticas. Pacote, certificado,
identidade visual, traduções e serviços anteriores preservados. O script também
gerou o schema runtime e a migração v3 a partir das constantes atuais, evitando
assets antigos. Não houve alteração em release/publicação/assinatura.

Reprodução do teste físico (requer autorização e aparelho de homologação): preparar
assets pelo script; compilar `:app:assembleHomologationAndroidTest` com
`-PbackupHomologationAssets=<assets>` e `-PaudioHomologationTests`; instalar somente
o APK de testes correspondente; executar `JourneyHomologationInstrumentedTest` e
`AudioCheckpointInstrumentedTest` pelo AndroidJUnitRunner. O teste cria dados
sintéticos novos e conserva suas bibliotecas, restaurando a seleção inicial.

## L. Arquivos desta estabilização

- `android/app/build.gradle` — 34 / 2.1.
- `src/screens/SettingsBackupScreen.tsx` — rodapé.
- `src/services/database/personalEntryRepository.ts` — filtro por livro no SQL.
- `src/services/database/entryLinkRepository.ts` — consulta por extremos.
- `src/services/database/personalEntryMemory.ts` — mesmo predicado no Web CAS.
- `src/__tests__/personal_entries.test.ts` — duas regressões dirigidas.
- `android/app/src/androidTestDebug/java/com/booknookapp/JourneyHomologationInstrumentedTest.kt`
  — teste físico isolado da interface/SQLite.
- Este relatório.

Os demais arquivos já modificados das fases 2.1.3–2.1.5 continuam no workspace,
sem commit ou descarte. APKs, hashes auxiliares e logs de execução ficam locais;
nenhuma biblioteca, backup pessoal ou credencial foi adicionada ao repositório.

## Continuação física — 17/12/2026

Retomada confirmada pelo usuário: **Retomar a estabilização 2.1.6**. Alterações
anteriores preservadas. Antes da autorização adicional registrada ao final,
nenhum APK/AAB novo ou atualização de pacote. Após a autorização, atualizado
somente o pacote de testes; sem novo APK do aplicativo, AAB, alteração de versão,
commit/push ou limpeza de dados.

### Verificações executadas

- `npm run lint`: aprovado.
- Cinco arquivos da Jornada: **65 testes aprovados** (personal entries, interface,
  integração contextual, conexões e citação do dia).
- Build público Vite para diretório temporário: aprovado. Não foi utilizado o
  script `npm run build`, que executa `cap sync android || true`.
- Preparação isolada de assets da homologação e shell EPUB: aprovada, sem sync
  ou empacotamento Android. Avisos de chunks/imports Vite mantidos.
- `:app:compileHomologationAndroidTestKotlin --offline --no-daemon`, com os
  assets preparados e `-PaudioHomologationTests`: compilação real aprovada,
  sem empacotamento. O helper também trata retorno JSON ausente sem desreferenciar
  valor nulo. Os APKs existentes conservaram tamanho e data de modificação.
- `git diff --check`: aprovado.

Na primeira execução no Xiaomi 22101316G foi usado o pacote **já instalado**,
selecionando `JourneyHomologationInstrumentedTest` e
`AudioCheckpointInstrumentedTest`: **três testes executados, dois aprovados e
um reprovado**. O runner informa `INSTRUMENTATION_CODE: -1` mesmo com falha;
o resultado é determinado por `FAILURES` e pelos status individuais.

Os dois testes aprovados usam SQLite Android real em diretório sintético
exclusivo: checkpoints/rollback/revisão do áudio e fechamento/seek de descritores.
Isso não comprova CRUD, rollback ou concorrência pela bridge Capacitor da Jornada,
nem reprodução/background/foco do player.

O teste da Jornada falhou com `MainActivity did not resume`, antes de consultar
a seleção inicial ou criar biblioteca/dados. A abertura normal via ADB retornou
`Status: ok`, `LaunchState: COLD`. Uma segunda execução somente da Jornada, com
abertura externa via ADB durante o runner, avançou até `activity resumed`, mas
falhou com `Timeout: startup`. Não chegou ao CRUD nem criou biblioteca sintética.
Não houve verificação funcional da Jornada no aparelho nesta continuação.

### Ajuste local e bloqueio de execução

`JourneyHomologationInstrumentedTest.kt` passa a iniciar a Activity pela identidade
shell via `UiAutomation`, verificando a resposta de `am start -W` e o ciclo real
da Activity. A mudança remove a dependência da abertura por contexto em segundo
plano, que não avançou no aparelho; não se afirma que ela resolve o segundo timeout.
A espera passa a preservar a causa da última falha e registrar somente estado do
documento, existência/quantidade de filhos do root e quantidade de botões de
navegação. Não registra conteúdo da página, títulos ou corpos dos registros.
Nenhum hook, flag de depuração ou mudança no aplicativo de produção.

A revisão automática rejeitou `:app:assembleHomologationAndroidTest`, citando a
regra de `AGENTS.md`: **“Não gerar APK/AAB [...] sem solicitação explícita.”**
Considerou a continuação suficiente para testar, mas insuficiente para gerar um
novo APK de instrumentação. A tarefa rejeitada não foi executada nem contornada.
Naquele ponto, ficou pendente autorização explícita para gerar e atualizar
**somente** `com.booknookapp.homolog.test`. A autorização e a execução posteriores
abaixo superam esse bloqueio; não repetir a solicitação para a mesma ação já
autorizada. O APK do aplicativo permanece o instalado.

Nesta continuação foram alterados apenas o teste instrumental e os documentos
de estabilização/contexto/arquitetura. Os demais arquivos modificados são trabalho
anterior. Persistem as pendências físicas da seção H, incluindo leitores
contextuais, SAF v4, temas/idiomas e retomada/interrupção.

### Execução após autorização explícita

O usuário respondeu **“autorizado”** ao pedido de gerar, instalar e executar
somente o APK de testes da homologação. A revisão automática permitiu a ação
nesse escopo. Executado `:app:assembleHomologationAndroidTest --offline
--no-daemon`, com `-PbackupHomologationAssets=/tmp/minhaestante-continuacao-assets`
e `-PaudioHomologationTests`: **BUILD SUCCESSFUL**, 224 tarefas, três executadas.
Nenhuma tarefa de empacotamento de APK do aplicativo foi solicitada.

Atualização `adb install -r` de `com.booknookapp.homolog.test`: **Success**.
APK instrumental de **460.769 bytes**, SHA-256
`aa078c6c3cd8f34ab85c33a635716bf1a07731a8dea95ce23e115796d41681bb`;
hash do APK instalado idêntico ao compilado. Sem alteração do aplicativo ou
introdução de hooks/depuração em produção.

Executadas as classes `JourneyHomologationInstrumentedTest` e
`AudioCheckpointInstrumentedTest` pelo AndroidJUnitRunner: **OK (3 tests)**,
**46,87 segundos**, status individual zero nos três casos. Não houve abertura
externa auxiliar durante essa execução: o próprio runner iniciou a Activity.

O teste da Jornada passou pelos seguintes cenários no Android real:

- Criação pela interface de biblioteca vazia exclusiva, com tipo `empty` conferido.
- Criação explícita dos quatro tipos de registro e conferência do corpo longo
  Unicode/parágrafos pelo SQLite da biblioteca criada pelo teste.
- Edição e persistência exata do corpo da anotação.
- Reflexão inspirada: trigger de falha restrita ao banco sintético, erro apresentado,
  rascunho preservado e contagem inalterada após rollback pela bridge Capacitor.
  Trigger removida em `finally`; nova tentativa salva reflexão e conexão juntas.
- Retorno à citação original, fechamento do detalhe e citação autorizada na Home.
- Exclusão confirmada do registro livre e preservação dos demais registros.
- Recriação da Activity, contagem/corpo preservados e `PRAGMA foreign_key_check`
  sem violações no banco sintético.
- Segunda biblioteca sintética vazia, ausência dos registros da primeira e retorno
  à primeira com a edição preservada. Seleção inicial restaurada em `finally`;
  as duas bibliotecas sintéticas foram conservadas para inspeção.

Os testes de áudio aprovaram novamente checkpoints/rollback/revisão em SQLite
Android e fechamento/seek sem fechar o descritor gerenciado original, em fixture
exclusiva. Não se testou reprodução de mídia nem concorrência com a bridge.

Comparação antes/depois de versões, datas de instalação/atualização, diretório
de dados e hashes de todos os APKs dos aplicativos: **idênticos**. Principal
32 / 2.0-32 com quatro APKs preservados; homologação 34 / 2.1 com APK
`c6ac948282becbdbd094e5596a0b129a71aec5e7ef6071b0fc2298e0b1040421`
preservado. Abertura normal final da homologação: `Status: ok`, `LaunchState: COLD`.
Nenhum texto ou banco pessoal foi consultado diretamente pelo teste.

**Limites:** o CRUD nativo dirigido passou; isso não encerra a homologação integral.
Não foram exercitados livros múltiplos/localizações em leitores, captura durante
PDF/EPUB/áudio, SAF v4 físico, revogação/virada diária da citação, seis idiomas,
teclado/temas, concorrência/migração pela bridge ou morte do processo. A reabertura
automatizada usa `Activity.recreate()`. As verificações desktop anteriores não
foram repetidas, pois não houve alteração em código JavaScript/SQL do produto.
