# MinhaEstante 2.0 — Fase 5.5.1: Home dinâmica

Implementação e verificação local em **16/12/2026**, na branch
`feature/posse-independente`, base `ac75aef`. **APK gerado/auditado e instalado na
homologação por solicitações explícitas; abertura COLD aprovada em 16/12.** Os
cenários funcionais da Home no Android continuam pendentes. A instalação anterior
da 5.4 não é apresentada como evidência da nova Home. Detalhes nos adendos finais.
As alterações locais anteriores foram preservadas.

## Diagnóstico e escopo

Os serviços já consultavam APIs reais e o cache tinha expiração. A repetição não
vinha de uma lista fixa nem de cache eterno. `PersonalRecommendations` pesquisava
somente o primeiro gênero, sempre na primeira página de 30 obras, e selecionava
dez com uma ordenação quase constante. Quantidade de edições contribuía como
proxy de popularidade, sem demonstrar interesse recente. `GenreRecommendations`
já tinha rotação por dia do ano, mas um conjunto pequeno de favoritos podia
mantê-la no mesmo tema; buscas também começavam sempre na primeira página.
Biblioteca vazia e onboarding sem seleção podiam introduzir gêneros padrão.

`TrendsFeed` já usava o endpoint diário, com cache de seis horas, mas apresentava
sempre os primeiros dez e renumerava os resultados após filtrar metadados.
As três seleções eram independentes, sem deduplicação entre blocos. Recomendações
registravam promessas em andamento sem consultar a promessa existente. Os caches
personalizados geravam novas chaves por assinatura, sem limite de retenção.
A Home ainda marcava a atualização como “agora” ao terminar tentativas sem sucesso.

A mudança fica nos três blocos de descoberta e em sua alimentação. Sua Estante,
Continue lendo, Continue sua jornada, Apple/NYT, leitores, player, armazenamento
de livros e Backup v3 conservam seus fluxos. `NewReleasesFeed` recebeu apenas uma
função de transporte opcional: na Home, compartilha o controle de chamadas à Open
Library, evitando que as consultas antigas concorram em rajada com as novas.
Seu algoritmo, fontes e apresentação não foram refeitos. O Google Books existente
recebeu opções internas de transporte/limite; os demais consumidores mantêm os
valores e o comportamento anteriores.

## Fontes verificadas e significado das datas

Consultados os documentos oficiais de [uso das APIs Open Library](https://openlibrary.org/developers/api),
[busca](https://openlibrary.org/dev/docs/api/search) e
[Subjects](https://openlibrary.org/dev/docs/api/subjects), além da
[referência Google Books](https://developers.google.com/books/docs/v1/reference/volumes/list).
Subjects é experimental. Busca e Subjects oferecem paginação; ordenação do Google
por relevância ou publicação não é uma medição de popularidade.

As consultas públicas a `/trending/daily.json` e `/trending/weekly.json` responderam
HTTP 200 nesta sessão, cada uma com 30 obras: `days: 1` e `days: 7`, respectivamente,
ambas com `hours: 0`. Foi conferido CORS para a origem HTTPS local do Capacitor.
A implementação pública de [trending](https://github.com/internetarchive/openlibrary/blob/master/openlibrary/fastapi/trending.py)
e [loanstats](https://github.com/internetarchive/openlibrary/blob/master/openlibrary/views/loanstats.py)
associa esses períodos aos registros nas listas de leitura da comunidade.
Isso não mede vendas, todo o mercado editorial ou especificamente leitores do Brasil.
Não foi encontrado SLA de renovação dos bytes JSON nem Last-Modified que permita
afirmar uma troca garantida de ranking a cada 24 horas. O mecanismo distinto
`search sort=trending` não foi misturado com esses endpoints.

Há três acontecimentos diferentes:

- **Mudança da fonte:** só ocorre quando a Open Library devolve outros dados.
  A disponibilidade atual foi conferida; mudança real entre dois dias não foi
  observada nesta sessão.
- **Revalidação do cache:** nova consulta após aproximadamente 24 horas, quando
  a Home é acessada/retomada. Mesmo conteúdo recebido pode atualizar a data de
  consulta; essa data não é declarada como data de mudança do ranking externo.
- **Rotação local:** no novo dia civil, a apresentação pode selecionar outros
  candidatos já confirmados pela fonte. Não altera sua posição original nem
  comprova novidade externa. O relógio é injetável nos testes; o smartphone não
  teve data/hora alteradas.

## Seleção, perfil e retenção

Tendências tentam diário e, se indisponível/inutilizável, semanal com identificação
correspondente. Conservam as três primeiras posições utilizáveis; as demais vagas
equilibram posição original, exposição recente e ordem diária determinística,
somente dentro do inventário recebido. Os selecionados são apresentados em ordem
do ranking de origem; lacunas de posição permanecem. Solicita-se até 40 candidatos,
sem presumir que o endpoint honrará esse limite. O ensaio público retornou 30.
Metadados exigem título/autor e identidade. Uma edição em português só substitui
o título se a edição devolvida comprovar seu idioma; idiomas gerais da obra não
bastam. O complemento Google por ISBN é limitado a uma obra sem capa por renovação
de tendências e não cria posição no ranking.

O perfil usa gêneros e autores cadastrados, avaliação e estado de leitura. Pesos
base: acompanhamento explícito atual 1,8; Lido 1,5; Quero Ler 1,1; demais 0,65.
Avaliação ≥9 multiplica por 2,2; ≥7 por 1,6; ≤4 por 0,25. Ano real de leitura
recente acrescenta um fator 1,25, sem usar a data de edição cadastral como leitura.
Vários gêneros dividem a contribuição por raiz da quantidade. Favoritos declarados
reforçam apenas temas também presentes na biblioteca; evitados são recusados.
Posse não participa. O vínculo Lendo é consultado pelo serviço existente, somente
leitura e sob o gate atual, sem inferir acompanhamento de arquivo aberto/status.

Recomendados consulta até dois dos quatro gêneros mais relevantes e um dos três
autores mais relevantes, alternando consultas/páginas com o dia. Assuntos tentam
offsets 0/20/40, com retorno à primeira página se uma página válida vier vazia;
autores usam páginas 1–3 e exigem correspondência do nome normalizado. O Google
Books existente é fallback bibliográfico, sem proxy/backend ou IA nesse fluxo,
com chave já configurada quando houver. Nenhuma nova chave é exigida.

Afinidade combina gênero ×3 e autor ×2; idioma de edição conhecido oferece um
pequeno desempate. Faixas de afinidade precedem penalização por exposição recente
e ordem diária. As cinco primeiras vagas conservam a maior afinidade; até duas
outras exploram interesses efetivamente demonstrados. Não é um modelo de IA nem
uma promessa de acerto individual. A preferência ficção/não ficção continua no
perfil de preferências existente, sem classificação nova inferida nesta fase.

Porque você gosta de… aprofunda um dos oito temas mais relevantes existentes.
Normalização une traduções/sinônimos explícitos; Física não vira Filosofia,
Tecnologia não vira Ciência e assuntos específicos não são fundidos só por
proximidade. O tema é estável no dia e evita o tema de ontem se houver alternativa.
Mudanças relevantes na biblioteca/preferências invalidam a assinatura local.
Com um único tema ele permanece; sem tema confiável o bloco fica oculto.

Uma seleção coordenada reserva as obras de tendências e do tema antes de completar
Recomendados, usando candidatos de reserva para evitar esvaziar o terceiro bloco.
Deduplicação usa ID de obra Open Library, ISBN válido normalizado e título + autor
normalizados. Edições com ISBNs diferentes ainda podem corresponder por título e
autor. Livros já cadastrados são excluídos dos dois blocos personalizados, qualquer
que seja a posse. Compartilhar somente autor/gênero não exclui uma obra.

O cache existente (`HomeFeedCache`) armazena pools bibliográficos compartilhados e
uma seleção por catálogo/assinatura/dia. Namespace interno `dynamic-v3-` é uma
versão do cache, sem relação com o formato de backup. TTL de fonte: 24 horas;
últimos resultados úteis: até sete dias. Histórico: até sete dias, 120 chaves por
dia; até 32 entradas nesse namespace, com poda exclusiva dessas entradas. Cada
pool tem até 60 itens reduzidos; o transporte limita cada resposta a 1 MiB.
Não há migração/limpeza global dos caches anteriores nem alteração de SQLite.

A Home mostra locais/cache antes da rede. Pools e promessas são compartilhados.
A seleção completa é publicada em conjunto; recebida enquanto o usuário está
abaixo do topo, fica pendente até voltar ao topo. Revalidação no mesmo dia renova
os pools sem reorganizar os títulos já publicados, podendo preencher um bloco
antes vazio após o prazo de nova tentativa. A seleção do próximo dia usa os pools
novos. Encerrar uma tela impede sua publicação; não aborta a consulta finita que
outra tela pode estar aguardando. O catálogo da tarefa é capturado no início.

O transporte compartilhado inicia no máximo uma chamada por 1,1 segundo por origem,
com timeout de nove segundos por requisição incluindo corpo. 429/503 respeitam
Retry-After, limitado a 1 minuto–24 horas, ou 15 minutos sem valor válido. Falha
de rede impõe cooldown de origem de um minuto; timeout, cinco minutos. Pools
falhos/vazios conservam os dados e sua data de origem e aguardam pelo menos 30
minutos para outra tentativa; não há laço automático de retries. A Home pode
conferir no retorno após dez minutos, mas TTL/cooldowns suprimem novas chamadas.
Não foi criado trabalho permanente em background. Sem dados úteis, oculta-se o
bloco. Sem armazenamento persistente disponível, resta o cache em memória.

Somente gêneros selecionados, um autor ou identificador bibliográfico necessário
saem do aparelho. Assinatura, pesos e histórico ficam locais; a biblioteca inteira
não é enviada. Não há login, telemetria nova, serviço pago, scraping Goodreads,
backend novo ou dependência de IA generativa.

## Respostas A–O

| Item | Resultado e alcance |
| --- | --- |
| A — Repetição? | Mesma primeira página, um único gênero, seleção quase constante e blocos independentes. O cache já expirava; esse não era o defeito presumido. |
| B — Fontes anteriores? | Open Library diário em tendências e Subjects nos dois personalizados; Google Books já existia na busca bibliográfica do app. |
| C — Fontes atuais? | Open Library diário/semanal, Subjects e Search por autor; Google existente como complemento/fallback bibliográfico opcional. Outros blocos mantêm fontes/algoritmos. |
| D — Tendências reais? | Seleção somente das obras devolvidas por trending, com posição original e período identificados; alcance internacional. |
| E — Periodicidade efetiva? | Janelas declaradas de um/sete dias. Consulta do app em aproximadamente 24 h; sem SLA de mudança dos bytes nem prova de renovação externa entre dias. |
| F — Renovação diária? | Dia civil e relógio injetável; relevância primeiro, diversidade/histórico depois. Pools podem renovar durante o dia; títulos já publicados ficam estáveis até a próxima seleção diária ou mudança do perfil. |
| G — Perfil? | Gêneros, autores, avaliações, Lido/Quero Ler e acompanhamento explícito com pesos distintos. Posse não indica afinidade. |
| H — Temas? | Até oito interesses reais, traduções conservadoras, tema diário e prevenção de repetição consecutiva quando há alternativas. Sem interesses padrão inventados. |
| I — Duplicatas? | Identidade bibliográfica e título/autor; exclusão dos cadastrados nos personalizados e reserva coordenada entre os três blocos. |
| J — Cache? | Persistente, fonte 24 h, retenção útil até sete dias, snapshot por catálogo/perfil, histórico e tamanho limitados. |
| K — Offline/falhas? | Locais independentes, último resultado útil preservado com data original, cooldown e bloco vazio oculto. Erro não vira popularidade ou atualização bem-sucedida fictícia. |
| L — Aparência? | JSX externo da Home idêntico ao HEAD; cards, cabeçalhos, estilos, carrosséis, navegação e ordem preservados. Só conteúdo/explicações das fontes mudam. Conferência desktop sintética, sem aceite visual Android novo. |
| M — Testes? | 55 JS dirigidos, TypeScript, bundles público/homologação/shell, compilação Kotlin/Java sem APK e diff-check; ensaio Chrome isolado abaixo. |
| N — Android físico? | APK 5.5.1 instalado como atualização autorizada; hash relido idêntico e abertura Status: ok / COLD. Cenários específicos de conteúdo, rolagem e offline da Home ainda não exercitados no aparelho. |
| O — Limites? | Cobertura das fontes e metadados, disponibilidade/cotas, poucos interesses, paginação limitada, correspondência bibliográfica incompleta e aceite Android pendente. Não há garantia de dez obras por bloco nem de novidades externas todos os dias. |

## Verificações realmente executadas

- `npm test -- src/__tests__/home_dynamic.test.ts src/__tests__/home_feed_and_discovery.test.ts src/__tests__/discovery_engine_v2.test.ts --maxWorkers=2`:
  **55 aprovados em três arquivos**. Respostas sintéticas; relógio/temporizadores
  controlados para TTL, paginação, fontes novas, rotação, tema, afinidade,
  deduplicação, cache persistido/reabertura, offline, 429/503, timeout, limites,
  expiração da apresentação no limite de sete dias, compartilhamento/cancelamento
  de assinante e preservação dos outros blocos.
- `npm run lint`: aprovado. Build Vite/PWA público e preparador de homologação
  **sem `--apk`** aprovados, incluindo TypeScript, aplicação, shell EPUB separado
  e tarefas de compilação Kotlin/Java (`UP-TO-DATE`, sem mudança nativa nesta fase).
  Assets finais em `/tmp/minhaestante-homologation.PzzCat`. Não se repetiram suítes JVM/leitores/player/backup,
  pois esta fase não altera seus contratos ou código nativo.
- Auditoria dos bundles: nova Home presente nos dois; registros nativos de
  PDF/EPUB/áudio/ativação presentes na homologação e ausentes dos 14 JS públicos.
  Shell separado com licença preservada. Avisos existentes de bundle grande e
  depreciações Gradle não impediram os builds.
- Chrome desktop isolado, viewport **390 × 844**, respostas de API sintéticas e
  três livros fictícios em perfil novo: três blocos de dez obras, sem duplicatas;
  Sua Estante preservada; atualização/reabertura do mesmo dia conservaram títulos;
  atualização durante rolagem conservou as posições vertical e horizontal do
  carrossel; reabertura com metadados
  indisponíveis conservou os blocos do cache. Imagens externas foram bloqueadas
  nesse ensaio, portanto ele não comprova disponibilidade real de capas. Não
  exercitou Continue lendo nativo ou WebView Android.
  A comparação foi repetida após corrigir o observador para aguardar Lançamentos
  nas duas capturas: a tentativa anterior comparava etapas assíncronas diferentes,
  sem comprovar uma falha de cache. Esse ajuste ficou somente no script em `/tmp`.
- Comparação estrutural: retorno JSX da Home e arquivos `HomeHeader`, `HomeSection`,
  `BookCarousel`, `DiscoveryBookCard` e `ReadingFeatureGate` idênticos ao HEAD.
  Captura desktop sintética inspecionada. `git diff --check` aprovado.

A abertura futura no aparelho deverá conferir três blocos, relevância/tema,
ausência de duplicatas, rolagem, Sua Estante/Continue lendo e reabertura com cache
offline, sem editar dados pessoais ou relógio. A mudança de dia já tem teste
controlado; não se exigirá que a API mude durante o ensaio. Traduções sem identidade
compartilhada e títulos diferentes podem escapar à deduplicação. Favoritos ausentes
da biblioteca não criam temas. Autor consultado precisa corresponder ao nome
normalizado; homônimos e metadados ruins podem limitar a seleção. O teto de cache
pode descartar pools antigos, levando a futuras consultas controladas.
ADB conferido ao final: um aparelho conectado e autorizado; nenhuma tela ou dado
dele foi consultado durante a preparação. Empacotamento e instalação foram
autorizados e concluídos posteriormente, conforme os adendos; ensaio funcional
específico da Home não executado.

## Arquivos e evidências

Novos helpers em `src/features/home-feed/`: `DiscoveryIdentity.ts`,
`DiscoveryProfile.ts`, `HomeDiscoveryHttp.ts`, `DiscoveryCandidates.ts` e
`DailyDiscoveryFeed.ts`. Adaptados `TrendsFeed`, `PersonalRecommendations`,
`GenreRecommendations`, `HomeFeedCache`, `HomeFeedService`,
`ReadingPreferencesService`, transporte de `NewReleasesFeed`, opções internas de
`GoogleBooksProvider` e ciclo de dados de `LandingHomeScreen`. Novo
`home_dynamic.test.ts`; ajuste de expectativa de normalização no teste Home
existente. Este relatório, contexto e arquitetura atualizados.

Logs/evidências sintéticos fora do repositório:
`/tmp/minhaestante-551-tests-final.log`, `...-lint-final.log`,
`...-homologation-final.log`, `...-public-final.log`,
`/tmp/minhaestante-551-visual-structure.json` e
`/tmp/minhaestante-551-bundles.json`, além de
`/tmp/minhaestante-551-browser/` (`result.json`, `home.png`, scripts/logs).
As sondagens públicas e fontes oficiais consultadas estão em
`/tmp/minhaestante-551-source-probe/`, sem dados do catálogo pessoal.

Na preparação acima, sem APK/AAB ou instalação. Em toda a fase, sem cap sync,
versão/assinatura nova, SQL/DDL, limpeza global, exclusão de biblioteca, mudança de
leitor/player/backup, commit ou push.

## Geração solicitada do APK — 16/12/2026

Após o pedido explícito **“gere o .apk”**, executado
`bash scripts/build_android_homologation.sh --apk`: **BUILD SUCCESSFUL**, incluindo
TypeScript, bundles da aplicação/shell e assembleHomologation. Assets separados em
`/tmp/minhaestante-homologation.HdN2rK`, sem cap sync. Os testes dirigidos anteriores
não foram repetidos, pois não houve alteração funcional após sua aprovação.

APK `com.booknookapp.homolog`, **32 / 2.0-32**, **16.803.969 bytes**, SHA-256
`6b164c8a6efa5a124e2f4fd57e5b0fedafd6519a8806abb78f65f0871c138ddd`.
Assinatura verificada e certificado igual ao APK 5.4 previamente auditado/instalado.
Versão e configuração de assinatura preservadas.

A auditoria aprovou identidade, assinatura, CRC, depuração nativa/WebView
desativada, marker da homologação, módulos anteriores e nova Home. Os **54 arquivos
Web e quatro do shell** são idênticos, byte a byte, aos assets verificados na
preparação final. Licenças presentes; sem servidor externo, permissão ampla de
armazenamento ou bancos/backups/mídias nos assets.

Artefato do build:
`android/app/build/outputs/apk/homologation/app-homologation.apk`.
Cópia auditada independente:
`/tmp/minhaestante-551-apk/MinhaEstante-5.5.1-homologacao.apk`, acompanhada de
`.apk.sha256` e `audit.json`. Log: `/tmp/minhaestante-551-apk-build.log`.

Este pedido foi atendido com a geração e disponibilização do arquivo. **Nenhuma
instalação ou ação no aparelho foi executada**, nem se declara validação física
da Home. Sem AAB, alteração do pacote principal, versão/certificado, dados,
leitores/player/backup, commit ou push.

## Instalação solicitada — 16/12/2026

Após o pedido explícito **“innstale”**, o APK auditado acima foi atualizado somente
em `com.booknookapp.homolog` por `adb install --no-streaming -r`: **Success**.
Conferidos antes da atualização o hash do artefato, a versão e o certificado
contra o APK então instalado. Sem novo build, versão/assinatura nova, uninstall
ou limpeza de dados.

O APK relido depois tem **16.803.969 bytes** e SHA-256
`6b164c8a6efa5a124e2f4fd57e5b0fedafd6519a8806abb78f65f0871c138ddd`,
idêntico ao auditado. Homologação **32 / 2.0-32**, data original de instalação e
diretório de dados preservados; data da atualização alterada. MainActivity aberta
com **Status: ok / COLD** e processo ativo. Não foram extraídos bancos privados
nem comparadas suas colunas; instalação/abertura não comprovam os cenários
funcionais específicos da Home.

O principal `com.booknookapp` permaneceu com versão **31 / 2.0-31**, mesmos
metadados/datas e APK SHA-256
`fa6d2a019c12cddbb138ef9499585a9409a3a553a35fbe70fc924dc270c81c5d`.
Nenhuma ficha, leitor, importação/restauração ou troca de biblioteca foi acionada.
Sem alteração de cadastro, limpeza, AAB, commit ou push. Os testes dirigidos não
foram repetidos nesta instalação, pois não houve alteração funcional.

Evidências locais: `/tmp/minhaestante-551-install/` (`before.json`, `audit.json`,
`install.log`, `after.json`, `launch.log`, `outcome.json` e APKs relidos), fora do
repositório. Relatório, contexto e arquitetura atualizados; `git diff --check`
aprovado. Validação Android de relevância, três blocos, deduplicação, rolagem e
cache offline permanece pendente; não se declara renovação diária externa.
