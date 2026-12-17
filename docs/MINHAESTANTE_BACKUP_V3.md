# Backup Híbrido v3 — contrato e homologação

**Evolução local — 16/12/2026, Fase 2.1.1A:** o exportador funcional agora
produz formato de pasta **v4**, com Jornada obrigatória sob `jornada/`, em JSONL
particionado. O consumidor aceita v3 anterior, v3 com Jornada embutida e v4.
As evidências físicas abaixo correspondem ao v3; testes locais e pendências
Android do v4 estão no [relatório escalável](MINHAESTANTE_2_1_1A_BACKUP_ESCALAVEL.md).
Nenhum novo APK/AAB, instalação ou artefato submetido foi produzido nesta etapa.

**Atualização de distribuição — 14/12/2026:** por autorização explícita, os mesmos
serviços foram habilitados e instalados no aplicativo principal `com.booknookapp`,
mantendo certificado, versão e dados existentes. A auditoria de empacotamento e a
abertura passaram; não houve nova campanha física de backup. O transporte Web/PWA
continua indisponível. A restrição histórica a DEV/homologação abaixo foi ampliada
somente para o release Android preparado com capability/marker próprios. Ver
[registro de instalação e limites](MINHAESTANTE_5_2_GERENCIAMENTO_BIBLIOTECAS.md#atualização-do-aplicativo-principal-autorizada--14122026).

**Consolidação funcional validada na homologação Android em 10/12/2026**, no ciclo
sintético descrito ao final: exportação, integridade independente, restauração
isolada, ativação/reabertura/retorno e cancelamento ao sair com liberação posterior.
Arquivos multigiB, provedores variados e interrupção durante commit não foram
ensaiados fisicamente; os limites e as evidências controladas continuam explícitos.

Decisão de produto de 09/12/2026: o fluxo normal usa somente v3. Seleção de versões
e importação automática de ZIP v1/v2 foram retiradas dessa interface. Os codecs,
recibos e catálogos históricos continuam internos; nenhum banco é substituído ou
mesclado. Android DEV/homologação mantém o gate nativo. Nas plataformas onde o
transporte por pasta ainda não existe, a interface informa indisponibilidade, sem
oferecer outro formato como fallback.

## Contrato portátil para conversão externa

Cada operação cria uma subpasta exclusiva `MinhaEstante_Backup_<UUID>` na pasta SAF
escolhida. Nela ficam `dados.zip`, `arquivos/ebooks/`, `arquivos/audiolivros/` e,
somente após verificar os bytes, `backup-completo.json`. Diretórios vazios de mídia
são permitidos. Nenhum caminho absoluto, URI SAF ou token de armazenamento entra
nos arquivos portáteis.

`dados.zip` contém exclusivamente `manifest.json`, `books.json`, `reading.json` e
as capas declaradas em `covers/`. STORE e DEFLATE são aceitos, com CRC e SHA-256
verificados; duplicatas, caminhos inesperados, travessia e criptografia são
recusados. Não adicionar entradas explícitas de diretório ao gerar um conjunto
para este validador v3. JSON usa UTF-8; hashes são hexadecimais minúsculos dos bytes
efetivos, tamanhos são inteiros em bytes.

| Arquivo/campo | Contrato |
| --- | --- |
| `manifest.json` | Objeto com `format: "minhaestante-backup"`, `formatVersion: 3`, `backupId`, `createdAt`, `options`, `counts`, `bibliography`, `reading`, `covers`, `media`, `acknowledgedOmissions`. `appVersion` é opcional. Não usar `backupVersion`. |
| `backupId` | ID lógico estável do conjunto; o exportador gera `backup-<UUID>`. IDs portáteis usam `[a-zA-Z0-9_-]{1,128}` e são únicos no respectivo domínio. |
| `createdAt` | Data UTC ISO 8601; o exportador usa `YYYY-MM-DDTHH:mm:ss.sssZ`. |
| `options` | `{includeEbooks:boolean, includeAudiobooks:boolean}`; ambas falsas continuam gerando v3 com todo o histórico e Lendo. |
| `counts` | Inteiros `books`, `covers`, `eligibleMedia`, `includedMedia`, `omittedMedia`, `unavailableMedia`. Elegíveis incluem categorias não selecionadas; omitidos = elegíveis − incluídos. No v3 concluído, indisponíveis = 0 e `acknowledgedOmissions: []`. |
| `bibliography`, `reading` | Descritores `{archivePath,sizeBytes,sha256}`, com caminhos exatos `books.json` e `reading.json`. |
| `covers` | Lista de descritores com caminhos únicos `covers/<identificador>.png|jpg|jpeg|webp`. Cada capa deve ser referida por um livro e cada referência local deve estar no inventário. |
| `books.json` | Array do modelo `Book` em `src/types/book.ts`. Preservar UUID, origem, identidade externa, metadados, empréstimo, avaliação e datas. IDs numéricos são remapeados na restauração. `tenho_fisico` é posse independente dos 1–3 `formatos`; `status_leitura` não implica acompanhamento. `capaLocalPath` aponta para a entrada ZIP; `capaUrl` aceita URL HTTPS portátil ou null, nunca caminho privado ou dados embutidos. |
| `reading.json` | Objeto `{readerPositions:[],sessions:[],progress:[],tracking?:[]}`. Ausência de tracking significa nenhum vínculo deliberado, sem inferência a partir do status do livro. |
| `media` | Inventário de todos os anexos, incluindo categorias não selecionadas. Até um slot `ebook` e um `audiobook` por UUID de livro. |

Cada item de `media` tem `id`, `bookUuid`, `type`, `format`, `filename`,
`sizeBytes`, `sha256`, `createdAt`, `updatedAt` e `state`. `type=ebook` aceita
`epub|pdf`; `type=audiobook` aceita `mp3|m4a|m4b`. MP4 não é formato do modelo.
Nome original é apenas nome de arquivo seguro, sem diretórios. Datas de registros
são timestamps inteiros não negativos em milissegundos, distintos de `createdAt`
ISO do conjunto.

Para `state=included`, tamanho positivo e hash são obrigatórios e `archivePath` é
`arquivos/ebooks/<sha256>.<formato>` ou
`arquivos/audiolivros/<sha256>.<formato>`. Os bytes ficam fora do ZIP. Conteúdo
idêntico com mesmo tipo/formato pode compartilhar o arquivo físico, mantendo
todos os vínculos lógicos. Para `state=omitted`, o motivo é exclusivamente
`reason: "category-not-selected"`, sem `archivePath`; tamanho/hash desconhecidos
podem ser null. Selecionar uma categoria com arquivo indisponível impede concluir
o conjunto; não se fabrica uma confirmação parcial.

Campos de leitura seguem os contratos existentes em `src/types/digitalMedia.ts`
e `src/services/reader/ReadingTracking.ts`:

- Posição: `{id,attachmentId,locationType,location,updatedAt}`. Localização é string
  CFI (`epub_cfi`), página começando em 1 (`pdf_page`) ou segundos não negativos
  (`audio_seconds`). O tipo deve corresponder ao formato do anexo.
- Sessão: `{id,bookUuid,status,startedAt,completedAt?,abandonedAt?,updatedAt}`;
  status `active|completed|abandoned`, com datas coerentes e uma sessão ativa por
  obra. Progresso referencia seu `sessionId`.
- Progresso: `{id,sessionId,unit,currentValue,totalValue?,source,updatedAt}`;
  unidade `pages|percentage|seconds`, origem `manual|reader_device`. Páginas são
  inteiras; total conhecido não pode ser menor que o valor atual.
- Lendo: `{id,bookUuid,format,attachmentId,currentValue,totalValue,chapter,createdAt,updatedAt}`;
  formato `fisico|pdf|epub|audio`, um vínculo por obra. Anexo pode ser null; nunca
  inferir um acompanhamento ao abrir arquivo. EPUB sem percentual confiável usa
  capítulo/CFI e valores null. Não converter telas em páginas.

Posições e vínculos de mídia omitida são transportados como metadados: a
restauração conserva a informação portátil no catálogo, sem fabricar anexo
disponível nem botão Continuar. Uma reexportação sem mídia conserva essa
informação. Sessões e progresso não dependem da inclusão dos binários.

`backup-completo.json` tem exatamente:

```json
{
  "format": "minhaestante-backup",
  "formatVersion": 3,
  "backupId": "backup-<UUID>",
  "createdAt": "<UTC ISO>",
  "data": {"relativePath": "dados.zip", "sizeBytes": 0, "sha256": "<hash>"},
  "files": [],
  "setSha256": "<hash do conjunto>"
}
```

O exemplo é estrutural: substituir placeholders e tamanho zero pelos valores
reais antes de validar. `files` contém um item por vínculo incluído, com exatamente
`id`, `relativePath`, `sizeBytes`, `sha256`, `type`, `format`, `bookUuid`. Esses
valores precisam concordar com o manifesto; os bytes de cada caminho físico
único são verificados separadamente. `data.sha256` é o hash do ZIP inteiro,
incluindo seus headers; hashes do manifesto são dos conteúdos descompactados.

Para calcular `setSha256`, serializar em JSON compacto e UTF-8 a tupla:

```text
[format,3,backupId,createdAt,
 ["dados.zip",data.sizeBytes,data.sha256],
 [[id,relativePath,sizeBytes,sha256,type,format,bookUuid], ...]]
```

Ordenar os itens por `relativePath`, depois `id`, por comparação lexical ASCII;
sem ordenação dependente de locale, espaços ou escaping de `/`. Aplicar SHA-256
ao resultado. Implementações normativas: `completionTuple` em
`src/services/storage/backupHybrid/contracts.ts` e `HybridBackupMarker.digest`
no código Android. O marcador sozinho não comprova integridade: conferir ZIP,
inventário, relações, CRC, hashes e todos os arquivos externos.

Um conversor externo futuro deve construir esse conjunto a partir de uma cópia
autorizada, preservar dados/UUIDs já existentes e declarar omissões reais. UUIDs
ausentes precisam ser gerados uma única vez e reutilizados nos vínculos. Não
deduplicar livros por título/ISBN, inferir posse, fabricar acompanhamento ou
adivinhar arquivos ausentes. Não há conversor v1/v2 automático nesta entrega.
Os validadores TypeScript/Kotlin existentes são a referência executável para
aceitar o resultado convertido.

## Limites efetivos e custo de I/O

| Componente | Política implementada, sem promessa ilimitada |
| --- | --- |
| ZIP de dados | 104 MiB de ZIP, 101 MiB descompactados de dados/capas; JSON de até 1 MiB por entrada, capa de até 2 MiB, expansão até 1000×. O envelope v3 limita o inventário a 1.024 entradas/vínculos. |
| Mídias externas | Até 8 GiB por mídia e 64 GiB no conjunto; inteiros seguros no JS e `Long` no Android. O teto de 101 MiB não se aplica à soma das mídias externas. |
| Streaming | Buffers de 64 KiB. Nenhuma mídia completa cruza a bridge/Base64, SQLite ou localStorage. Metadados/capas pequenos têm transporte limitado separado. |
| Espaço | SAF consulta espaço disponível quando o provedor o informa; reserva mínima de 16 MiB. Espaço desconhecido exige consentimento no fluxo; falhas reais não são sucesso. ZIP exige cache privado limitado; mídias restauradas vão para armazenamento gerenciado exclusivo do catálogo. |
| Tempo | Inspeção/cópia do ZIP mantém janela de 120 s; streams externos e sessão de exportação v3 têm teto de 24 h. Provedor bloqueado pode atrasar o cancelamento cooperativo; a interface não libera outra operação enquanto o encerramento não foi comprovado. |
| Leitura | Os limites dos leitores são independentes do transporte de backup; por exemplo, o leitor EPUB limita seu temporário a 64 MiB. Transportar uma mídia não garante suporte de renderização/reprodução. |

Exportação verifica uma passagem de cópia e uma de readback por caminho externo
único, antes do marcador. Métricas nativas: preparação, ZIP, cópia, verificação,
bytes transferidos e vazão média. A restauração v3 usa o fingerprint já verificado
como expectativa do importador existente, evitando outra passagem integral só
para calcular a expectativa; mantém validação de formato, hash no ingresso e
readback gerenciado. Revalidações do planner não repetem o hash de todas as mídias
externas; cada cópia continua confrontada com tamanho/hash esperados. Há leituras
adicionais para a reconciliação de arquivos comprometidos, conservadas por sua
garantia de integridade.

## Cancelamento e recuperação automática

O fluxo normal reutiliza o lock de exportação para excluir backup/restauração
simultâneos; o mutex nativo e os leases existentes impedem sobreposição de
escritores e troca de catálogo. Cancelar, sair da tela ou ir ao segundo plano
solicita interrupção. O seletor SAF/permissão necessária fica dentro do fluxo e
não dispara cancelamento apenas por pausar a Activity.

Exportações registram no mesmo journal a intenção de criação e a identidade de
cada documento SAF criado, antes de escrever. A limpeza aguarda a fila serial,
confere a árvore e recusa qualquer documento desconhecido. Remove somente o
inventário exclusivo incompleto e seu staging privado. Uma janela de criação sem
URI confirmada ou uma falha de exclusão permanece protegida. Arquivo final válido
e integralmente verificado é reconhecido como concluído, sem repetir a cópia.

Restaurações consultam o recibo SQL atômico antes de cancelar. Sem commit e com
domínio vazio, limpam somente capas com prova de criação e mídias unlinked no
journal do target. O catálogo vazio da tentativa sai da lista de bibliotecas;
banco/owner/journal mínimos são conservados para provar o encerramento. Com commit,
reconciliam o resultado existente; não apagam a biblioteca. Cache ZIP novo de uma
tentativa tem propriedade registrada e limpeza exclusiva; caches históricos ou
de propriedade desconhecida não são varridos/apagados.

Na inicialização, operações não terminais são encerradas automaticamente quando
as provas permitem. Não há retomada de streams/INSERTs, lista de journals ou
botões de revisão no fluxo normal. Incógnitas de integridade exibem mensagem
simples e bloqueiam nova tentativa; não há recibo inventado nem limpeza global.

## Evidências históricas — 09/12/2026

75 testes Vitest direcionados aprovados (70 de backup/cancelamento e cinco de
leitura); 84 JVM direcionados aprovados e três ignorados. Os seis testes de
ownership/limpeza afetados pela última alteração foram reexecutados e passaram.
TypeScript, compilação Kotlin/Java, APK de homologação e build público aprovados.
Testes JVM não comprovam SAF físico. Bundle público auditado sem leitores, Lendo
ou bridge/operações v3. A suíte geral anterior não foi repetida.

APK atualizado no Android físico após autorização específica: pacote
`com.booknookapp.homolog`, versão 31 / 2.0-31, mesmo certificado, 14.060.421 bytes,
SHA-256 `e1daf4d12c6ede4e788006f285a4b397fb01a8266c5901ab40ecd145ac8606e7`.
`install -r`: Success; hash relido idêntico, abertura Status: ok, data original da
homologação e metadados do pacote principal preservados.

A preparação restaurou três obras sintéticas, uma capa e três anexos por SAF na
biblioteca isolada; posições e acompanhamentos foram criados pelas telas reais.
A exportação nativa apresentou conclusão verificada e três mídias externas.
Métricas do caso pequeno: preparação 2.178 ms; ZIP 200 ms; cópia 1.230 ms;
verificação 359 ms; 51.038 bytes transferidos. Soma das etapas: 3,967 s;
vazão agregada aproximada de 12,9 kB/s, dominada pelo custo fixo de documentos SAF.
Isso não mede vazão sustentada de arquivos grandes.

O ciclo nativo exportar → restaurar → ativar → reiniciar → retornar ainda está
em investigação: a seleção para restauração não chegou à prévia verificada.
Cancelamento físico e comparação independente de hashes ainda não têm aceite.
As regras de cancelamento/limpeza e reinicialização têm as regressões dirigidas
acima, sem substituírem a prova em SAF real.


## Preparação da consolidação — 10/12/2026, antes da autorização de APK

A 5.1B foi encerrada funcionalmente pelo usuário. Esta retomada se limita ao
backup v3; não repete a campanha dos leitores ou dos formatos legados.

A inspeção de código confirmou o transporte externo incremental, os tetos
separados de ZIP/mídia, os recibos e a limpeza por ownership já existentes.
Não foi criada outra arquitetura ou alterado SQL/DDL. Três lacunas locais foram
tratadas:

- Métricas agora somam preparação JS e nativa, incluindo staging e revalidações,
  em vez de substituir o valor nativo pela preparação inicial JS. Informam
  `totalMs`, `selectionMs` e `processingMs`, além das quatro etapas e bytes de
  ZIP/mídias. Total vai do início da preparação até a confirmação verificada;
  seleção mede o intervalo do seletor SAF e retorno nativo, incluindo sua criação
  inicial da pasta. Processamento desconta esse intervalo, sem fingir que a soma
  das etapas era a duração real. A interface identifica cada valor nas seis línguas.
  O contador de bytes cobre ZIP e mídias, sem contar o pequeno marcador final.
- Streams SAF da inspeção v3 passam pelo registro de cancelamento já existente.
  Cancelar/segundo plano consegue fechar o input corrente; fechamento confirmado
  remove seu registro, falha de close conserva a proteção, inclusive em pedidos
  posteriores de close do mesmo stream. Diagnóstico nativo
  informa somente operação, enum da etapa e código fixo; nunca nomes, URIs ou
  conteúdo. A pasta/cache continuam sujeitos às mesmas provas de propriedade.
- Recuperação também remove staging privado de operações v3 já terminais. Isso
  cobre morte do processo depois do recibo de conclusão e antes do finally JS,
  sem tocar nos documentos SAF concluídos ou apagar journals. A função existente
  de limpeza foi extraída para permitir regressão JVM com arquivos reais: somente
  o diretório exato da tentativa, sob cache, com filhos stage de nome esperado;
  irmão, backup concluído, filho desconhecido ou raiz externa são preservados.

**Reprodução física na instalação existente:** abertura COLD da homologação e
seleção SAF da pasta sintética anterior chegaram à prévia verificada: três livros,
uma capa, três mídias, três acompanhamentos, duas posições, nenhuma omissão.
O bloqueio relatado em 09/12 não foi reproduzido nessa seleção. Não foi inventada
uma causa ou atribuída sua solução às correções ainda não instaladas. Nenhuma
restauração foi iniciada nessa inspeção; a prévia foi liberada pelo fluxo normal.

Verificações desta retomada, antes de eventual instalação autorizada:

- Vitest: 19 aprovados em três arquivos (formato/executor híbrido, ciclo de vida e
  métricas); SQLite desktop/doubles, não transações do plugin Android.
- JVM dirigido final: 18 aprovados, dois ignorados por dependerem de fixtures externas,
  zero falhas. Após a correção final, os mesmos quatro grupos foram repetidos.
  Inclui limpeza exclusiva/idempotente de staging terminal, bloqueio/fechamento de stream, incerteza de close, cópia
  incremental de 102 MiB, cleanup, ownership e staging; não é SAF físico.
- TypeScript aprovado pelo script de homologação; bundles da homologação e shell
  separados aprovados em `/tmp/minhaestante-homologation.Euihf4`.
- Compilação Kotlin/Java da homologação: BUILD SUCCESSFUL. A primeira chamada
  do wrapper encontrou cache Gradle fora do sandbox somente leitura; compilação
  repetida com acesso autorizado ao cache existente passou, sem APK.
- Build público Vite/PWA aprovado. Auditoria de 14 JS sem operações v3, leitores
  ou controles novos; modelos comuns do banco podem conter tracking, sem habilitar
  sua interface. Homologação contém operações v3 e licenças do shell separado.
- `git diff --check` aprovado. Avisos existentes de bundle grande e depreciações
  Gradle permanecem. Sem `cap sync`, alteração de versão/assinatura ou assets
  rastreados, pacote novo, instalação, limpeza global, commit ou push.

Nesse ponto da preparação, faltava a autorização específica de APK/atualização
exigida pelo AGENTS.md; o ciclo físico ainda não estava concluído. A autorização
e os resultados posteriores estão registrados a seguir.
Logs: `/tmp/minhaestante-v3-consolidacao-{tests,homologation,native,jvm,public}.log`;
auditoria em `/tmp/minhaestante-v3-consolidacao-isolation.json`. Capturas sintéticas
`/tmp/minhaestante-v3-*.png`, fora do repositório.


## Atualização autorizada e ciclo físico — 10/12/2026

O usuário autorizou explicitamente gerar e atualizar somente a homologação.
`build_android_homologation.sh --apk` terminou com **BUILD SUCCESSFUL**, com assets
independentes em `/tmp/minhaestante-homologation.vOtMXk`, sem cap sync. APK
`com.booknookapp.homolog`, versão **31 / 2.0-31**, **14.060.997 bytes**, SHA-256
`151d6c9ae70c91bfe0f509ebd1622e454854183a90450f68f23b0ab951bbe272`.
Certificado verificado e igual ao instalado anteriormente; auditoria confirmou
módulos v3, shell/licenças, depuração nativa/WebView desativada, ausência de
MANAGE_EXTERNAL_STORAGE e de bancos/mídias/ZIPs nos assets.

`adb install --no-streaming -r`: **Success**. APK relido após atualizar: SHA-256
idêntico ao auditado. Abertura **Status: ok / COLD**. A instalação original da
homologação permaneceu em 01/12; versão e datas do pacote principal permaneceram
iguais. Sem mudança de versão/assinatura, uninstall ou limpeza de dados.

### Exportação e integridade independente

A biblioteca sintética anterior, identificada na interface como **Biblioteca
restaurada 2**, continha três livros, uma capa, três anexos, três acompanhamentos,
duas posições, sete sessões e seis registros de progresso. Os checkboxes foram
observados inicialmente desmarcados e ambos selecionados para o ensaio completo.
Não foi criada outra fixture nem aberto um leitor.

O fluxo normal criou `MinhaEstante_Backup_463f0f3d-fcfe-4f53-98d4-319a2fea7d32`
sob a nova pasta de ensaio `MinhaEstante-v3-1012-e43c9b7a`, em Downloads, e informou
**Backup concluído e verificado**. Os cinco arquivos foram relidos por ADB para
`/tmp`, sem consulta a banco privado. Verificação independente em Python confirmou:

- `dados.zip`: **2.975 bytes**, somente manifesto, livros, leitura e uma capa PNG;
  CRC de todas as entradas e tamanho/SHA-256 de cada payload conferidos.
- EPUB **1.934 bytes**, PDF **4.721 bytes** e MP3 **41.700 bytes**, em pastas externas,
  sem compressão dentro de dados.zip. Tamanho/SHA-256 de cada arquivo conferidos.
- Inventário sem arquivos inesperados; referências, marcador e hash canônico do
  conjunto conferidos. `backup-completo.json`: **1.345 bytes**; conjunto físico de
  cinco arquivos: **52.675 bytes**. Contador de payload do app: **51.330 bytes**.
- Dados exportados: físico **40/200**, PDF **8/12**, EPUB capítulo 2 e CFI
  `epubcfi(/6/4!/4/2/1:0)`; posse desmarcada e status Quero Ler preservados nos três
  registros. Sessões/histórico e referências dos três anexos presentes.

| Medida do aplicativo na exportação física | Duração |
| --- | ---: |
| Preparação JS + nativa | 2.436 ms |
| Geração de dados.zip | 86 ms |
| Cópia das mídias | 752 ms |
| Verificação da integridade | 1.125 ms |
| Processamento, descontando o intervalo SAF | **5.068 ms** |
| Seleção SAF/retorno/criação inicial da pasta | 74.994 ms |
| Total observado até a confirmação | **80.062 ms** |

O intervalo SAF inclui a navegação e criação de pasta por este ensaio assistido;
não representa custo de cópia. A soma das quatro etapas é 4.399 ms; os 669 ms
restantes do processamento incluem bridge/coordenação e validações fora dessas
etapas. No caso pequeno, preparação foi o maior componente; ZIP foi pequeno.
Não se calcula ganho percentual contra a medição antiga, que excluía parte da
preparação, nem se infere vazão sustentada de arquivos grandes destes 51 kB.
Deduplicação por caminho externo e uma cópia + um readback já estavam implementadas
na exportação; foram preservadas. Não se retirou uma verificação para reduzir tempo.

### Restauração, ativação e retorno

A mesma pasta nova foi selecionada pelo SAF e chegou à prévia verificada com três
livros, uma capa, três arquivos, três acompanhamentos e duas posições, sem omissões.
Após confirmação, o executor existente concluiu/reconciliou na nova **Biblioteca
restaurada 4**, sem merge/replace. A visualização nativa confirmou integridade,
três livros, **duas posições, sete sessões e seis registros de progresso**; mostrou
EPUB/MP3 e PDF com os tamanhos acima e a capa restaurada. Essa verificação usa os
arquivos gerenciados do destino e os recibos/fingerprints existentes, não apenas
a disponibilidade da pasta de backup. Não foi extraído SQLite privado nem feita
comparação externa de todas as suas colunas.

A nova biblioteca foi ativada com confirmação. Após operação concluída e bootstrap
carregado, `am force-stop` encerrou o processo; `pidof` não encontrou processo, e a
abertura seguinte foi **COLD**. Minhas bibliotecas continuou mostrando **Biblioteca
restaurada 4 ativa**. Os cards restaurados conservaram PDF **8/12**, EPUB **capítulo
2/posição salva** e físico **40/200**. Não se abriu PDF/EPUB ou reproduziu áudio.

O botão Voltar à biblioteca anterior confirmou a **Biblioteca restaurada 2**, que
voltou a ficar ativa com três livros. A nova 4 permaneceu disponível. Após o ensaio
de cancelamento abaixo, os três cards da 2 foram novamente conferidos com os mesmos
valores, sem edição de cadastro, progresso ou histórico. Homologação deixada na Home
da biblioteca anterior, sem leitor ou operação aberta.

### Cancelamento físico ao sair e liberação

A primeira tentativa curta terminou antes de acionar Home: o observador temporário
esperava `mResumedActivity`, enquanto o aparelho informa `topResumedActivity` /
`ResumedActivity`. **Não foi contada como cancelamento.** O backup adicional
`0f1bf9cb-3898-47d7-82bf-3d3a4c4c1926` concluído foi preservado. Corrigiu-se somente
o script de observação em `/tmp`, sem mudar o aplicativo, e repetiu-se esse ensaio.
Não houve segundo ciclo de restauração ou campanha de leitores.

Na repetição, a pasta exclusiva `MinhaEstante_Backup_cade7011-c583-4118-9ba2-746936951527`
foi observada criada e ainda vazia, sem marcador de conclusão. Após **357 ms** da
confirmação SAF, com a homologação retomada em primeiro plano, foi pressionada a
tecla normal **Home**. A pasta desapareceu automaticamente; a observação confirmou
a ausência **2.318 ms** após o grant. Reabertura HOT mostrou **Operação cancelada**,
sem lista, revisão ou retomada. Não houve force-stop, SQL externo, bridge injetada
ou exclusão manual nessa tentativa. O ensaio ocorreu na preparação; não se apresenta
como cancelamento durante uma cópia grande ou um commit conhecido.

Os dois backups concluídos permaneceram. Os cinco arquivos do backup principal
foram relidos novamente e todos ficaram **idênticos, byte a byte**, aos anteriores.
Uma nova exportação conseguiu abrir o seletor SAF, exercitando a verificação nativa
de ausência de pendência/lease bloqueante; foi encerrada voltando pelos níveis do
seletor, sem escolher destino ou criar outro backup. A interface confirmou esse
encerramento e permaneceu habilitada.

A remoção SAF da pasta parcial foi observada externamente. A limpeza do staging
privado integra o acknowledgement nativo e possui regressão JVM com arquivos reais;
não foi feito inventário externo do cache privado do aparelho. Cancelamento de
restauração pré-commit, incerteza de cleanup e perda de acknowledgement pós-commit
continuam cobertos pelos testes dirigidos do executor; não foram provocados no
aparelho. A reabertura física foi após resultado terminal, não uma interrupção SQL.

### Respostas A–L finais

| Item | Resultado e limite da evidência |
| --- | --- |
| A — v3 funcional? | **Sim no ciclo sintético Android homologado:** exportar, verificar, restaurar em catálogo isolado, ativar, reabrir, retornar e cancelar/liberar. Gated para DEV/homologação; não habilitado em produção/Web/PWA. |
| B — ZIP/mídias? | Dados/capa em dados.zip e três mídias externas; inventário, CRC e SHA-256 independentes conferidos. Sem binários digitais compactados no ZIP de dados. |
| C — Lendo preservado? | Três vínculos restaurados; físico 40/200, PDF 8/12, EPUB capítulo 2 após COLD. Duas posições, sete sessões e seis progressos na verificação nativa. O exportado inclui a CFI exata; não foi extraído o banco restaurado para comparação externa. |
| D — duração? | Preparação 2.436 ms; ZIP 86 ms; mídias 752 ms; verificação 1.125 ms; processamento 5.068 ms; total 80.062 ms incluindo 74.994 ms de interação SAF; 51.330 bytes de payload. |
| E — restauração correta? | Nova Biblioteca restaurada 4 concluída/reconciliada e com integridade nativa verificada, livros/capa/mídias/posições/histórico; anterior preservada. Sem dependência permanente dos arquivos de backup por contrato e conferência do destino gerenciado. |
| F — ativação/reabertura/retorno? | A 4 permaneceu ativa após processo encerrado e abertura COLD; retorno à 2 confirmado; ambas preservadas. |
| G — sair cancela? | Home cancelou a tentativa incompleta na preparação, com acknowledgement posterior à limpeza. Own SAF não provocou cancelamento nos fluxos bem-sucedidos. Cópia grande/commit não interrompidos fisicamente. |
| H — limpeza verificada? | Pasta exclusiva parcial removida pelo app e ausência observada; backup concluído relido idêntico. Staging privado por acknowledgement + JVM, sem inventário externo do cache privado. |
| I — libera nova tentativa? | Nova exportação abriu SAF após o cancelamento confirmado, sem controles de retomar/revisar. Seletor encerrado sem produzir outro conjunto. |
| J — exceções não automáticas? | Criação sem URI confirmada, filho desconhecido, close/exclusão não confirmados ou recibos/bytes divergentes preservam proteção e dados. Podem continuar bloqueando; não se fabrica cancelamento nem apaga evidência. |
| K — limites reais? | ZIP 104 MiB / dados-capas 101 MiB, JSON 1 MiB, capa 2 MiB, inventário 1.024; externos 8 GiB por arquivo / 64 GiB de conjunto, buffers 64 KiB. Stream JVM de 102 MiB aprovado; multigiB SAF não comprovado. Validação estrutural e leitores têm limites próprios. |
| L — conversão futura? | Sim, contrato portátil/hash canônico e validadores documentados. Conversor v1/v2 externo não implementado nesta entrega; fluxo normal continua só v3. |

Exportação conta caminhos físicos únicos; restauração pode copiar bytes por vínculo
lógico e exige seu orçamento/espaço correspondente, também até 64 GiB. Validação
estrutural de importação EPUB mantém mimetype inicial STORE, até 256 entradas e
2 MiB percorridos antes de encontrar o pacote; metadados individuais até 512 KiB.
Áudio MP4 mantém moov até 2 MiB / até 128 boxes. Esses limites de identificação e
os limites dos leitores não significam teto global de 101 MiB para mídias externas.

### Proteção final de fechamento após erro

Depois do ciclo físico, a revisão do caso de erro identificou que um provider
pode retornar sem erro ao repetir close depois de um primeiro close falho. O
registro não pode interpretar essa repetição como prova de encerramento. A
regressão JVM foi ampliada, falhou no código anterior e passou com falha de close
memorizada por stream; chamadas posteriores mantêm RECOVERY_REQUIRED e a proteção.
Fechamento bem-sucedido é idempotente. Os quatro grupos JVM dirigidos foram
repetidos: 18 aprovados, dois ignorados, zero falhas. Não se provocou falha de
provider no aparelho nem se repetiu a campanha funcional completa.

Sob a mesma autorização, Kotlin/Java, os testes dirigidos e assembleHomologation
foram executados com os mesmos assets Web/shell auditados, sem reconstruir os
leitores ou mudar versão/certificado: **BUILD SUCCESSFUL**. APK final novamente
com **14.060.997 bytes**, SHA-256
`76f35724e825f87fadc7c79f8ef9dff80361be660a0774d7a714b917fb1a0ce3`.
Auditoria repetida aprovou identidade, versão, certificado, gates/depuração e
assets. `install -r`: **Success**; APK final relido tem o mesmo hash. Abertura
**Status: ok / COLD**, biblioteca sintética 2 permaneceu ativa e a 4 disponível.
Versão, instalação original e pacote principal preservados; Home ao encerrar.
O ciclo completo acima pertence ao primeiro APK desta sessão (`151d…272`);
a última alteração afeta somente o caminho de falha de close, comprovado em JVM.
Não apresentar a abertura final como nova campanha física desse erro.
Logs adicionais: `/tmp/minhaestante-v3-close-regression-before.log` (falha
reproduzida), `/tmp/minhaestante-v3-authorized-close-final.log` (correção/aprovação),
auditorias `...-physical-cycle-audit.json` / `...-final-audit.json`, APK do ciclo
`...-physical-cycle.apk` e final relido `...-final-installed.apk`.


### Arquivos e evidências finais

Alterações da consolidação: `backupHybrid/android.ts`, novo `metrics.ts`, rótulos
nas seis línguas e `HybridBackupSection.tsx`; `HybridBackupStreams.kt`,
`HybridBackupFolder.kt`, `BackupV2RestorePlugin.kt`, `HybridBackupCleanup.kt` e
`BackupV2ExportPlugin.kt`; novo `backup_hybrid_metrics.test.ts`, complementos em
`HybridBackupStreamsTest.kt` / `HybridBackupCleanupTest.kt`; este relatório,
contexto, arquitetura e nota de encerramento da 5.1B. Alterações locais anteriores
preservadas. Sem SQL/DDL novo.

Testes desta consolidação: **19 Vitest aprovados; 18 JVM aprovados e dois ignorados**;
TypeScript, bundles homologação/público/shell, compilação Kotlin/Java, auditoria
pública e diff-check aprovados. Empacotamento autorizado passou depois dessas
verificações. Não se repetiram centenas de testes ou ensaios de leitores; artefatos
APK foram gerados apenas depois da autorização específica. Sem cap sync, AAB,
publicação, commit/push, merge/replace, remoção de biblioteca/anexo original,
limpeza de dados ou varredura destrutiva de caches/journals.

Evidências locais sintéticas, fora do repositório:
`/tmp/minhaestante-v3-authorized-build.log`, `...-authorized-audit.json`, APKs relidos
`...-before.apk` / `...-after.apk`, `...-physical-proof.json`,
`...-synthetic-snapshot.json`, `...-cancel-physical.json`, pastas
`...-physical-backup` / `...-physical-backup-after-cancel` e capturas
`/tmp/minhaestante-v3-*.png`. Os testes/compilações/auditoria da preparação estão
nos logs listados acima. O pequeno conjunto sintético concluído permanece no
aparelho; nenhum backup pessoal foi usado como fixture ou adicionado ao repositório.
