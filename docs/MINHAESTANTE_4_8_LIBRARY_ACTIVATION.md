# Fase 4.8 — bibliotecas ativas no Android DEV

## Estado da entrega

**Concluída no Android DEV físico em 09/11/2026**, dentro dos limites funcionais
registrados abaixo. A sequência original A → B sintética → C sintética → B → A foi
executada pelos controles normais de prévia e confirmação. B permaneceu selecionada
após encerrar/reabrir o processo, com a edição persistida. Ao terminar, a original A
voltou a ficar ativa. Os catálogos e os dados pessoais foram preservados.

A aceitação se apoia nos ensaios físicos descritos neste relatório; testes JS/JVM e
compilação são evidências complementares, não substitutos de SQLite/SAF no aparelho.

Na entrega inicial, não houve geração/instalação de APK. Na retomada física descrita
abaixo, o usuário autorizou explicitamente as atualizações DEV necessárias aos ensaios.
Package, versão e certificado foram preservados. Não houve cap sync, commit, push,
release, reset, exclusão de catálogo, migração pessoal ou uso da original como fixture.

## Uso

1. Nas Configurações DEV, abrir **Bibliotecas**. A biblioteca ativa aparece identificada.
2. Escolher **Visualizar** em um catálogo. A listagem inicial é somente um inventário;
   **Verificação necessária** não é uma certificação de integridade/disponibilidade.
3. A prévia verifica o catálogo e apresenta contagens, livros e capas. Escolher
   **Ativar biblioteca**, ler a explicação e **Confirmar troca**.
4. O aplicativo bloqueia novas operações, persiste a seleção e recarrega a interface.
   Home, Estante, busca local, detalhes, filtros e agrupamentos recebem o novo conjunto.
5. Após fechar/reabrir, o runtime lê a mesma seleção. Para retornar, usar
   **Voltar à biblioteca anterior**, visualizar e confirmar, ou escolher a original
   na lista. Ambos os catálogos permanecem existentes, sem cópia, merge ou replace.

As mensagens novas estão nos seis idiomas existentes. Nenhum seletor permanente foi
adicionado às outras telas. Não há ação de exclusão no registro de bibliotecas.

## Resolvedor e persistência

O ponto comum é `DatabaseService`, já utilizado pelos cinco repositórios. No início
exclusivo do Android DEV, ele consulta `LibraryActivation.bootstrap`. A original
continua sendo `minha_estante_db`, no mesmo local e com suas migrações anteriores.
Um destino restaurado é aberto pelo `createIsolatedAndroidRestore` existente, usando
ownership, UUID e nome resolvidos pelo runtime nativo. Não há nome de banco ou URI
recebido da interface para autorizar a troca.

A seleção (`active`, `previous`, `generation`) fica em AtomicFile no diretório privado
fixo `library-selection-dev-v1`, usando `AndroidMetadataFiles`. A escrita termina com
sync antes da resposta. Não depende de React nem de localStorage. Uma atualização
normal da instalação DEV mantém esse arquivo. Não foi criada tabela nem migração SQL.

O processo mantém uma ligação imutável com seu adaptador. A troca **não redireciona**
um singleton em uso: bloqueia operações, grava a seleção e recarrega o aplicativo.
Isso invalida formulários, seleções, caches, estados derivados e respostas pendentes.
O bloqueio modal também cobre falha de reload; neste caso é preciso fechar/reabrir.
Se a bridge falhar sem uma resposta conclusiva, o processo continua bloqueado e a
seleção é relida ao reabrir. Uma rejeição nativa anterior ao commit libera a origem.
Não há fallback silencioso para o banco original quando o selecionado é inválido.
As Configurações continuam acessíveis para examinar o problema e selecionar a original.

`LibraryOperationFence` drena operações aceitas e recusa novas continuações. Mutações
inteiras de livros, inclusive download/gravação/troca de capas, usam um adaptador
capturado até terminarem. Transações recebem seu próprio contexto. Uma resposta antiga
não passa a escrever no destino novo; a confirmação só ocorre depois da drenagem.
A carga inicial de um catálogo restaurado vazio não importa o fallback local legado.
A importação em lote nesse catálogo usa upsert transacional, preservando IDs/anexos;
o importador destrutivo v1 da biblioteca ativa fica indisponível enquanto restaurada.
A restauração v1 em outro catálogo isolado continua disponível.

## Validação e registro de origem

`LibraryActivationPlugin` existe apenas em `src/debug`. Registro na Activity exige o
package DEV; chamadas exigem também o ambiente autorizado já existente (BuildConfig,
marker, dataDir e ownership). A original é uma identidade lógica fixa: não é renomeada,
movida nem duplicada. Os outros catálogos são descobertos no diretório `restore-dev-v1`
existente da 4.6, sem reimportar backups. A lista não abre arquivos de mídia.

Prévia/ativação revalidam nome/caminho nativos, owner PREPARED, esquema v2,
`schema_migrations` 1/2 na original (ou histórico vazio legítimo do DDL isolado v2),
`quick_check`, `foreign_key_check`, UUIDs, referências,
capas decodificáveis e arquivos SAF. O esquema restaurado, FKs e índices obrigatórios
são comparados com o mesmo DDL gerado usado na criação; não são inseridas migrações
fictícias nos catálogos existentes. Capas originais recebem prova SHA persistida;
anexos são conferidos por tamanho/SHA, vínculo e árvore próprios. Mantêm-se limites
existentes do runtime de restauração/exportação; a decodificação de capas admite até
4 milhões de pixels. Não há reparo automático de uma biblioteca incompatível.

Antes da primeira ativação v2, a prévia reutiliza também `inspectRestoredLibrary`
(recibo, digest bibliográfico, staging, capas e arquivos). O nativo reutiliza
`SyntheticExportCatalog` para propriedade/recibo RECONCILED, readback e capas. A revisão
vista na prévia é relida antes da seleção, e a geração da seleção anterior é comparada.

Um selo privado de origem no target guarda versão, journal original, capas/hashes e
referências de anexos verificadas. Ele **não substitui nem altera o recibo de restore**.
Após ativação, edições legítimas não precisam reproduzir o digest imutável do backup:
a reabertura valida a estrutura atual, o journal preservado e a propriedade dos arquivos.
Uma biblioteca editada não é anunciada como reprodução byte a byte do backup original.

V1 não recebe uma afirmação de integridade v2. Restaurações v1 novas registram conclusão
nativa após a importação isolada. As antigas conhecidas pela marca local da 4.6 são
registradas somente após conferir ownership, esquema, ausência de journal/recibo v2
ou anexos, conteúdo não vazio e namespace de capas `dev-legacy-<UUID>`. Uma marca local
sozinha, ou a mera existência de um SQLite, não autoriza ativação. V1 vazio anterior
não é promovido automaticamente por esse caminho conservador.

A troca recusa leases de restauração/origem exportadora, writer/streams de exportação,
chamadas de armazenamento/seletor ainda em andamento e journals de exportação inconclusivos da origem/destino. O bloqueio
nativo de novos leases compartilha o monitor da seleção e permanece fechado até o
bootstrap seguinte. Nenhuma pendência é encerrada ou apagada pela ativação. Journals de imports incompletos
de outros catálogos não são confundidos com atividade corrente nem recuperados no alvo.

## SQLite, capas, SAF e acompanhamento

O registro SDK de `SQLiteConnection` continua único. Abertura/refcounts/fechamento usam
o lifecycle existente. Adaptadores distintos da mesma conexão agora compartilham o
mesmo `AsyncMutex`, preservando a proveniência individual e evitando transações paralelas
no mesmo SQLite. A conexão original não é fechada para abrir outro target.

Os repositórios de livros, anexos, posições, sessões e progresso continuam sendo os
mesmos. Cadastro, edição, posse, formato, status e empréstimo usam o catálogo ligado
ao processo. Capas novas usam `covers/library-<UUID>-...`; referências externas a esse
namespace só podem ser conservadas no livro que já as possuía. Nenhuma troca remove
capas. Enquanto restaurada, exclusão/troca de capa retém o arquivo anterior e a limpeza
de órfãos é desabilitada, preservando as provas e os arquivos dos demais catálogos.

O provider SAF existente é reutilizado para consultar/verificar anexos da biblioteca
selecionada. O wrapper restringe tokens aos anexos desse SQLite e não fornece o journal
global para recovery. **Adicionar, substituir, desvincular e recuperar imports de mídia
ficam indisponíveis no catálogo restaurado**, com mensagem explícita: o fluxo legado
não tem ownership de catálogo suficiente para habilitar essas ações com segurança.
Não foram inventados URIs nem copiados arquivos entre bibliotecas.

Os detalhes normais exibem as últimas posições, sessões deliberadas e progresso por
snapshot dos repositórios selecionados. A leitura desses dados, abrir a biblioteca ou
ativá-la não inicia sessão, não muda status e não altera progresso. Os serviços existentes
de escrita de posição/sessão/progresso recebem o banco selecionado. Não foi criada uma
interface nova de acompanhamento, leitor EPUB/PDF ou player; abertura/reprodução continua
limitada ao que já estava implementado no aplicativo.

## Backup do catálogo escolhido

A seção normal usa a composição original quando a original está ativa. Se restaurada,
a exportação digital usa `createSettingsRestore.exporter` / `SyntheticExportRuntime`
e o coordenador/pipeline 4.2B existentes, com origem nativa owned, journal e recibo
por target. `createBackupExporter` recusa o writer original se houver catálogo restaurado
ativo; uma falha de composição não causa fallback para a origem errada.

Nenhuma categoria selecionada usa o serializer/delivery v1 existente, com os repositórios
selecionados e suas capas. Alguma categoria selecionada continua sendo v2. O v1 não é
rotulado como backup de anexos/histórico digital.

**Limitação funcional:** a política nativa de exportação v2 ainda exige as identidades e
capas do restore. Alterações bibliográficas/status e histórico podem exportar quando
continuam atendendo ao contrato; novos UUIDs, capas trocadas ou exclusões com mídia podem
ser recusados. A UI explica esse limite e mostra a recusa; nunca exporta a original em
seu lugar. O v1 continua disponível para livros/capas do catálogo atual. Ampliar essa
política de proveniência não foi improvisado nesta fase.

## Arquivos desta implementação

Novos:

- `src/services/library/{activeCatalog,LibraryOperationFence,androidLibrary,coverOwnership,RestoredSafStorageProvider,messages}.ts`.
- `src/components/{LibraryActivationGate,LibraryActivationSection,LibraryReadingHistoryGate,LibraryReadingHistory,ActiveLibraryBackupSection}.tsx`.
- `android/app/src/debug/java/com/booknookapp/LibraryActivation{Plugin,Policy}.kt`.
- `src/__tests__/library_activation.test.ts` e `android/app/src/test/java/com/booknookapp/LibraryActivationPolicyTest.kt`.
- Este relatório.

Integrações pequenas sobre arquivos que já tinham alterações das fases anteriores:

- `databaseService.ts`, `bookRepository.ts`, `storage.ts`, `coverStorageService.ts`, `backupService.ts`.
- `digital/{platform,startup}.ts`, `backupV2/settings/android.ts`, `backupV2/export/runtime.ts`, `restore/execution/android/runtime.ts`.
- `SettingsBackupScreen.tsx`, `BookDetailScreen.tsx`, `BackupExportGate.tsx`, `BackupRestoreSection.tsx`, `DigitalAttachmentsSection.tsx`.
- `MainActivity.java`, `DigitalLibraryStoragePlugin.kt`, `BackupRestoreDatabase.kt`, `BackupExportOwnership.kt`, `BackupV2ExportPlugin.kt`, `SyntheticExportPolicy.kt`.
- Regressão de mutex em `backup_v2_android_connections.test.ts`; notas de continuidade nos dois documentos de contexto/arquitetura.

As demais alterações locais preexistentes foram preservadas. Não foram staged, commitadas
ou revertidas por esta implementação.

## Verificações automatizadas e compilação

- `npm test`: 53 arquivos / 1.139 testes aprovados. Cobrem bootstrap, seleção,
  reversão, rejeição pré-commit, erro de reload, isolamento de repositórios/capas/tokens,
  drenagem de edição com capa e mutex compartilhado. A bridge e o armazenamento dessas
  regressões são simulados; não são testes Android físicos.
- `npm run lint`: TypeScript sem erros. Após o ajuste final de aviso, o build repetiu
  `tsc --noEmit`; 93 testes de anexos/ativação passaram em dois arquivos.
- Builds Vite público/PWA e `vite.app-dev.config.ts`: aprovados, com saídas separadas
  em `/tmp`, sem usar o `cap sync` embutido no script `build`.
- `compileDebugKotlin`, `compileDebugJavaWithJavac`, `assembleDebug` e
  `testDebugUnitTest`: aprovados. Resultado JVM final: 133 casos, 130 aprovados,
  três condicionais ignorados, zero falhas/erros. Inclui regressão da versão legada
  da original; os testes JVM não são instrumentação Android.
- Auditoria dos bundles: nenhum marcador/import de ativação ou wrapper SAF restaurado
  no público; entradas DEV presentes no DEV. `git diff --check` aprovado.

## Retomada física — 09/11/2026

O usuário autorizou explicitamente gerar/instalar as atualizações DEV e executar os
ensaios sintéticos. Aparelho 22101316G / Android 14 (API 34); package
`com.booknookapp.dev`, versão 31/2.0-31, mesmo certificado SHA-256
`855a6a2bace93549c4d2436f61c1163c858200f00928da902d5b3c73c209135c`.
Package, versão, certificado, assets normais DEV, marker isolado e ausência de servidor
externo/arquivos privados foram conferidos antes das atualizações. Instalação somente
com `adb install --no-streaming -r`, preservando os dados. APK final SHA-256:
`8920b778d4d4dd3b390f0859accca8ea9539b3d697c7d882a4c3a0efb0e49491`.
Produção não foi atualizada nem manipulada.

O Android recusa injeção de toque ADB (`INJECT_EVENTS`). O usuário escolheu os dois ZIPs
e salvou os dois backups pelos seletores SAF nativos. As demais interações usaram os
botões, campos e confirmações normais da WebView no aparelho, acionados por CDP.
Não foi usada uma página de diagnóstico para substituir Home, Estante ou Configurações.
Carregamentos suspensos enquanto o app estava em segundo plano foram conferidos de
novo em primeiro plano, sem alterar gates ou dados.

### Correções demonstradas no aparelho

- A original tem migrações 1/2 e esquema compatível, mas `PRAGMA user_version=0`.
  Exigir user_version=2 impedia sua prévia/retorno. A validação agora admite esse
  legado somente na original, conservando esquema completo, FKs, índices, integridade
  e histórico. Colunas acrescentadas por migrações podem ter ordem física diferente
  do DDL novo. Não altera user_version, tabelas nem dados da original. Prévia e retorno
  passaram com os 231 livros existentes.
- `JSONObject.optString` Android transformava capa SQL NULL em string "null" e a
  prévia falhava com `MEDIA_UNAVAILABLE`. O helper nativo agora trata `isNull`.
  A mesma B, restaurada uma única vez, passou após a correção; capa decodificada,
  ativação, reabertura e exportação confirmadas.
- Consulta assíncrona de destinos podia retirar o UUID recém-criado da lista antes
  de o owner aparecer. Respostas antigas agora são descartadas e o destino corrente
  permanece na lista. A preparação/restauração de C confirmou o UUID correto no
  seletor, sem outro target ou reimportação de B.
- O painel de anexos ainda exibia um aviso legado de que arquivos digitais não
  entram no backup. Para bibliotecas restauradas, agora reutiliza as mensagens
  traduzidas sobre consulta de mídia e limites do backup v2. A atualização final
  foi conferida fisicamente em B: aviso antigo ausente, limite correto presente,
  capa/anexos/histórico/edição preservados; novo retorno normal a A aprovado.

Alterações desta retomada: `LibraryActivationPolicy.kt`, `LibraryActivationPlugin.kt`,
`BackupRestoreDatabase.kt`, `LibraryActivationPolicyTest.kt`, `BackupRestoreSection.tsx`
e `DigitalAttachmentsSection.tsx`, além deste relatório e das notas de continuidade. Foram preservadas as demais mudanças
locais; nada foi staged, commitado, revertido ou enviado.

### Catálogos e sequência normal

A original A contém dados reais e nunca foi fixture. B e C foram criadas pelos serviços
existentes de restauração isolada, cada uma com duas obras identificáveis e UUIDs
próprios, capa sintética distinta, EPUB/PDF/MP3, uma posição, uma sessão deliberada e
um progresso. Nenhum catálogo anterior foi apagado/substituído.

| Catálogo | Identidade nativa | Estado final |
| --- | --- | --- |
| A | `original` | 231 livros; ativa ao terminar |
| B | `3f517639-0b5d-45b1-9c7c-febe5973e0b1` | 3 livros; título editado e cadastro adicional preservados |
| C | `e147a52f-4082-4101-882e-ee032c19de99` | 2 livros; conteúdo original da fixture preservado |

1. Nas Configurações, A foi identificada como ativa. B e C foram restauradas uma
   única vez e receberam conferência nativa de integridade.
2. Prévia de B → Ativar biblioteca → Confirmar troca. Home apresentou os títulos B;
   Estante, no filtro Quero Ler, apresentou os dois registros. A busca local por
   Aurora reduziu a listagem a um registro. Meus Livros permaneceu vazio porque as
   fixtures não declaravam posse; anexos não foram convertidos em modalidades/posse.
3. Detalhes de B mostraram a capa, EPUB/MP3 disponíveis, posição `epubcfi(/6/2)`,
   sessão em andamento e progresso 3/20. O outro livro mostrou seu PDF disponível.
   Nenhuma consulta iniciou sessão ou mudou o status de leitura.
4. O formulário normal salvou `Fase 4.8 B — Aurora editada`. Após `am force-stop` e
   abertura da Activity, B continuou ativa e a Home mostrou o título editado. Capa,
   anexos e histórico continuaram disponíveis. Não houve limpeza de dados.
5. O cadastro manual normal acrescentou `Fase 4.8 B — Cadastro adicional`, com novo
   UUID. A contagem de B passou a três. Sua ausência de posse/status foi conservada.
6. B → C pela prévia/confirmação. Home e detalhes mostraram somente C, sua capa,
   EPUB/MP3 e progresso 7/20. A busca local por `Fase 4.8 B` em C retornou zero livros.
7. C → B pela prévia/confirmação. O título editado, o cadastro adicional, os três
   anexos e o histórico de B estavam preservados. C continuava com dois livros.
8. Após o ensaio adicional de falha de recarga descrito abaixo, o retorno a B e
   depois a A foi feito pelas confirmações normais. A seleção final foi
   `active=original`, `previous=B`, `generation=8` (incluindo o ciclo B → A
   repetido para conferir o aviso na atualização final); uma nova reabertura também
   conservou a original ativa.

A conferência final revalidou B e C nativamente: integridade verificada, três anexos
por catálogo, uma posição, uma sessão e um progresso em cada. Os sete catálogos do
inventário continuaram existentes. Não foi copiado conteúdo entre bibliotecas.

### Backups com B ativa

As duas exportações bem-sucedidas ocorreram depois da edição do título e antes do
cadastro do terceiro livro, pelo primeiro painel normal de backup das Configurações.
Não foram confundidas com o painel de inspeção/exportação de um destino isolado.

- **V1:** checkboxes digitais desmarcados; ZIP de 1.200 bytes, dois livros B, título
  editado, UUIDs B e uma capa. Foi salvo em Download com o nome sugerido
  `MinhaEstante_Backup_2026-11-09.zip`. Uma cópia exclusivamente sintética em `/tmp`
  foi aberta independentemente: versão 1 e CRC confirmados. Nenhum livro de A/C.
- **V2:** ambos os checkboxes marcados; dois livros B, uma capa, dois e-books e um
  MP3. Escrita SAF, fechamento e readback nativo concluídos com integridade verificada.
  ZIP de 4.526 bytes; SHA-256
  `9b15d5f2c15702775d19a4d610f8a5b09cf173b3039cd633e354655c720d308b`.
  A cópia sintética foi inspecionada independentemente: CRC, seis entradas de payload,
  manifesto e três mídias verificados. Nenhum livro de A/C.
- **Após o cadastro adicional:** uma nova preparação v2 foi recusada, sem produzir
  destino. A causa nativa conferida foi `OWNERSHIP_MISMATCH`: o UUID novo não pertence
  ao mapa de identidades do restore em `SyntheticExportCatalog`. A UI mostra a recusa
  de origem alterada e o aviso de limite de proveniência. Não houve remoção de gate
  nem fallback para A. V1 continua sendo o caminho de livros/capas atuais; não foi
  solicitado um terceiro salvamento só para repetir esse fluxo.

### Falhas dirigidas

| Cenário | Resultado observado |
| --- | --- |
| Target inexistente / referência inválida | Bridge física retornou `ISOLATION_REQUIRED` / `INVALID_REFERENCE`; não criou catálogo nem alterou seleção. Não foi corrompido um catálogo existente para induzir o erro. |
| Operação ativa | Com a prévia v2 de B preparada, tentar visualizar C pela interface mostrou que é preciso concluir/cancelar a operação. B continuou ativa; o backup preparado pôde ser salvo normalmente. |
| Rejeição antes de persistir | Chamada dirigida com geração -1 retornou `STALE_SELECTION`; seleção antes/depois idêntica (B, geração 1). É rejeição pré-commit real, não simulação de falha física de disco. |
| Falha de recarga da interface | O callback de reload já injetável em `activateLibrary` lançou erro após commit nativo B → C. O modal permaneceu bloqueando o processo. Ao fechar/reabrir, C foi lida do arquivo durável e as telas normais mostraram C. |
| Reabertura selecionada | B conservou seleção/edição no reinício normal; C conservou seleção no reinício após falha dirigida; A conservou o retorno final. |

A falha de callback foi uma chamada dirigida do serviço existente na WebView física;
as trocas bem-sucedidas da sequência principal usaram as confirmações normais.
Uma tentativa anterior de falhar o Document via CDP Fetch não interceptou a navegação
local Capacitor: a troca terminou normalmente. Essa tentativa não é contada como
prova de falha. Não foram adicionados modos de falha, botões ou bypasses ao aplicativo.

### Preservação e limites da aceitação

Hashes foram obtidos no aparelho sem copiar conteúdo pessoal. Comparação antes/depois:

- Banco original byte a byte idêntico; os 231 livros não foram editados/importados.
- Nenhum dos 272 arquivos preexistentes inventariados em `files`/`databases`
  desapareceu. Todos os arquivos inventariados
  de dados/capas/catálogos permaneceram idênticos. A única mudança foi
  `files/profileInstalled`, marcador técnico regravado pelo Android na atualização.
- Os 35 valores SAF preexistentes permaneceram idênticos; oito vínculos novos são
  aditivos dos ensaios. Arquivos externos pessoais não foram usados nem copiados.
- Metadados de versão/atualização de produção permaneceram idênticos. Zero `pm clear`,
  uninstall, reset, exclusão de catálogo, merge, replace da original, commit, push ou release.

Evidências locais exclusivamente sintéticas/metadados: `/tmp/minhaestante-48-physical/`,
incluindo `restored-B.json`, `restored-C.json`, `B-edited-details.json`,
`B-reopened-pdf.json`, `B-return-preserved.json`, `C-isolation-details.json`,
`C-reopened-and-negative-search.json`, `precommit-stale.json`, `operation-conflict.json`,
`reload-callback-failure.json`, `final-synthetic-integrity.json`,
`final-notice-and-B.json`, `final-original-reopened.json`, os ZIPs verificados e
`preservation-final.json`. Nenhum backup pessoal virou fixture ou artefato do repositório.

Permanecem os limites funcionais já definidos: mutações/recovery global de anexos em
restauradas indisponíveis; proveniência v2 restrita às identidades/capas do restore;
nenhum leitor/player novo ou interface nova de escrita de acompanhamento. Capas
existentes e sua conservação na edição/exportação foram comprovadas; não foi ensaiada
nesta retomada uma troca de capa. Histórico foi consultado, sem criar outra sessão.
A aceitação comprova o fluxo normal reversível neste Android DEV, não uma campanha
instrumentada em múltiplos aparelhos nem falhas reais de disco/permissão revogada.
