# Booknook / MinhaEstante 2.1.5 — Conexões de Minha Jornada

Implementação local de 17/12/2026 na branch `feature/posse-independente`.
O workspace já continha alterações não commitadas das fases 2.1.3 e 2.1.4;
essas alterações foram preservadas. Pronta para homologação Android, sem teste físico.

Sem commit, push, merge, release, APK/AAB, instalação, mudança de versão/assinatura,
limpeza de dados, exclusão/restauração de bibliotecas ou uso de bibliotecas pessoais.
SQLite v3 e backup v4 não foram alterados. A Fase 2.1.6 não foi iniciada.

## A. Interface de conexões

O detalhe compartilhado `PersonalEntryDetail` apresenta **Conexões**, com grupos
**Inspirado por**, **Inspirou** e **Relacionado a**. Cada cartão identifica o tipo
da outra ideia, prévia de até 260 unidades UTF-16, obra principal/associada quando
disponível e ações Abrir ideia/Remover conexão. A apresentação começa em 20 relações
e cresce por ação explícita. O texto integral é consultado ao abrir o registro.

Sem relações há uma mensagem discreta e **Conectar ideia**. Carregamento, erro e
nova tentativa são tratados. Paletas, cartões, fontes e diálogos anteriores foram
reutilizados; os textos novos estão nos seis idiomas existentes.

## B. Sentido dos vínculos

O contrato continua sendo `source inspired_by target`: a ideia de origem foi
inspirada pela de destino. No detalhe de source, target aparece em Inspirado por;
no detalhe de target, source aparece em Inspirou. A consulta inclui ambos os lados.

`related` conserva a direção armazenada. A apresentação usa Relacionado a com
identificação de Entrada/Saída. Não se insere uma relação recíproca automática,
nem se fundem duas relações direcionais legítimas em uma só.

Autoassociação, duplicatas e ciclos de inspiração continuam sendo recusados por
`EntryLinkRepository`. Ciclos legítimos de `related` continuam permitidos. A UI
somente antecipa a autoassociação ocultando o registro atual no seletor; não
reimplementa o algoritmo de ciclos nem as regras de integridade no React.

## C. Criar e remover

**Conectar ideia** abre um seletor compacto com busca textual, tipo e livro por
UUID. A lista usa `PersonalEntryService.list`, guarda apenas prévias no estado e
exibe 20 resultados por vez, com obras e tipo. O próprio registro não é oferecido.

Depois de selecionar, o usuário escolhe **Esta ideia foi inspirada pela ideia
selecionada** ou **Relacionado a**, lê a descrição da direção e confirma. A origem
é sempre o registro aberto; não há opção inversa ambígua nesta entrega.

A confirmação usa `connect`. Erros de duplicidade, ciclo e registro indisponível
recebem mensagens traduzidas, preservando seleção, filtros e tipo escolhido.
A trava de submissão impede gravações repetidas enquanto a operação está pendente.

**Remover conexão** pede confirmação de que apenas o vínculo será removido. Usa
`disconnect`, mantendo os dois textos e seus vínculos com livros. A UI só confirma
a remoção após sucesso do serviço; erros permitem nova tentativa. Os consumidores
são atualizados por `personal-entries-changed`, sem recarregar a aplicação.

## D. Nova reflexão inspirada

Citações e reflexões oferecem **Criar reflexão a partir desta ideia**. O mesmo
`PersonalEntryForm` é aberto com tipo reflection, corpo vazio e sem copiar a
localização ou o texto original. Nesta ação o seletor de tipo fica restrito à
reflexão. Citações/nota/registro livre continuam com os formulários anteriores.

Se houver obra principal ou associada disponível, apenas uma é sugerida de forma
visível, com aviso de que o usuário pode remover ou acrescentar vínculos. Não se
copiam silenciosamente todos os livros. O formulário mantém etiquetas, favorito,
Pergunta em aberto, salvamento explícito, proteção de rascunho e erros anteriores.

`PersonalEntryService.createInspiredReflection` é a única operação coordenada nova:
na mesma transação existente, confere o registro original, cria a reflexão e seus
vínculos/principal e insere `nova reflexão inspired_by registro original` pelo
repositório já existente. Falha na relação desfaz também a reflexão e seus vínculos.
Não há gravação parcial apresentada como sucesso. A UI abre a reflexão criada
após persistir e conserva o retorno à ideia original.

## E. Perguntas em aberto e encerramento

O filtro Perguntas em aberto de Minhas Reflexões foi mantido. O detalhe permite
explorar relações, derivar outra reflexão e **Encerrar pergunta em aberto**.
O encerramento usa somente `update(uuid, { openQuestion:false })`: texto, criação,
vínculos e registros anteriores permanecem. Apenas a data de alteração segue o
comportamento normal do domínio.

Criar uma resposta/reflexão não encerra a pergunta original. A decisão é explícita.
Não há tabela de histórico nova nem atribuição retroativa de que toda reflexão
com openQuestion false já foi uma pergunta.

## F. Exploração e navegação

**Explorar conexões**, em Meu Diário, restringe a lista aos UUIDs que participam
como origem ou destino das relações. Os filtros usuais continuam disponíveis;
Mostrar todos os registros desativa essa restrição. Permanecem as quatro áreas
aprovadas; não existe quinta aba ou grafo de nós/arestas.

`useEntryNavigation` controla a navegação por UUID dentro do diálogo atual.
Voltar retorna à ideia anterior, inclusive em revisitas/ciclos de relações. O
histórico é limitado à origem e às 63 visitas recentes; não se abre outro diálogo
por conexão seguida. Se um registro anterior deixou de existir, o retorno o ignora.

Abrir a ficha de uma obra guarda apenas UUIDs e estado de apresentação em memória
no provider de Jornada já existente. Ao retornar, o registro e seus vínculos são
reconsultados no catálogo. Busca, área e filtros da Jornada são restaurados.
A consulta por obra também é reaberta no contexto de origem. `App` mantém um
histórico limitado de 32 fichas relacionadas e resolve o livro atual pelo ID/UUID
ao voltar, sem reutilizar campos antigos ou livros já excluídos.

As conexões também estão disponíveis no detalhe compartilhado da citação aberta
pela Home. A rotação/elegibilidade do card continua inalterada; o retorno ao detalhe
pela Home revalida a autorização da citação de origem. Reflexões conectadas podem
ser consultadas nesse diálogo, sem se tornarem Citação do Dia.

## G. Filtros e obras relacionadas

Em Mais filtros, a Jornada oferece livro associado, etiqueta exata e início/fim do
período de criação. Tipo, busca, favoritos, ordenação e Perguntas em aberto
permanecem. Datas são limites civis locais, com final inclusivo; intervalo invertido
recebe mensagem própria. A consulta delega os predicados ao serviço existente.
A tela vinculada a uma obra preserva seu filtro por UUID.

Todos os livros associados permanecem no detalhe e abrem as fichas anteriores.
Uma reflexão de duas obras continua com um único UUID. Não há associação persistida
por título, tabela livro–livro, busca semântica ou indexação paralela.

## H. Persistência e isolamento

Relações usam exclusivamente os repositórios e transações de `PersonalEntryService`.
O coordenador novo reutiliza `createIn`, `EntryBookRepository` e `EntryLinkRepository`;
não introduz SQL, conexão de banco, migração ou formato de backup.

Seletores e formulários derivados mantêm o fence de interação durante sua abertura.
Falha para adquirir o fence impede salvar e preserva o rascunho/seleção. As mutações
conferem catálogo antes de começar e os callbacks antes de atualizar a UI.
Consultas capturam biblioteca, registro e revisão; respostas atrasadas são descartadas.

Os estados visuais ficam sob as chaves por catálogo já existentes. As lembranças
de navegação são apenas memória do provider, desmontadas na troca do catálogo;
não há textos pessoais ou relações em localStorage. No Android continua a troca
com fence e recarga do processo, sem retargetear um serviço vivo.

As conexões permanecem nas tabelas já integradas ao backup escalável v4. Exportação,
restauração e política de isolamento anteriores foram preservadas.

## I. Arquivos desta fase

| Área | Arquivos |
| --- | --- |
| Coordenação transacional | `src/services/journey/PersonalEntryService.ts` |
| Seletor e seção de conexões | `src/components/journey/ConnectIdeaDialog.tsx`, `EntryConnections.tsx` |
| Reflexão derivada | `src/components/journey/InspiredReflectionForm.tsx`, `PersonalEntryForm.tsx` |
| Detalhe compartilhado e navegação | `src/components/journey/PersonalEntryDetail.tsx`, `entryNavigation.ts` |
| Retorno no provider e ficha | `src/components/journey/ContextualEntryProvider.tsx`, `BookEntriesSection.tsx`, `src/App.tsx` |
| Exploração e filtros | `src/screens/JourneyScreen.tsx` |
| Chamador do detalhe da Home | `src/components/home/QuoteOfDayCard.tsx` |
| Traduções | `src/i18n/connections.ts`, `journey.ts` |
| Testes e documentação | `src/__tests__/journey_connections.test.tsx`, este relatório |

Os arquivos nativos e dos leitores que aparecem no diff global já estavam
alterados antes desta tarefa. Não foram modificados nesta fase. A Home não foi
reformulada, e os cálculos de estatísticas não foram alterados.

## J. Verificações executadas

Somente dados sintéticos. Não houve campanha completa da suíte.

| Verificação | Resultado |
| --- | --- |
| Vitest dirigido, cinco arquivos | **63 aprovados**, incluindo dez testes novos |
| `npm run lint` / TypeScript | Aprovado |
| Build Web/PWA | Aprovado, saída temporária limpa |
| Build de homologação | Aprovado, saída temporária limpa |
| Chrome desktop isolado, IndexedDB real | **15 verificações aprovadas** |
| `git diff --check` | Aprovado |

Comandos:

```sh
npx vitest run src/__tests__/journey_connections.test.tsx \
  src/__tests__/personal_entries.test.ts \
  src/__tests__/journey_interface.test.tsx \
  src/__tests__/journey_reader_integration.test.tsx \
  src/__tests__/quote_of_day.test.tsx --maxWorkers=1 --no-file-parallelism
npm run lint
npx vite build --outDir /tmp/minhaestante-2-1-5-web --emptyOutDir
npx vite build --config vite.app-homologation.config.ts \
  --outDir /tmp/minhaestante-2-1-5-homolog --emptyOutDir
```

Os dez testes novos cobrem direção e persistência da reflexão derivada em SQLite
desktop e Web CAS; rollback ao falhar a relação ou faltar a origem; consulta de
entrada/saída e retorno cronológico com revisitas em um único diálogo; duplicidade
e ciclo com seleção preservada; relação related e remoção confirmada sem apagar
textos/livros; reflexão com sugestão visível e pergunta original mantida; encerramento
sem alterar texto/criação; exploração, livro/etiqueta/período; restauração de registro
e filtros depois de visitar uma obra; tentativa atrasada em outra biblioteca.
Os testes da fundação continuam cobrindo autoassociação, related cíclico legítimo,
isolamento entre bases, integridade e cascatas.

Chrome isolado conferiu estado vazio, seletor sem autoassociação, criação manual
com direção correta, entrada no mesmo diálogo, formulário reutilizado/sugestão,
reflexão/conexão persistidas sem encerrar a pergunta, encerramento explícito,
related direcional, confirmação/remoção sem exclusão dos registros, retorno da
segunda ficha à mesma ideia na primeira obra, retorno à ideia anterior, exploração
com quatro áreas e os temas em 390/360 px sem overflow horizontal.

SQLite desktop, Web CAS, React e Chrome desktop não são testes SQLite nativos.
Não houve Gradle, cap sync, APK/AAB ou instalação nesta fase. `npm run build` inclui
cap sync; por isso TypeScript e ambos os bundles foram verificados separadamente.
Permanecem os avisos anteriores de tamanho de chunk/imports no Vite.

## K. Pendências Android

- Voltar físico, foco, teclado, rolagem e confirmações em seletores/formulários nos
  dois temas, com textos e quantidades de relações reais.
- Criação/remover/encerrar pergunta/reabertura no plugin SQLite nativo; atomicidade
  e concorrência com outras gravações da biblioteca.
- Retorno entre ideias e múltiplas fichas no WebView real, inclusive ciclos e
  restauração do contexto visual.
- Fence durante seleção/escrita, troca de bibliotecas sintéticas e descarte de
  callbacks atrasados no aparelho.
- As pendências anteriores dos leitores/backup mantêm seus relatórios próprios;
  esta fase não os homologa nem inicia uma campanha de estabilização.

## L. Limitações conhecidas

As consultas anteriores `list()`/`listConnections()` ainda podem ler coleções
inteiras no serviço. As listas React guardam prévias e carregam cartões/vínculos
progressivamente, mas não foi introduzida paginação SQL ou índice novo. Não se
atribui prova de desempenho Android com milhares de registros.

O histórico visual e o retorno às fichas são limitados e mantidos apenas durante
o processo; não sobrevivem a encerramento forçado. Rascunhos seguem a proteção de
salvamento explícito/descarte do formulário anterior. A escolha manual começa
somente com origem = ideia aberta; não oferece a opção inversa no mesmo seletor.

Não há grafo complexo, descoberta automática/IA, busca semântica, sincronização,
novas estatísticas, captura de texto dos leitores, novas tabelas ou alterações de
backup. Todas as conexões desta interface são decisões explícitas do usuário.
