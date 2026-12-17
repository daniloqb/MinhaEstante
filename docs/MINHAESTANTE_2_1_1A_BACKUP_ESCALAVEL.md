# Booknook 2.1.1A — Backup escalável de Minha Jornada

Implementação local de 16/12/2026 na branch `feature/posse-independente`.
O backup de Jornada deixa de compartilhar o JSON e os contadores de leitura.
**Nova exportação: formato de pasta v4. Leitura: v3 anterior, v3 com Jornada
embutida e v4.** O banco continua na versão 3 entregue na Fase 2.1.1.

Verificações locais concluídas. Homologação física Android pendente. A versão
2.0-33, assinatura e artefatos submetidos permanecem preservados. Sem commit,
push, merge, release, APK/AAB, instalação, exclusão de biblioteca ou dados pessoais.
A interface Minha Jornada/Fase 2.1.2 não foi iniciada.

## A. Como os registros são exportados?

O fluxo Android `exportHybrid()` inicializa e resolve o catálogo antes de capturar
sua identidade. Reutiliza fence, lock, seleção SAF, leases, journal e writer atuais.
O snapshot de livros/leitura usa `BackupCatalogRepository` com `personalMode=none`.
Os textos não entram no array do catálogo, no manifesto, no journal ou na bridge
como um diário completo.

`prepareJourney` consulta o SQLite autorizado pela política nativa: o original ou
o catálogo restaurado selecionado, nunca um caminho de banco enviado pelo JS.
`JourneyBackup` percorre cursores por UUID, numa transação de leitura consistente,
e gera um snapshot temporário privado de JSONL. Nenhuma linha da origem é alterada.
A geração privada mantém uma transação de leitura durante sua execução; as cópias
SAF acontecem depois. O snapshot é descartado pelos mecanismos de propriedade
existentes. A pasta de backup não participa da persistência cotidiana.

`prepareScalableHybridExport` é a entrada do exportador funcional. O codec v3
permanece interno para compatibilidade e fixtures; o botão normal exporta v4.
O SQLite original e seus repositórios CRUD não receberam nova migração/DDL.

## B. Estrutura definitiva da pasta

```text
MinhaEstante_Backup_<UUID>/
├── dados.zip
│   ├── manifest.json            # formatVersion: 4; descritor de Jornada
│   ├── books.json
│   ├── reading.json             # posições/acompanhamento, sem journey
│   └── covers/...
├── arquivos/
│   ├── ebooks/...               # opção existente
│   └── audiolivros/...          # opção existente
├── jornada/
│   ├── indice.jsonl             # sempre presente, inclusive coleção vazia
│   ├── registros-000001.jsonl
│   ├── registros-000002.jsonl
│   ├── vinculos-000003.jsonl
│   └── conexoes-000004.jsonl
└── backup-completo.json         # escrito após readback e verificação
```

A numeração é **global**, crescente, com no mínimo seis dígitos; os números reais
variam conforme as partições. Registros, vínculos e conexões vêm nessa ordem,
cada coleção ordenada por UUID com comparação binária. Não há partições vazias.

O índice JSONL começa com `{"format":"booknook-journey","version":1}`. Cada linha
seguinte declara `archivePath`, `kind`, `records`, `sizeBytes` e `sha256` de uma
partição. O manifesto e o recibo contêm o mesmo descritor obrigatório de Jornada:

```text
archivePath = jornada/indice.jsonl
sizeBytes, sha256                 # bytes/hash do índice
entries, entryBooks, entryLinks   # contagem exata de cada coleção
contentSha256                    # impressão semântica dos registros
parts, totalBytes                # partições e bytes, incluindo o índice
```

O índice é percorrido progressivamente, sem uma lista monolítica de partições no
manifesto/recibo. Os nomes e tipos esperados são verificados; arquivos ausentes,
extras, nomes ambíguos, caminhos inválidos e duplicatas são recusados.

## C. Existe limite artificial de quantidade?

**Não há quota fixa de anotações, citações, reflexões, registros livres, vínculos
ou conexões neste formato.** Os limites de 1 MiB por JSON e 1.024 linhas combinadas
não são aplicados aos arquivos/linhas de Jornada. O índice pode ultrapassar 1 MiB.
Não se aumentou um antigo limite de JSON para outro número maior.

Também foram removidos os limites indiretos do caminho funcional: o inventário
nativo usa uma impressão da Jornada em vez de colocar seus textos no snapshot
limitado a 8 MiB; consultas do domínio usam resumo progressivo; as criações de
partições são registradas num log privado incremental, sem estourar o journal
JSON antigo. A pasta Jornada não recebe o limite de 1.024 filhos usado nas
estruturas antigas. A contagem de partições não vira uma quota de registros.

Os demais limites do catálogo, capas e mídias continuam independentes. Inteiros
portáteis precisam ser representáveis com exatidão; espaço, memória e limites do
sistema operacional continuam finitos, conforme a seção L.

## D. Tratamento de textos extensos

O tamanho-alvo padrão de partição é **256 KiB**, usado somente para escolher o
momento de abrir outro arquivo. Uma reflexão maior recebe uma partição própria
que pode exceder o alvo. Seu texto não é truncado, descartado ou repartido em
registros com novas identidades.

Cada linha é um objeto JSON completo, seguido de LF. Quebras de linha do conteúdo
são escapadas pelo JSON e recuperadas integralmente. UTF-8 estrito preserva acentos,
Unicode, emojis, aspas, barras e demais caracteres. O leitor não estabelece um
limite de comprimento herdado de `reading.json`.

Os textos também são lidos do SQLite com `substr` em blocos de 32.768 pontos
Unicode, com reconstituição exata. Cabeçalhos e cada resposta do cursor permanecem
pequenos: uma reflexão inteira não depende do tamanho padrão de CursorWindow.
A estratégia cobre extração nativa e conferência do domínio pela conexão SDK na
transação de restauração. A suíte inclui uma janela sintética de 256 KiB para
reconstituir um texto acima de 1 MiB. É uma verificação local, não um teste Android.

O I/O é feito em blocos de 64 KiB. O serializador/parser materializa **um registro
individual**, portanto a memória depende do maior registro, não do diário inteiro.
Isso é uma limitação técnica explícita; não se promete memória constante para uma
única reflexão arbitrariamente maior que a memória do aparelho.

## E. O processamento é progressivo?

Sim. No Android, cursores SQLite alimentam o writer por registro; partições e índice
são escritos gradualmente. Não existe `getAll()` de Jornada na exportação funcional.
O código compartilhado oferece `journeyRows` com cursor por UUID, `writeJourney`,
`readJourney` e `verifyJourney`, usando iteradores assíncronos.

A inspeção/cópia nativa lê o índice por linha e abre as partições conforme precisa.
A restauração retorna um registro por resposta da bridge e insere no contexto
transacional existente. Metadados do inventário/limpeza e de streams podem consumir
memória por arquivo; os textos do diário não ficam reunidos em uma coleção global.

A fonte Web mantém a arquitetura IndexedDB/CAS da fase anterior. O codec e a
restauração externa foram testados nesse adaptador, inclusive após reabertura.
Seu snapshot de domínio já materializa o catálogo local por desenho; esta fase
não redesenha essa persistência nem habilita transporte de pasta na Web/PWA.

## F. Hashes, manifestos e recibos

- Cada partição tem SHA-256, tamanho e contagem de linhas declarados no índice.
- O índice tem SHA-256 e tamanho declarados no manifesto v4 e no recibo v4.
- O tuple de `setSha256` da versão 4 incorpora o descritor completo de Jornada,
  além de `dados.zip` e das mídias. V3 conserva seu tuple anterior.
- O ZIP continua com suas verificações CRC/SHA existentes.
- Cada coleção e a soma de bytes/partições precisam conferir integralmente.
- `contentSha256` cobre tipo de coleção, UUID e todos os valores de cada registro,
  em ordem definida. Números usam identidade IEEE-754 no fingerprint para evitar
  diferenças de notação exponencial entre Java/Kotlin e JavaScript. Esse envelope
  numérico pertence ao cálculo do hash; os dados JSONL conservam números normais.

O nativo revalida o conteúdo SQLite da origem antes da escrita/confirmação. O
recibo de conclusão só aparece depois do readback, da verificação dos arquivos
e da última confirmação da origem. Alterações ou falta de arquivos não podem
produzir uma conclusão válida. Hashes verificam integridade, não assinatura pessoal.

## G. Restauração

A inspeção verifica o conjunto e emite uma referência opaca à origem selecionada.
O leitor nativo aceita essa referência, sem aceitar URI/path/SQL arbitrários do JS.
Durante o consumo, revalida o índice, hashes, UTF-8, linhas, modelos, ordem, UUIDs
e contagens. Se o conjunto mudar após a inspeção, a leitura na transação falha.

As obras são importadas primeiro. Registros mantêm seus UUIDs; vínculos resolvem
os IDs locais **pelos UUIDs das obras** no destino. Conexões mantêm seus UUIDs,
direção e tipo. FKs, UNIQUE, validações e consulta recursiva de inspiração impedem
referências inválidas, duplicatas, autoassociação e ciclos de inspiração.

Antes do recibo, a impressão calculada sobre os dados persistidos precisa conferir
com a impressão declarada. A reconciliação/ativação existente usa o digest do domínio
com esse resumo. Após o commit, nenhum arquivo da pasta de origem é necessário
para consultar os textos: eles pertencem ao banco da nova biblioteca.

## H. Atomicidade e isolamento

Reutiliza `RestoreImportContext`, `SqlRestoreDomain`/`WebRestoreDomain` e o executor
atual. Livros, acompanhamento, registros, vínculos, conexões e recibo SQL/CAS são
confirmados **na mesma transação**. Leitura/parse/inserção progressiva ocorre dentro
dessa transação do destino isolado; ela pode durar mais com diários grandes.

Qualquer falha antes do commit desfaz todas as linhas, incluindo o recibo. Nenhuma
ativação pode considerar esse destino íntegro. Os arquivos de mídias já copiados
seguem o journal e a política de retenção/limpeza exclusiva existentes.

O catálogo anterior não é substituído, mesclado, limpo ou retargeteado. A identidade
de biblioteca é resolvida antes da operação, e somente o destino autorizado é
escrito. A origem permanece intacta. A ordenação Web foi ajustada para a comparação
binária usada pelo cursor; UUIDs com letras maiúsculas também são preservados.

## I. Compatibilidade

| Entrada | Resultado |
| --- | --- |
| V3 anterior, sem Jornada | Leitura existente; coleção pessoal vazia |
| V3 da Fase 2.1.1 com `reading.json.journey` | Coleção embutida restaurada; próxima exportação usa v4 externo |
| V4 com Jornada vazia | Índice e descritor obrigatórios, zero partições/contagens |
| V4 com registros | Leitura externa progressiva, com contagens e relações completas |
| V4 com `reading.json.journey`, mesmo vazio/null | Recusado como representação ambígua |
| V3 com pasta externa não declarada ou v4 incompleto | Recusado; não há fallback que apague registros |

V1/v2 não retornaram ao fluxo comum. Versões futuras desconhecidas são recusadas.
O formato de banco permanece 3; `formatVersion:4` é a versão do **backup**.
App anterior que conhece somente v3 não é consumidor compatível de um backup v4.

## J. Testes realizados

Somente dados sintéticos, arquivos exclusivos em `/tmp`, SQLite desktop e backends
de teste. Nenhuma consulta, exportação ou restauração de biblioteca pessoal.

| Cenário | Resultado |
| --- | --- |
| 100 entradas + 100 vínculos + 99 conexões | Exportação, hashes, restore e reexportação equivalentes |
| 1.500 entradas + 1.500 vínculos + 1.499 conexões | Aprovado, sem quota antiga |
| 5.000 entradas + 5.000 vínculos + 4.999 conexões | Aprovado, incluindo reflexão acima de 1 MiB |
| Índice com 7.499 partições, acima de 1 MiB | Aprovado em arquivos JSONL reais |
| Nativo JVM: 5.000 entradas e reflexão extensa | Escrita e verificação aprovadas |
| TypeScript → Kotlin e Kotlin → TypeScript | JSONL e recibo v4 aprovados; Unicode, quebras, barras e valores numéricos preservados |
| Texto SQLite extenso com respostas limitadas por janela sintética | Reconstituído integralmente por blocos |
| Web CAS externo + reabertura | Dados e recibo preservados, incluindo UUIDs com maiúsculas |
| Arquivo ausente/truncado, hash/índice alterado | Recusados |
| Falha na criação de partição; registro/vínculo inválido | Falha sem conclusão/commit parcial |
| Cancelamento na exportação e durante o restore | Writers encerrados/rollback; origem preservada |
| Corrupção depois da inspeção, durante o consumo | Rollback completo de dados e recibo |
| V3 sem Jornada; v3 embutido → v4; v4 vazio/com dados | Aprovados |
| PDF/EPUB/áudio selecionados ou omitidos | Seleções preservadas; Jornada obrigatória nos dois casos |

Verificações finais: **307 testes JS aprovados em 13 arquivos**, incluindo os
17 testes de `journey_scalable_backup.test.ts`; **67 JVM aprovados e um ignorado
preexistente**, incluindo sete de `JourneyJsonlTest`. TypeScript, `git diff --check`,
builds Web/PWA e homologação e compilação Kotlin/Java passaram. Os avisos conhecidos
de chunks grandes/Gradle não foram tratados como homologação física.

JS dirigido: `journey_scalable_backup`, `personal_entries`, `backup_hybrid`,
`backup_hybrid_lifecycle`, `backup_hybrid_metrics`, `backup_v2_restore_execution`,
`backup_v2_restore_android`, `backup_v2_restore_planning`, `backup_v2_export`,
`library_activation`, `backup_v2_android_connections`, `opfs_storage` e
`backup_settings_presentation`, em `src/__tests__`.
Comando: `npx vitest run <arquivos> --maxWorkers=1 --no-file-parallelism`.

JVM dirigido: `JourneyJsonlTest`, `HybridBackupStreamsTest`,
`LibraryActivationPolicyTest`, `RestoreReceiptPolicyTest`,
`BackupRestoreInspectionTest` e `SyntheticExportPolicyTest`.
O teste usa `org.json:json:20240303` em **testImplementation**, porque o SDK Android
fornece stubs de JSON em testes JVM. Essa dependência não entra no aplicativo.
Os ensaios cruzados usam o parâmetro JVM `journey.fixture` apontando para a pasta
exclusiva de fixtures sintéticas gerada pelo codec TypeScript.

## K. Cancelamento e interrupção

Na exportação, checks entre registros/blocos e os recursos nativos existentes
interrompem o trabalho. `backup-completo.json` é escrito somente na finalização
verificada. Antes dessa etapa, o cancelamento aguarda o writer terminar e consulta
a evidência durável antes da limpeza. Depois de uma conclusão real, ela é
reconciliada e preservada, mesmo que a confirmação JS tenha sido perdida.

A criação de cada documento SAF mantém intenção e reconhecimento. Para Jornada,
os reconhecimentos seguem um log privado incremental, com sync, incluindo
reconhecimento de exclusões; o JSON do journal guarda apenas a referência ao fluxo.
A limpeza prova o inventário inteiro, recusa filhos estranhos e só elimina arquivos
exclusivos dessa operação. Resultado de criação/fechamento incerto preserva dados
e bloqueia a liberação como no mecanismo anterior. Não há exclusão global.

Na restauração, o sinal é verificado entre registros e depois da conferência do
domínio. Antes do commit, o cancelamento desfaz a transação. Após um commit real,
o recibo manda reconciliar; não se apagam linhas já confirmadas nem se repetem
INSERTs. Interrupção do processo continua coberta pelo journal/recibo existentes.

## L. Limitações físicas e técnicas

- Memória da VM/bridge e tamanho de um valor SQLite condicionam o **maior registro
  individual**. Não há truncamento nem quota de texto do `reading.json` na Jornada.
- Há necessidade de espaço para o snapshot privado de exportação e o destino.
  A restauração usa espaço SQLite, índices e journal transacional. Falta de espaço
  pode interromper a operação, preservando a origem e evitando conclusão parcial.
- Cursores/transações consistentes, hashes, muitas conexões e busca por nomes SAF
  podem consumir tempo. O prazo operacional nativo existente é preservado; ele não
  é uma quota de quantidade de registros. Desempenho e concorrência exigem medidas
  em aparelho e provedores reais.
- Os limites existentes de `dados.zip`, livros/capas/leitura e mídias permanecem
  próprios dessas estruturas. O limite de bytes de mídia não foi transferido para
  a quantidade total nem para os textos da Jornada.
- A Web conserva seu domínio IndexedDB/CAS e a indisponibilidade anterior do
  transporte de pasta. Não foi criada uma alternativa v1/v2 para o usuário.
- Um backup v4 requer consumidor v4; a compatibilidade entregue permite ao código
  novo ler os backups v3 anteriores.

## M. Homologação Android pendente

Após autorização específica para empacotar/instalar a homologação, validar com
catálogo sintético: exportar/restaurar 100, 1.500 e 5.000 registros com vínculos e
conexões; texto extenso; SAF e readback; ativar/reabrir e comparar semanticamente;
voltar à biblioteca anterior; cancelar geração/cópia/restauração; interromper antes
e depois do commit; simular espaço insuficiente e permissão revogada.

Conferir também SQLite concorrente, tempo/memória para o maior registro, tamanhos
reportados e comportamento do provedor. As evidências locais/JVM/cross-language
não substituem esses cenários físicos. Nenhum deles foi alegado como executado.

A única atualização visual de backup foi tornar descrições/contagens coerentes
com a inclusão obrigatória de Jornada e com os formatos aceitos, em todas as
traduções existentes. Fluxo, opções de mídia, identidade visual e telas da versão
2.0 foram preservados. A Fase 2.1.2 depende de um pedido separado.
