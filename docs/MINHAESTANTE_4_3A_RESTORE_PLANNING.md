# MinhaEstante 2.0 — Fase 4.3A: inspeção e planejamento de restauração

Registro inicial: 30/10/2026. Retomada: 01/11/2026.
Branch: `feature/posse-independente`; na retomada já continha a implementação local
não commitada, que foi preservada. Resultados desta retomada estão na seção 19.
Esta entrega **não restaura dados**. Publicação, commit, push e produção continuam bloqueados.

## 1. Resumo executivo

O diagnóstico exclusivamente DEV recebe ZIPs v2 de outra instalação, verifica o
contêiner e seus payloads e produz um plano descritivo serializável. Existem dois
níveis: inspeção preliminar (`not-verified`) e verificação integral (`verified`).
Nenhum plano é executável: `executable:false` e `readyToCommit:false`, inclusive
quando elegível para um futuro executor de biblioteca vazia. Merge e replace são
diagnósticos bloqueados. O importador/exportador v1 não foi modificado.

Não há associação, importação definitiva, migração nova, atualização bibliográfica,
posição, sessão, progresso, capa persistida ou exclusão de arquivos pela análise.

## 2. Arquitetura e arquivos

| Arquivo/grupo | Responsabilidade |
| --- | --- |
| `src/services/storage/backupV2/restore/contracts.ts` | Inspeção, evidências, plano, conflitos, capacidades e limites DEV |
| `restore/validation.ts` | Bibliografia real, capas, referências, JSON sem chaves duplicadas, inventário e assinaturas básicas |
| `restore/inspectZip.ts` | Preflight central bruto + zip.js compartilhado, CRC, SHA e tamanho observados |
| `restore/planning.ts`, `restore/digest.ts` | Política pura, operações lógicas, recursos, digest e obsolescência |
| `restore/catalog.ts` | Reutilização do snapshot curto existente, capturando revisão Web na mesma leitura |
| `restore/BackupV2RestorePlanner.ts` | Composição somente de portas de leitura; não possui método de execução |
| `restore/web/{WebRestoreInspector,inspect.worker}.ts` | ZIP/hash fora da UI, mensagens, progresso e encerramento limitado |
| `restore/android/NativeRestoreInspector.ts` | Bridge DEV em duas etapas: preparar/preliminar, depois verificar |
| `restore/runtime.ts` | Composição de plataforma e consulta de capacidades sem recovery/importação |
| `android/app/src/debug/.../BackupRestoreInspection.kt` | Diretório central/local/descriptors, cache limitado e ZipFile/CRC/SHA |
| `android/app/src/debug/.../BackupV2RestorePlugin.kt` | Seletor SAF de leitura, concessão de sessão, cancelamento e observações sem URI |
| `src/dev/backupRestore/main.ts`, `diagnostics/backup-restore.html` | Harness isolado de inspeção, sem interface pública |
| `vite.backup-restore-dev.config.ts` | Build optativo, raiz diagnóstica e fixtures exclusivamente locais/loopback |
| `scripts/backup_restore_fixtures.mts`, `validate_backup_restore.mjs` | ZIPs novos sintéticos e runner CDP/BiDi restrito ao diagnóstico |
| `src/__tests__/backup_v2_restore_*.test.ts`, `helpers/syntheticRestoreBackup.ts` | Regras, ZIPs hostis, conflitos, recursos, staleness e protocolo Worker |
| `android/app/src/test/.../BackupRestoreInspectionTest.kt` | JVM/ZipFile e regressões do cache; não é teste SAF/SQLite Android |

Alterações pequenas em código existente: callback opcional de revisão em
`IDatabaseService.readInSnapshot`, adaptador persistido e `BackupCatalogRepository`;
`DatabaseService.readInitializedSnapshot` exige inicialização prévia normal do host,
sem inicializar/migrar durante inspeção; preflight ZIP retorna também o offset central.
Não há SQL de domínio, esquema ou parâmetros novos. `MainActivity` registra a classe
debug por reflexão somente em DEBUG + package DEV. Scripts DEV/PWA ganham modo optativo.

## 3. Validação ZIP e despacho

Primeiro limita-se o arquivo/EOCD/ZIP64 e o tamanho do diretório central, antes de o
codec alocar seu inventário. Conferem-se nomes e atributos brutos, inclusive quando
campos extras poderiam alterar a interpretação do codec. Nomes ASCII canônicos,
unicidade sem distinguir caixa, profundidade, expansão, quantidade, totais e tipos
são requisitos. Unicode continua permitido em título/nome original, não em caminhos.
NFC/NFD e UTF-8 inválido em nomes são rejeitados, sem normalização reparadora.

`identifyBackupManifest`, `validateBackupV2Manifest`, `validateBackupArchiveEntries`,
`validateBackupReadingData`, `validateBackupProcessingBudget` e
`validateBackupFileIntegrity` da 4.1 são reutilizados sem afrouxamento.
`version:1` é identificado como legado e indica `BackupService.restoreFromZip`;
nunca chama esse serviço. Discriminadores mistos e versões desconhecidas são rejeitados.
Não se acrescenta `reading.json` fictício nem se reescreve o v1.

## 4. Leitura Kotlin/SAF

`ACTION_OPEN_DOCUMENT` pede somente leitura; a URI fica em memória nativa e não vai
ao plano, logs ou TypeScript. Não se grava concessão persistida nem configuração
da biblioteca. Cada inspeção copia incrementalmente a origem para uma nova operação
no cache privado, com marcador `owner.txt`, orçamento cumulativo e tamanho máximo.
Tamanho desconhecido exige orçamento para o limite inteiro antes de abrir o fluxo.
Contadores observados impedem crescimento além do declarado/permitido.

`RandomAccessFile` limita/valida EOCD, ZIP64, registros centrais, atributos, offsets,
nomes locais, flags, métodos, CRC/tamanhos locais e descriptors. Não aceita overlaps,
prefixos, lacunas, multivolume, symlinks, devices ou caminhos inconsistentes.
`ZipFile` descomprime em 64 KiB, calcula CRC e SHA e confere a observação central.
O backup **não usa ZipInputStream**. O validador de mídia existente pode usá-lo
internamente para o EPUB contido, cuja estrutura é independente do contêiner de backup.

A bridge primeiro devolve JSON/inventário preliminares. TypeScript valida manifesto,
domínio e todas as referências antes de pedir a verificação integral das mídias.
JSON é limitado a 1 MiB por arquivo, sem mídia/Base64 na bridge. Cache completo e
observações finais têm o mesmo digest da cópia de origem.

O ensaio físico identificou o alias Android `/data/user/0` → `/data/data`: exigir
igualdade do caminho absoluto completo recusava a segunda inspeção. A propriedade
agora é comparada sob o pai canônico confiável do Context, rejeitando links dentro
da raiz/operação/marcador. Há testes JVM para alias confiável, repetição e links.

## 5. Leitura Web/PWA

Reutiliza **zip.js 2.24.0**, já instalado, e o preflight promovido na 4.2B; nenhuma
dependência adicional. O Worker recebe File/Blob, usa `ZipReader` estrito, valida
headers locais/descriptors/overlap e calcula SHA-256 incremental. JSONs pequenos
são os únicos payloads acumulados; mídia vai para descarte, com prefixo/sufixo
limitados para validação básica. Evidências de assinatura descartam esses buffers
antes de passar à próxima entrada. Nenhum caminho ZIP é usado como destino físico.

O ZIP inteiro é hashado antes/depois para detectar mudança durante inspeção, e cada
payload é comparado a tamanho/SHA do manifesto; CRC sozinho não basta. Blob.slice
é uma referência preguiçosa e não é confundido com arrayBuffer integral. Teste de
mídia sintética de 8 MiB impede leituras integrais em arrayBuffer e verifica chunks
limitados. Hash confirma consistência, não autoria/autenticidade.

File selecionado, File de handle autorizado e File OPFS são origens independentes
da instalação produtora. Suporte de leitura não é condicionado ao seletor de saída;
o bloqueio de exportação Chrome Android/Firefox não é herdado automaticamente.

## 6. Limites de segurança efetivos

| Recurso | Web | Android |
| --- | ---: | ---: |
| ZIP recebido | 132 MiB | 104 MiB |
| Entrada | 134.218.405 bytes | 104.858.276 bytes |
| Total descomprimido | 129 MiB | 101 MiB |
| Entradas/registros por grupo | 4.096 | 4.096 |
| Diretório central em memória | até 2 MiB | leitura limitada a 2 MiB de metadados |
| JSON/manifesto | 1 MiB cada | 1 MiB cada |
| Capa | 2 MiB | 2 MiB |
| Expansão | até 1.000× | até 1.000× |
| Profundidade caminho / JSON | 3 / 32 | 3 / 32 (JSON em TS) |
| Orçamento de inspeção | 120 s + término Worker em 5 s | 120 s cooperativos por etapa |
| Cache cumulativo próprio | sem cópia de inspeção obrigatória | 256 MiB |

Esses são tetos de política DEV herdados/reduzidos a partir da 4.2B, não homologação
de tamanhos máximos em toda plataforma. A fase testou streaming novo com 8 MiB e
reinspecionou artefatos anteriores maiores nos ambientes descritos. ZIP64 estrutural
pequeno é aceito; >4 GiB e 16/256 GiB continuam não comprovados. Até 4.096 conflitos
podem ser emitidos; exceder o orçamento retorna LIMIT_EXCEEDED, sem plano silenciosamente truncado.

## 7. Manifesto, livros e capas

`books.json` passa por allowlist do modelo Book real: IDs numéricos/UUIDs distintos,
título obrigatório, origem, listas, posse booleana, modalidades 1–3, status, campos
opcionais, datas, nota 0–10 e empréstimo. Não usa migração legada ou deduplicação.
`id` numérico é identidade da origem, não vínculo válido no destino.
Posse, modalidade, anexo e estado de leitura permanecem independentes.

`capaLocalPath` só pode nomear entrada de capa autorizada; cada descritor precisa
estar referenciado por livro. Capas ausentes/órfãs e assinatura incompatível falham.
HTTPS remoto permanece metadado; credenciais embutidas, URI local e data URLs são
rejeitados. Não há download remoto nem leitura/gravação de capas do destino.

JSON com chaves duplicadas (inclusive aliases escapados) e profundidade excessiva
é rejeitado antes de aceitar o objeto. Nenhum reparo silencioso de campos/tokens.

## 8. Mídias

O manifesto associa ID, bookUuid, categoria, formato, caminho, tamanho e SHA. Valida
um e-book e um áudio por livro, simultaneamente, sem inferência por posse/formato.
Omissão por opt-out, omissão indisponível reconhecida, categoria selecionada sem
anexo e arquivo declarado faltante são estados diferentes. Arquivo incluído ausente,
CRC/hash/tamanho divergentes e referência inexistente falham a inspeção.

Cada incluído válido gera apenas `future-import-and-rebind`. O destino futuro deve
criar uma referência gerenciada própria depois de staging e verificação. Nenhum
token SAF/OPFS ou caminho da origem é reutilizado. Checksum local igual é apenas
possibilidade de reaproveitamento, sujeita a nova verificação local e política.

As assinaturas Web são as verificações básicas consolidadas no provider Web;
Android reutiliza `BasicMediaValidation`. Não se certificam reprodução, conteúdo
completo EPUB/PDF, DRM, integridade de toda estrutura interna de imagem ou posição
CFI/página/segundos em relação a um documento decodificado. Essa limitação é explícita;
o executor deverá reverificar o arquivo importado com o provedor de destino.

## 9. ReaderPosition, ReadingSession e ReadingProgress

Posição exige anexo incluído e tipo correspondente: CFI→EPUB, página→PDF,
segundos→áudio. Uma posição por anexo, IDs únicos, localização estrutural válida.
Só existe intenção de reconstrução **após** importar/verificar o anexo correspondente.
Omissão de mídia não cria posição ativa; quantidade/identidade de posições não
exportadas é desconhecida, não inventada a partir de anexos omitidos.

Sessões apontam para bookUuid, progresso para sessão. Validam-se unicidade, uma
sessão ativa por livro, um progresso por sessão, valores finitos, unidades/fontes e
datas consistentes. São independentes de mídia omitida. Histórico local é preservado
até decisão; não concatena sessões, soma valores ou escolhe o maior timestamp.
Campos divergentes são relatados por nome, sem copiar valores pessoais ao plano.

## 10. Snapshot e identidade do destino

Reutiliza os cinco repositórios e `readInSnapshot` existentes. Android usa mutex e
transação de leitura curta; Web lê uma revisão persistida do domínio IndexedDB em
interpretador privado. Não há CAS/commit de domínio na leitura Web.
O facade somente leitura exige startup prévio, não executa migração para inspecionar.

Digest canônico inclui livros, anexos, referências locais, posições, sessões e
progresso; só seu hash vai ao plano. A revisão IndexedDB é capturada dentro da mesma
leitura e invalidará o plano mesmo quando uma edição foi revertida aos valores antigos.
Android sem revisão monotônica usa o digest completo disponível.
O diagnóstico Android consulta somente os três UUIDs sintéticos conhecidos da 4.2B;
o runtime normal do planejador consulta o catálogo inteiro.

A transação de leitura é curta e ocorre separadamente da análise do ZIP; nenhum
bloqueio fica preso durante revisão humana. Há segunda leitura ao concluir tanto o
planejamento quanto a revalidação, comparando conteúdo e revisão. Isso é uma fronteira
de observação, não bloqueio permanente contra edições posteriores.

## 11. Política de conflitos

| Caso | Identificação | Tratamento descritivo | Execução 4.3A |
| --- | --- | --- | --- |
| Biblioteca vazia | Snapshot sem registros | Criar livros/stage/reconstruir/histórico futuramente | Não |
| UUID inexistente | Busca por UUID | Candidato a criação; nenhum merge por metadados | Não |
| Mesmo UUID idêntico | Campos bibliográficos compatíveis, ignorando ID numérico/caminho físico da capa | Revisão/reaproveitamento lógico; conferir anexos e histórico separadamente | Não |
| Mesmo UUID diferente | Lista de campos divergentes | Preservar existente; decisão pendente | Não |
| ISBN igual, UUID diferente | ISBN10/13 coincidente | Aviso; manter separados | Não |
| Título/autor iguais, UUID diferente | Comparação indicativa normalizada | Aviso; manter separados | Não |
| Origem/idExterno coincidente | Par coincidente | Aviso; não herdar merge destrutivo v1 | Não |
| Anexo hash/formato/tamanho/vínculo iguais | Identidade e slot conferidos | Possível reuse após verificar arquivo local | Não |
| Anexo diferente ou ID de outro livro | ID global e slot | Preservar anexo; política explícita pendente | Não |
| ReaderPosition existente | ID ou anexo/slot | Revisão, inclusive se aparentemente igual | Não |
| Sessão/progresso existente | ID, sessão, sessão ativa por livro | Revisão, sem sobrescrever/somar | Não |

Todos os modos existentes permanecem conservadores. `merge` sempre contém
POLICY_NOT_IMPLEMENTED. `replace-explicit` também, mesmo em biblioteca vazia.
Substituir uma biblioteca arrisca livros, bytes, posições, histórico e falha após
remoção parcial; hoje não há rollback físico integral. Não existe opção habilitada
por padrão nem autorização implícita para essa operação.

## 12. Plano, serialização e obsolescência

O plano inclui ID/versão, backupId, tamanho/digest do ZIP, digest/revisão do catálogo,
digest das capacidades, modo, contagens, bytes, estimativas, intenções/dependências,
mídias/omissões, conflitos, avisos, bloqueios e estado de validação. Não contém livros
completos, posições concretas, binários, credenciais, URIs, tokens gerenciados ou
handles. É congelado em memória e possui digest do próprio conteúdo serializável.
Esse digest detecta alteração acidental; não é assinatura/autorização criptográfica.

`revalidate` reinspeciona integralmente o ZIP, relê catálogo/revisão, conflitos,
capacidades e suficiência estimada. Troca do ZIP, alteração do catálogo/conflitos,
capacidade indisponível ou recurso que deixou de ser suficiente exige nova análise.
Flutuação de bytes livres que continuam suficientes não invalida o plano sozinha.
Uma inspeção preliminar nunca serve como evidência integral na revalidação.

## 13. Recursos e capacidades

Conta-se ZIP de origem, cópia privada Android, bytes descomprimidos, staging, uma
cópia futura independente, dados antigos que coexistirão e overhead conservador
(máximo entre 1 MiB e 5% dos payloads). Cache interno e SAF externo são orçamentos
separados; quota Web é consultada, sem reserva garantida.

O provider é consultado por capacidades/configuração, sem `initialize/recover`,
seletores de pasta, arquivo de teste de escrita ou alteração de concessões.
SAF configurado/acessível é verificado pelo mecanismo existente. Como não há consulta
universal garantida de espaço livre SAF, o runtime Android informa orçamento externo
desconhecido e mantém UNKNOWN_SPACE: um plano íntegro pode continuar bloqueado.
Não se inventa espaço externo a partir do StatFs interno. Resolver essa política
é requisito de produto/execução para a 4.3B, não motivo para apagar arquivos.

## 14. Cancelamento, erros e temporários

Estados distintos: not-verified, verifying (progresso), verified, failed, cancelled,
incompatible. Falhas usam códigos fixos e localizações de esquema; mensagens do
provider/stack/URI nunca integram relatório portátil. Unknown version é explícito.
Worker possui prazo total e término após 1 s de cancelamento não respondido.
Android usa cancelamento cooperativo e fecha o fluxo SAF ativo; I/O do provider
pode não honrar cancelamento imediatamente. Não se anuncia sucesso tardio.
Cache, inspeção preliminar e verificação nativa possuem orçamentos separados;
120 s não é um timeout global agregado das três etapas.

Cache pertence à operação, não é anexo restaurado. Temporários completos/parciais
ficam retidos com marcador; o orçamento cumulativo impede crescimento ilimitado.
Não existe limpeza automática, nem remoção de origem/arquivos da biblioteca.
Futura limpeza deverá provar propriedade e nunca seguir links ou usar caminhos do ZIP.

## 15. Ausência de mutações e isolamento público

O coordenador recebe apenas `catalog.read`, `inspect` e `capabilities`. Seu protótipo
tem somente inspect/analyze/revalidate. Não recebe provider de importação, repositório
de escrita, journal de associação ou callback de execução.
Testes verificam zero execute/CAS no intervalo de análise e snapshots preservados.
SQLite desktop e doubles persistidos são evidências distintas das provas físicas.
O roteiro físico prevê comparar hashes globais do SQLite/journal DEV separadamente
do cache. Essa comprovação física permanece pendente na retomada de 01/11.

Build público é gerado e inspecionado quanto a nomes/strings, Worker, scripts e precache.
O diagnóstico não é importado pela aplicação pública ou pelo barrel puro da 4.1.
As três fixtures de teste só são servidas por configuração optativa em loopback,
com raiz marcada, nomes fixos, Host/peer restritos; nenhuma rota de ZIP foi adicionada
ao servidor público. APK tem apenas assets diagnósticos/ícones, sem ZIPs ou mídias privadas.

## 16. Baseline e testes automatizados

Baseline registrado pela execução anterior: **821 Vitest/40 arquivos**, **58 JVM**,
TypeScript e build Web público. Esses números históricos não são uma execução nova.
Na árvore já modificada recebida em 01/11, o baseline executado foi **971 Vitest/43
arquivos** e TypeScript aprovado. Na primeira execução JVM desta retomada houve
83 testes descobertos, 82 aprovados e um skip por ausência de artefatos Web 4.2B;
dois testes JVM de filesystem 4.2A retornaram cedo sem a variável optativa. A execução
final usa raízes sintéticas novas para acionar esses cenários; os resultados finais
ficam separados na seção 19. Esses dois retornos antecipados são de JVM, não Vitest.

Os novos testes cobrem versões, manifesto, CRC/SHA/tamanho, contêiner truncado e central
inválido, duplicatas, locais/centrais divergentes, Unicode/traversal, especiais,
criptografia, expansão/budgets/cancelamento/leitura falha, streaming, bibliografia,
slots, EPUB/PDF/áudio, histórico omitido/órfão/duplicado, conflitos e recursos, planos
alterados/obsoletos, revisão Web, leitura SQLite desktop e protocolo do Worker.

Resultados finais, provas físicas e pendências são registrados abaixo após os ensaios.

## 17. Testes reais e interoperabilidade

Os próximos parágrafos são registros herdados de 30/10. Seus artefatos temporários
não estavam disponíveis na retomada; não equivalem a ensaios novos em 01/11.
Novas provas reproduzidas nesta retomada e suas limitações estão na seção 19.

Foram preservados e reinspecionados os 15 artefatos sintéticos da 4.2B (Chrome,
Firefox e SAF Android) e três arquivos Web novos (pequeno, ZIP64 forçado, streaming
8 MiB). Todos passaram no novo leitor Web no filesystem. Os três arquivos novos
passaram no novo leitor Kotlin/JVM, com CRC/SHA/tamanho, sem transformar isso em
homologação SAF. Relatórios ficam somente em raízes sintéticas marcadas em `/tmp`.

Chrome desktop e Firefox: 31 verificações reais em cada ambiente, Worker responsivo,
File OPFS recebido incrementalmente, banco/revisão IndexedDB real, quota/configuração,
catálogo vazio/conflitante, plano obsoleto, cancelamento e ZIP inválido. Fixtures são
preparadas antes do intervalo somente leitura; nenhum resultado afirma que criar
uma fixture não escreveu seu armazenamento de teste.

PWA desktop instalada em perfil próprio: 31 verificações, janela standalone,
fechar/reabrir e reload offline preservaram metadados e verificação do ZIP recebido.
Não é emulação de display-mode. Prova offline usa OPFS já preparado, sem fetch da fixture.

## 18. Decisões e pendências para 4.3B

A implementação prepara o cenário de **biblioteca vazia**, mas não autoriza executar
um plano serializado nem resolve merge/replace. A futura fase precisa:

1. Revalidar origem/plano/catálogo/capacidades imediatamente antes da operação.
2. Registrar ID, intenção e checkpoints duráveis próprios, compondo journals existentes.
3. Preparar staging com identidades próprias e orçamento real; nenhum token da origem.
4. Copiar, fechar, reabrir e verificar SHA/tamanho/formato de cada arquivo de destino.
5. Persistir mapa UUID→ID e recibos duráveis, sem transação SQL durante extração longa.
6. Confirmar domínio em transação curta após nova verificação concorrente, incluindo
   vínculos, capas, posições compatíveis, sessões e progresso com IDs/datas controlados.
7. Reconciliar journal após commit; recuperação repetida deve ser idempotente.
8. Se arquivos existem sem commit, retê-los para revisão/retomada; se commit já existe,
   reconhecê-lo sem duplicar histórico. Falha SQL não remove bytes existentes.
9. Definir política de espaço SAF desconhecido, API de importação de stream ZIP e
   importação controlada de histórico, hoje ainda não executadas por este planejador.

Merge/replace exigem política aprovada de confirmação, preservação, rollback e
recovery. Nunca remover biblioteca antiga antes de verificar toda a nova. Nenhuma
sessão, posição incompatível ou vínculo para arquivo ausente pode ser confirmado.
Assinatura/autenticidade criptográfica do backup permanece fora do escopo.

Safari, provedores SAF adicionais, disco realmente cheio, reboot/perda de energia,
DRM/decodificação e arquivos >4 GiB continuam pendentes. O cache de inspeção não é
journal do futuro executor e não promete retomada de restauração interrompida.

Publicação continua bloqueada pelo histórico privado já registrado. Não houve
commit/push, release, reescrita Git, limpeza de dados ou alteração de versão/assinatura.
O registro anterior mencionava APK/atualização DEV em uma execução precedente.
Nenhum APK/AAB foi gerado ou instalado na retomada de 01/11; produção não recebe
a classe debug nem os assets experimentais. Futuras instalações exigem conferir
ID DEV e assinatura conforme as instruções do projeto.

## 19. Continuidade e validação executada em 01/11/2026

Foi preservada a árvore local já modificada em `feature/posse-independente`.
Não foi criado commit, worktree ou baseline artificial a partir dos totais históricos.
O objetivo desta retomada foi revisar a implementação recebida, completar as provas
disponíveis e distinguir resultados executados de registros anteriores.

### Ajustes desta retomada

- `restore/BackupV2RestorePlanner.ts`: a revalidação agora termina com uma segunda
  leitura curta, como a análise inicial. Mudança de conteúdo ou revisão durante
  consulta de capacidades/digests retorna `current:false`, com `catalog-changed`.
  Cancelamento durante essa última leitura também impede resultado positivo.
- `restore/web/WebRestoreInspector.ts`: cancelamento prevalece em todos os caminhos
  de encerramento, inclusive erro do Worker ou erro de desserialização após abort.
- Dois arquivos de testes TypeScript receberam cinco regressões: mudança de conteúdo,
  mudança apenas de revisão, cancelamento na última leitura e dois erros do Worker
  durante encerramento. Não houve alteração de SQL, esquema, migração ou importador v1.
- `BackupRestoreInspectionTest.kt`: as fixtures Web são verificadas pelo novo leitor
  Kotlin; o motor Kotlin existente gera STORE/DEFLATE para leitura independente Web.
  ZIPs novos do exportador integrado 4.2B também passam pelo novo leitor Kotlin.
- `scripts/backup_restore_fixtures.mts`: aceita raiz sintética de exportação optativa
  por `BACKUP_EXPORT_ARTIFACT_ROOT`, verifica o marcador e compara observações nativas
  com tamanho/SHA do manifesto validado. Usa `openAsBlob`, sem carregar ZIP inteiro
  com `readFile`. Não depende mais de um caminho temporário histórico fixo.
- Documentação de contexto, arquitetura, 4.1, 4.2B e este relatório registra a retomada.

### Resultado automatizado final

| Verificação executada | Resultado e alcance |
| --- | --- |
| `npm test` | **976 aprovados / 43 arquivos**, sem falhas; 155 testes 4.3A sobre a referência anterior de 821, dos quais cinco adicionados nesta retomada |
| `npm run lint` | TypeScript aprovado |
| JVM `:app:testDebugUnitTest` | **83 aprovados**, zero falhas/erros/skips; 25 testes da classe nova 4.3A |
| `:app:compileDebugJavaWithJavac` e dependências Kotlin | Aprovadas com Gradle 8.14.3/JDK 21 em modo offline; sem empacotamento APK/AAB |
| Build Web público | Vite/PWA aprovado; inspeção dos arquivos sem diagnóstico, Worker de restauração ou ZIP |
| Build DEV de restauração | Vite/PWA aprovado, com Worker separado e diagnóstico optativo |
| Chrome desktop headless, perfil exclusivo | **31/31 verificações**, ZIP/Worker, IndexedDB/OPFS reais, snapshots antes/depois preservados |
| Firefox headless, perfil exclusivo | **31/31 verificações**, via BiDi; launcher Snap com perfil sintético em seu próprio `/tmp` |
| PWA desktop instalada, build final | **31/31 verificações**, standalone real no Chrome headless; reabertura e reload offline com verificação íntegra e mesmo snapshot |
| Exportador integrado 4.2B no Chrome | Três combinações de categorias verificadas em OPFS, cancelamento preservando catálogo; sem alegar nova entrega externa |
| Novos ZIPs nos leitores Web/Kotlin 4.3A | **8 verificados por cada leitor**: três Web (clássico/ZIP64/8 MiB), dois Kotlin (STORE/DEFLATE), três do exportador integrado |
| Regressão filesystem 4.2A | **12 ZIPs** cruzados, tamanhos/SHA equivalentes entre leitores; teste JVM ZIP64 com 65.536 entradas efetivamente acionado |
| `git diff --check` | Aprovado |

Os testes opcionais JVM receberam raízes novas e marcadas, portanto a execução final
não conta skips/retornos vazios como prova. O limite de **4.096 entradas do restaurador**
permanece: o ensaio de 65.536 entradas pertence ao motor experimental da 4.2A.
Os 12 ZIPs de regressão usam o motor 4.2A com seus próprios limites, não significam
que o restaurador Android aceitou o payload de 128 MiB dessa prova.

Foram efetivamente usados `zip.js 2.24.0`, `jszip 3.10.2` e Vitest 5.0.4 instalados;
nenhuma dependência nova. Os ZIPs gerados incluem STORE/DEFLATE, descriptors e ZIP64
estrutural pequeno. Isso não comprova payload >4 GiB, todos os codecs ou todos os SAF.

O script composto `npm run build` não foi usado: TypeScript e Vite foram executados
separadamente, com saídas em `/tmp`, e a compilação nativa foi validada por Gradle.
Não houve `cap sync`, geração de pacote ou cópia de assets para a instalação Android.
Persistem avisos de bundle público >500 kB, Gradle deprecated/flatDir e um aviso
Kotlin de nulabilidade no código recebido; os comandos encerraram com sucesso.

### Ausência de mutações e limites da evidência

Nos três ambientes Web foram comparados domínio/revisão IndexedDB, digest do catálogo,
inventário OPFS gerenciado, configuração e digest da origem antes/depois. Planejamento,
conflitos, cancelamento e erro de ZIP preservaram os snapshots. A preparação das
fixtures e a inserção explícita do livro sintético usado para provocar conflito
ocorreram fora desses intervalos. Isso não é evidência física de SQLite/SAF Android.

Os testes automatizados adicionais comprovam zero chamadas de escrita/CAS no adaptador
Web simulado e zero alterações de domínio em SQLite desktop real. O planejador não
recebe portas de importação, exclusão ou gravação. Não houve importação definitiva
de mídia nem acesso a backup pessoal; `MINHAESTANTE_PRIVATE_BACKUP` não estava
configurado e a regressão legada usou a fixture sintética existente.

O ADB foi consultado e **nenhum dispositivo estava conectado**. Nenhum snapshot novo
de SQLite/journal/SAF físico foi capturado, nenhum APK foi gerado/instalado e nenhuma
aplicação Android foi alterada. Permanecem pendentes os ensaios de seleção SAF,
cancelamento/ZIP inválido/conflito no aparelho, Chrome/PWA Android, Safari e outros
provedores. Resultados físicos históricos não foram promovidos a novas aprovações.

Os relatórios temporários desta execução ficam em `/tmp/minhaestante-43a-*`; fixtures
e relatórios cruzados em `/tmp/minhaestante-4-3a-validation-20261101`,
`/tmp/minhaestante-4-2b-validation-20261101` e `/tmp/minhaestante-4-2a-validation-20261101`.
São sintéticos, não versionados e sujeitos à limpeza normal do sistema.

### Prontidão para a 4.3B

Implementação e validação nos ambientes disponíveis estão concluídas; a fase não
está homologada nas plataformas pendentes. Biblioteca vazia, origem integralmente
verificada e recursos conhecidos são a única elegibilidade futura. A matriz da seção
11 preserva todos os conflitos e não autoriza execução em nenhum caso nesta fase.
SAF externo continua com `UNKNOWN_SPACE`, sem usar espaço interno como substituto.

A 4.3B ainda precisa de política para esse orçamento desconhecido, staging verificável,
journal/checkpoints duráveis, mapa de identidades, commit curto protegido contra
concorrência e recuperação idempotente. A revalidação adicional não bloqueia futuras
edições para sempre nem substitui a verificação imediatamente anterior ao commit.
Merge/substituição, restauração real, publicação, commit e push continuam ausentes.

## 20. Continuidade 4.3B

O [executor 4.3B](MINHAESTANTE_4_3B_RESTORE_EXECUTION.md) agora executa planos
revalidados em namespaces sintéticos DEV Web vazios. O planejador desta fase continua
somente leitura; seus flags descritivos não foram alterados. A nova permissão é
de sessão, não serializável, e exige inspeção atual, catálogo vazio e recursos.
Journal próprio, staging/readback e recibo atômico permitem reconciliação sem replay.
Não há merge/replace ou interface pública. Android físico, composição nativa isolada
e espaço SAF desconhecido permanecem bloqueados/pendentes conforme o relatório 4.3B.
