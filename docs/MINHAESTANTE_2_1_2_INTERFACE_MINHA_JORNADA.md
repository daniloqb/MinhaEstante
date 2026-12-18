# Booknook / MinhaEstante 2.1.2 — Interface Minha Jornada

Implementação em 17/12/2026 na branch `feature/posse-independente`, inicialmente
sem alterações locais. Pronta para homologação funcional Android; os resultados
abaixo são de React, SQLite desktop, Web CAS e Chrome desktop isolado.

Não foram gerados APK/AAB, executados commit/push/merge, alteradas versões,
assinatura, bibliotecas pessoais ou artefatos da versão 2.0-33. Fases anteriores,
esquema SQLite v3 e formato de backup v4 preservados. A Fase 2.1.3 não foi iniciada.

## A. Navegação Minha Jornada

O item na posição de Estatísticas passa a apresentar **Minha Jornada**, com ícone
`NotebookPen`. `ESTATISTICAS` e `nav.stats` permanecem como identidades internas.
O cabeçalho e a barra inferior existentes são reutilizados. Uma navegação interna
em duas colunas nas telas pequenas e quatro nas maiores dá acesso a Meu Diário,
Minhas Citações, Minhas Reflexões e Minha Trajetória. Não há segunda barra principal.

## B. Meu Diário

Linha do tempo dos quatro tipos, inicialmente dos mais recentes aos mais antigos.
Oferece busca textual com pequeno debounce, filtro por tipo, favoritos e inversão
da ordem cronológica. Os cartões mostram tipo, data, prévia, obras, etiquetas e
favorito. Há estados de carregamento, erro com nova tentativa, ausência de
resultados e convite para o primeiro registro; nenhum conteúdo fictício é criado
pelo produto.

React conserva prévias de até 420 unidades UTF-16, em vez dos textos integrais da
coleção. A apresentação começa em 20 cartões e cresce em blocos de 20 por ação
explícita. Os vínculos dos cartões visíveis são consultados progressivamente.
O texto integral é obtido pelo UUID somente ao abrir um registro.

## C. Criação, edição e consulta dos quatro tipos

`PersonalEntryForm` é compartilhado por anotação, citação, reflexão e registro
livre. Inclui texto, etiquetas, favorito, vínculos e localização opcional conforme
`ReadingAnchor`: página física/PDF, capítulo/referência, segundos de áudio ou CFI.
Citações têm atribuição de autor/obra e **Exibir na Citação do Dia**, desmarcada na
criação e habilitada somente por escolha explícita. Somente reflexões oferecem
**Pergunta em aberto**. Trocar o tipo desmarca as opções exclusivas do tipo anterior.

O corpo não é aparado, normalizado nem convertido: Unicode, espaços, parágrafos e
quebras de linha são enviados integralmente ao domínio. A criação é automática e
sua data permanece na edição. As validações de `validateEntry` são reutilizadas.

A visualização completa apresenta criação, alteração quando diferente, texto
integral, autoria, obras, localização, etiquetas e os indicadores pertinentes.
Permite editar, voltar e excluir com confirmação clara. A exclusão usa o serviço
existente e conserva livros e outros registros; suas cascatas removem os vínculos
do registro excluído.

O formulário usa diálogo modal rolável limitado à altura dinâmica da janela,
campos em fonte de 16 px e ações Salvar/Cancelar no rodapé do formulário. Cancelar,
Escape e o fluxo de cancelamento usado pelo Voltar da aplicação pedem confirmação
se houver alterações. Na Web há também proteção `beforeunload`. Uma trava síncrona
impede submissões duplicadas antes mesmo do próximo render; os campos ficam
bloqueados durante a gravação. Erros mantêm o formulário e o rascunho disponíveis.
Não há autosave nem persistência paralela de rascunhos.

## D. Vínculos manuais com livros

A seleção usa o catálogo já carregado pela aplicação, pesquisa título/autor e
permite nenhum, um ou vários livros. Exibe resultados progressivamente e permite
remover associações e escolher ou desmarcar o livro principal. UUIDs ambíguos do
catálogo não são oferecidos para novos vínculos, conforme a restrição do domínio.
As obras associadas podem abrir sua ficha pela navegação existente.

`PersonalEntryService.saveWithBooks` combina conteúdo, remoções, inclusões e
principal na mesma transação existente, reutilizando os repositórios. Falhar um
vínculo desfaz toda a gravação. Vínculos mantidos conservam UUID e criação;
conexões com outros registros não são reescritas. `EntryBookRepository.makePrimary`
aceita `null` para desmarcar o principal com o mesmo UPDATE já existente.
Não há SQL novo, novo esquema, migração ou CRUD de banco em componentes React.

## E. Minhas Citações

Consulta exclusivamente `quote`, com busca, favoritas, ordenação, ação Criar
citação e acesso à consulta/edição/exclusão completas. Os cartões de papel usam a
tipografia serifada existente e mostram autoria atribuída ou a da obra principal
(ou primeira associada), livros, referência, localização, favorito e elegibilidade.
Não há internet, geração de citações, seleção diária ou mudança da Home neste fluxo.

## F. Minhas Reflexões

Consulta exclusivamente `reflection`, com busca, favoritas, ordenação e filtro
Perguntas em aberto. A criação já seleciona reflexão. Os cartões mostram prévia,
data, obras, etiquetas, favorito e pergunta em aberto quando marcada. O detalhe
preserva todos os parágrafos. A interface de conexões não foi antecipada.

## G. Minha Trajetória

Reutiliza `StatsScreen` com a propriedade `embedded`, ocultando apenas seu
cabeçalho e margens externas quando dentro da Jornada. Indicadores, gráficos,
rankings, agrupamentos e cálculos anteriores permanecem no mesmo componente.
`BookStorage.computeStats` e o objeto `stats` fornecido por `App` não foram alterados.
Não foram acrescentadas estatísticas.

## H. Persistência e isolamento entre bibliotecas

Todas as leituras e gravações passam por `PersonalEntryService` e pelos adaptadores
anteriores: SQLite no Android e snapshot IndexedDB/CAS na Web. O novo salvamento
usa o mesmo contexto transacional e o fence de operações do catálogo. As alterações
aparecem após confirmação de persistência; não se grava texto em localStorage.

A tela só é montada após o bootstrap atual da aplicação. Cada catálogo possui
chave React própria: mudar a identidade limpa filtros, seleção, textos e diálogos
da tela anterior. Efeitos cancelados e verificações da identidade atual descartam
respostas atrasadas, inclusive de abertura e mutações. No Android, permanece a
política existente de troca com fence e recarga do processo, sem redirecionar um
serviço vivo para outra base.

O IndexedDB real conservou citação, corpo exato e vínculo após recarga no Chrome
isolado. O teste React comprova descarte de resposta atrasada ao mudar o catálogo;
os testes anteriores da fundação continuam verificando o isolamento das bases.
Esses resultados **não comprovam funcionamento nativo Android**.

Os registros são salvos nas mesmas tabelas já contempladas pelo backup escalável.
Não houve alteração de formato v4, leitores de backup, exportadores ou restauradores.

## I. Traduções e temas

`journey` é uma seção tipada de `Translations`, consumida pelo `useI18n` existente.
Áreas, tipos, ações, campos, filtros, validações e mensagens novas estão presentes
nos seis idiomas: pt-BR, en-US, es-ES, fr-FR, de-DE e it-IT. As novas telas não têm
frases de interface fixas em português. Os textos históricos das estatísticas
foram preservados, inclusive os que anteriormente já eram fixos em português.

`PaperCard`, `WoodTopAppBar`, paletas, fontes e navegação existentes foram
reutilizados. Chrome desktop conferiu Nogueira escura em 390 px e Carvalho claro
em 360 px, sem transbordamento horizontal. Isso não simula o teclado Android.

## J. Testes executados e resultados

Somente dados sintéticos foram usados. Não houve campanha completa da suíte.

| Verificação | Resultado |
| --- | --- |
| Vitest dirigido, quatro arquivos abaixo | **65 aprovados**, incluindo nove testes novos |
| `npm run lint` (`tsc --noEmit`) | Aprovado |
| Build Web/PWA por Vite, saída em `/tmp/minhaestante-2-1-2-web` | Aprovado |
| Build de UI de homologação por Vite, saída em `/tmp/minhaestante-2-1-2-homolog` | Aprovado |
| Chrome desktop, perfil temporário exclusivo, IndexedDB real | 14 verificações aprovadas |
| `git diff --check` | Aprovado |

Comando dirigido:

```sh
npx vitest run src/__tests__/journey_interface.test.tsx \
  src/__tests__/personal_entries.test.ts \
  src/__tests__/navigation_and_i18n.test.ts \
  src/__tests__/ownership.test.ts --maxWorkers=1 --no-file-parallelism
```

Os nove testes novos cobrem salvamento atômico/rollback em SQLite desktop e Web
CAS; vínculos e principal sem perder identidades; CRUD pela interface; quatro
tipos; Unicode e textos longos; elegibilidade inicialmente desmarcada e seleção
explícita; pergunta exclusiva de reflexão; abertura de obra; confirmação de
exclusão; rascunho após erro; submissão duplicada; cancelamento com confirmação;
consulta por tipo/pergunta; carregamento progressivo; busca; respostas atrasadas;
reutilização das estatísticas e presença de traduções nos seis idiomas.

O Chrome isolado verificou quatro áreas em tela pequena, ausência de overflow,
abertura de modal, elegibilidade desmarcada, rolagem do formulário, confirmação
de descarte, manutenção do rascunho, salvamento explícito, visualização integral e
vínculo, recarga IndexedDB, corpo exato e preferência persistidos, estatísticas
com cabeçalho único e os dois temas. Não foi acessado perfil pessoal do navegador.

Os dois builds usam as configurações existentes, com saída temporária:

```sh
npx vite build --outDir /tmp/minhaestante-2-1-2-web
npx vite build --config vite.app-homologation.config.ts \
  --outDir /tmp/minhaestante-2-1-2-homolog
```

Permanecem avisos de tamanho de chunk e de imports dinâmicos/estáticos. Não há
falha de build. `npm run build` não foi chamado porque inclui `cap sync android`
e escreve assets nativos; TypeScript e ambos os bundles foram verificados
separadamente. Não houve sync, Gradle, compilação nativa, APK/AAB ou instalação.

## K. Pendências de homologação Android

- Escrita longa com teclado aberto, rolagem, foco e acesso a Salvar/Cancelar no
  WebView real; Voltar físico durante edição e confirmação de descarte/exclusão.
- CRUD e reabertura após encerramento do aplicativo usando o plugin SQLite nativo,
  incluindo falhas de gravação e concorrência com outras operações do catálogo.
- Troca de bibliotecas sintéticas, reabertura e isolamento da Jornada no aparelho.
- Validação física das preferências de citações/reflexões, seleção de múltiplos
  livros e livro principal, temas e consulta de estatísticas.
- Permanecem as pendências físicas anteriores da fundação/backup v4; esta entrega
  de interface não declara sua homologação SAF/SQLite nem refaz esses subsistemas.

## L. Limitações e arquivos

O carregamento progressivo limita os cartões e mantém somente prévias no estado
React. **A consulta existente `list()` ainda lê os registros correspondentes
inteiros no serviço antes de produzir essas prévias**; não foi introduzida paginação
SQL nem alterado o intérprete Web nesta fase. Bibliotecas muito grandes ainda
podem ter custo transitório de memória/consulta. Não se afirma teste de desempenho
com milhares de textos no Android.

Rascunhos não salvos não sobrevivem a encerramento forçado do processo. A proteção
é confirmação de saída e salvamento explícito, conforme o escopo. Etiquetas novas
usam vírgulas como separador; etiquetas preexistentes ficam intactas se o campo
não for modificado. Navegar à ficha de uma obra usa a sobreposição anterior da
aplicação; ao retornar, a Jornada é remontada em Meu Diário.

Sem Citação do Dia na Home, captura nos leitores, player contextual, card na ficha,
interface de conexões, importação de anotações, nuvem, IA ou novos gráficos.

Arquivos de implementação:

- `src/screens/JourneyScreen.tsx`.
- `src/components/journey/PersonalEntryForm.tsx` e `JourneyDialog.tsx`.
- `src/App.tsx` e `src/components/NavigationBottomBar.tsx`.
- `src/screens/StatsScreen.tsx` (somente incorporação visual).
- `src/services/journey/PersonalEntryService.ts` e
  `src/services/database/entryBookRepository.ts` (salvamento e principal).
- `src/i18n/journey.ts`, `translations.ts` e `types.ts`.
- `src/__tests__/journey_interface.test.tsx`.
- Este relatório.
