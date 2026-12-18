# Fase 5.0B — backup e restauração na homologação Android

> Continuidade em 01/12/2026: a [Fase 5.0C](MINHAESTANTE_5_0C_LEGACY_RESTORE_LIFECYCLE.md)
> implementa o ciclo de vida v1 no executor compartilhado. O bloqueio v1 descrito
> neste relatório é histórico; a validação física v1 permanece pendente.

Estado em 29/11/2026: **ciclo físico v2 concluído na homologação: inspeção, restauração
em C, integridade, ativação, fechamento/reabertura e retorno à biblioteca anterior.**
O cache `OWNER_MISSING` recebeu aposentadoria lógica auditável, sem refazer ownership
ou excluir evidências. O fluxo v2 usa os leases/journals existentes para impedir
outra restauração pendente e confirmar cancelamentos seguros. A restauração isolada
v1 ficou indisponível na homologação: o importador legado não oferece o mesmo início
durável; sua validação física de datas continua pendente. Não há autorização de publicação.
A–F e as verificações de 28/11 registram a implementação inicial; H–I são o histórico
das recusas. A seção J registra o resultado e os limites desta continuação.

## A. Funcionalidade disponível

Novo build type `homologation`, pacote `com.booknookapp.homolog`, derivado do namespace
existente `com.booknookapp` e separado de produção, DEV e restoretest. Usa a entrada
normal do aplicativo, sem console, seed ou página diagnóstica. O sandbox Android
separa SQLite, preferências, arquivos privados e concessões SAF. Não lê dados internos
dos outros aplicativos. A pasta externa continua sendo escolhida expressamente pelo
usuário; cada restauração cria sua própria subpasta gerenciada.

Os serviços necessários foram movidos de `src/debug/java` para `src/backup/java`,
compartilhado somente por debug, restoreDebug e homologation. São os mesmos plugins,
coordenador, planner, executor, codec, repositórios, recovery e ativação anteriores.
`BackupZipProofActivity` e seu manifesto permanecem exclusivos de debug.
Os nomes históricos internos `Synthetic*` foram mantidos para preservar contratos.

Homologation tem depuração nativa/WebView desativada. Herda a configuração de
assinatura debug existente, sem alterar assinatura de produção, versionCode ou
versionName. O registro dos serviços exige capability de build e identidade exata;
cada operação valida marker empacotado, applicationId compilado, pacote em execução
e diretório privado. Ownership, seleção de catálogo, selo de origem, SAF, journals,
recibos, hashes e leases continuam obrigatórios. Caminhos/SQL/URIs arbitrários do
JavaScript não se tornam autoridade. Os métodos diagnósticos continuam bloqueados
na homologação. O gate de interface consulta uma capability funcional própria.

## B. Interface

Preservada a Fase 5.0A: **Configurações → Backup e restauração**, com Fazer backup,
Restaurar backup e Minhas bibliotecas. Categorias digitais começam desmarcadas;
sem seleção usa v1, com alguma seleção usa v2. Prévia, destino SAF, progresso,
confirmação de integridade, restauração independente, visualização, ativação e retorno
usam os serviços existentes. Não houve redesenho.

Os limites apresentados vêm da capacidade conectada, nos seis idiomas. Espaço externo
desconhecido conserva consentimento explícito, sem prometer capacidade. Detalhes
técnicos continuam recolhidos. O fluxo normal não apresenta plugins, UUIDs ou journals.

## C. Uso fora do diagnóstico

A composição normal da homologação resolve exportação original/restaurada, inspeção,
restauração v1/v2, recuperação, seleção de biblioteca e provider SAF por catálogo.
O bootstrap reconhece o pacote de homologação e reutiliza o registro SDK SQLite,
sem criar outra arquitetura de conexões. A variante pública permanece sem os módulos
experimentais de restauração/ativação no bundle e sem seus serviços nativos.

A pendência 5.0A.1 ainda existia: `bulkInsert` renovava `dataAtualizacao`. A importação
em lote agora conserva ambas as datas fornecidas; a migração legada aceita também
zero como data válida. Cadastro e edição mantêm a atualização normal. Uma regressão
faz duas idas e voltas ZIP v1 em SQLite desktop, preservando integralmente os livros.
Não houve mudança de esquema, DDL, migração ou assinatura de transações.

Compilação e testes locais não comprovam SAF/SQLite no aparelho com esta variante.

## D. Limites efetivos

| Recurso Android funcional | Teto de política |
| --- | --- |
| Conteúdo agregado v2, incluindo manifesto | 101 MiB (105.906.176 bytes) |
| ZIP de entrada/readback | 104 MiB (109.051.904 bytes) |
| Arquivo digital individual | 104.858.276 bytes, também sujeito ao total |
| Entradas v2 na execução/exportação | 1.024 arquivos, incluindo manifesto e dois JSONs |
| Manifesto, books.json, reading.json | 1 MiB cada |
| Capa | 2 MiB; ativação/exportação também verificam decodificação e até 4 milhões de pixels |
| Registro técnico de restore/export/ativação | 4 MiB por arquivo; demais journals digitais conservam seu limite anterior |
| Snapshot nativo de metadados SQLite | 8 MiB |
| Cache acumulado de inspeções retidas | 256 MiB; sem limpeza automática |

Os tetos se aplicam conjuntamente; tamanho dos metadados e espaço disponível podem
limitar a operação antes de 1.024 entradas. Não são prova de funcionamento no teto.
101 MiB reaproveita a capacidade do streaming/inspector existente, evitando promover
suporte não comprovado a ZIPs de vários GiB ou audiolivros arbitrariamente grandes.
A inspeção preliminar continua tendo teto próprio de 4.096 entradas; isso não
autoriza executar acima de 1.024. O diagnóstico restoretest conserva seu seletor de
8 MiB e não define a capacidade da homologação.

ZIPs e mídias são processados em buffers de 64 KiB. A análise integral permanece na
autorização/revalidação; staging verifica somente a entrada correspondente antes de
copiar, durante a cópia e no readback, sem revarrer todas as mídias para cada arquivo.
CRC/SHA-256, validação estrutural, nomes seguros, duplicatas, limites de expansão
(razão máxima 1.000), tamanho observado/declarado e recibos permanecem ativos.

Preflight e cópia conferem espaço privado com reserva de 16 MiB. A estimativa do
planner continua conservadora e separa cache privado de destino externo. O espaço
SAF só é conhecido quando o provedor informa quota de uma raiz cuja relação com o
documento selecionado foi comprovada; caso contrário permanece desconhecido. Quando
conhecido, é reconsultado antes e durante a transferência. Falta de espaço/ENOSPC
interrompe o fluxo; parciais e journals ficam retidos e não há conclusão antecipada.
Permissões, tempo de processamento e leases continuam impondo limites adicionais.
V1 mantém JSZip/delivery legado em memória, sem promessa de arquivos grandes nem
readback externo equivalente ao v2.

## E. Demonstração de restauração e ativação

O teste integrado existente foi ampliado para uma única fixture representativa:
**25.269.646 bytes (~24,1 MiB), 20 entradas, 9 livros, 7 capas, 10 mídias, uma sessão
e um progresso**. Exercita restauração em SQLite desktop, edição/novo UUID, anexos,
rollback de substituição, desvinculação com decisão de posição, novo backup pelo
coordenador/codec reais e restauração isolada em outro SQLite. A política Android
aceita o plano com mais de 8 MiB/16 entradas. Não é SQLite/SAF Android.

Python independente confirmou CRC de todas as entradas e tamanho/SHA-256 de todos
os payloads do manifesto. ZIP sintético:
`/tmp/minhaestante50b-automated/B-current-v2.zip`, SHA-256
`db5f98ebe74d1e6606b492e4f663c47e1b22995c8643d6a28a040093b686bcdf`.
Evidências exclusivamente sintéticas: `evidence.json` e `independent-verification.json`
no mesmo diretório. Nenhum binário foi adicionado ao repositório.

A ativação reversível conserva a implementação e regressões anteriores. A nova
variante ainda precisa do único ciclo físico solicitado: SAF, restauração em C,
ativação, fechamento/reabertura e retorno à biblioteca sintética anterior.
Os relatos históricos de DEV não comprovam este ciclo na homologação.

O mesmo ZIP passou pelo codec Kotlin real (nova exportação de 25.187.435 bytes),
inspector, cache e staging de todas as mídias/capas, com readback SHA-256. Os testes
JVM observaram buffers de até 64 KiB; Python confirmou equivalência dos 20 payloads
e CRC do ZIP Kotlin. O backend de destino nesse teste é filesystem simulado, não SAF;
não há transação SQLite Android nesse ensaio. Evidência: `native-verification.json`.

## F. Preservação

No ciclo automatizado, A sintética permaneceu idêntica e B permaneceu igual ao
snapshot após suas edições deliberadas durante a exportação/restauração em C.
As regressões existentes de leases, seleção, recuperação após interrupção e proteção
de bibliotecas anteriores também foram mantidas. Não houve acesso a biblioteca
pessoal, migração de produção, instalação, limpeza de journals/staging, exclusão
de anexos/catálogos existentes, commit ou push.

## Verificações locais de 28/11/2026

- TypeScript sem emissão aprovado.
- Regressão Vitest: 54 arquivos, 1.156 testes aprovados; o ciclo ampliado foi executado
  separadamente e aprovado (um teste, 122,19 s), totalizando 1.157 testes distintos.
- Builds Vite/PWA público e homologação aprovados, com avisos de bundle grande já
  existentes. Auditoria pública sem LibraryActivation, SyntheticBackupExport,
  BackupRestoreExecution, NativeRestoreInspector ou RestoredSafStorageProvider.
- Compilação Kotlin/Java release e homologation aprovada, sem assemble/bundle APK.
- Manifesto mesclado: pacote de homologação, Activity normal, sem Activity diagnóstica,
  sem depuração nem permissão ampla de armazenamento; Capacitor sem servidor externo.
- JVM da homologação: 142 casos, 139 aprovados, três ignorados por exigirem outras
  fixtures históricas explícitas, zero falhas/erros. A fixture representativa desta
  fase foi efetivamente executada. Não são testes instrumentados Android.
- Kotlin/Java DEV aprovado com `-Pkotlin.incremental=false`: a primeira compilação
  incremental após mover os arquivos não resolveu CurrentLibraryCatalog; a
  recompilação integral do Kotlin resolveu, sem apagar dados ou executar clean.
- `git diff --check` e sintaxe dos scripts de build aprovados.

Logs desta execução estão em `/tmp/minhaestante50b-*.log`. O script novo
`scripts/build_android_homologation.sh` compila por padrão, sem `cap sync` nem instalação.
`--apk` só deve ser usado após autorização específica. Não foi usado nesta entrega.
O script DEV também empacota o marker de identidade nas composições diagnósticas
anteriores, para que o gate compartilhado não dependa exclusivamente do bundle normal.

Arquivos principais: source set `android/app/src/backup`, `BackupAppEnvironment`,
`BackupCapacity`, `SafAvailableSpace`, build.gradle/MainActivity, script/config Vite
de homologação, capacidade/composição Android TypeScript, gate funcional e textos de
limites. A correção de datas toca BookRepository/storage; testes existentes foram
adaptados e a fixture representativa é gerada pelo helper de teste.

## G. Impedimentos de publicação

O bloqueio do cache foi tratado sem limpeza, e o ciclo físico v2 foi concluído
conforme J. Permanecem a indisponibilidade da restauração isolada v1 na homologação,
a validação física de suas datas e os limites de capacidade/recovery descritos neste
relatório. Não há declaração de suporte geral a cancelamento em qualquer etapa ou
a replay pré-commit. Produção continua sem esses serviços; habilitar/publicar permanece
fora do escopo autorizado.

Web/PWA conserva exportação e restauração legadas e suas limitações atuais; não
oferece ativação/restauração isolada Android. O teto de 101 MiB e o delivery v1 são
limitações concretas para eventual evolução; esta entrega não promete bibliotecas
digitais sem limite, confirmação externa v1 ou restauração isolada Web completa.

## H. Tentativa física autorizada — 29/11/2026

O usuário respondeu **“autorizo”** à geração/instalação somente de
`com.booknookapp.homolog` e ao ciclo físico sintético. Essa autorização permanece
válida para a continuação desse escopo. O aparelho foi conectado e o usuário confirmou
que estava livre para o ensaio. A homologação já estava instalada; a atualização usou
`adb install -r`, com resultado `Success`, preservando o sandbox existente.

O script com `--apk` preparou os assets normais. O wrapper encontrou o cache Gradle
somente leitura no sandbox; a montagem foi concluída com o mesmo cache fora dele,
via `:app:assembleHomologation --offline --no-daemon`, assets isolados e
`-Pkotlin.incremental=false`, sem `clean` ou `cap sync`. O Gradle considerou o
empacotamento existente atualizado (`UP-TO-DATE`): não se afirma uma recompilação
integral. APK auditado: **13.839.899 bytes**, SHA-256
`87cfa94a10a077d289c8960aba77dd66f63861960deaf4a6e53047edbe076481`.
Pacote `com.booknookapp.homolog`, versão `31 / 2.0-31`, assinatura verificada,
Activity normal, sem Activity diagnóstica, flag de depuração ou permissão ampla de
armazenamento. Configuração empacotada sem servidor externo, com depuração WebView
desativada e marker de identidade esperado. A instalação aceitou a assinatura sem
desinstalação.

Após abrir, a seleção existente continuava **Biblioteca restaurada 3**, com nove
livros; os títulos visíveis eram sintéticos. Pela interface normal, os dois
checkboxes digitais começaram desmarcados. Marcados ambos, a prévia mostrou nove
livros, sete capas, oito e-books e dois audiolivros. O usuário escolheu o destino
no SAF. O aplicativo confirmou **Backup concluído. Integridade verificada**.
O ZIP físico foi copiado para verificação independente:

| Checkpoint sintético | Bytes ZIP | SHA-256 |
| --- | --- | --- |
| Antes da inspeção recusada | 25.187.511 | `6eabda609639c578c39d236d26414a57cab3181090f0dd0c00346a8774261b4e` |
| Depois da inspeção recusada | 25.187.514 | `44ca6ee222f999e647ccba4033952fcba843f098f701fa9f480511a147ee8cf7` |

Ambos contêm 20 entradas, nove livros, sete capas, dez mídias, uma sessão, um
progresso e nenhuma posição. Python confirmou CRC e tamanho/SHA-256 de todos os
payloads. **Os 19 payloads, exceto o manifesto de cada nova operação, são idênticos
byte a byte entre os checkpoints.** Isso comprova preservação do conteúdo portátil
da biblioteca ativa neste intervalo; não é hash do SQLite privado nem auditoria
das bibliotecas inativas.

Na retomada local anterior à autorização, `npm run lint`, o build Vite/PWA da
homologação e o teste integrado `mutable_library_backup.test.ts` passaram
(um teste, 116,93 s). O ZIP foi regenerado em
`/tmp/minhaestante50b-automated/B-current-v2.zip`: **25.269.666 bytes**, SHA-256
`691d5f88cbfbd846258556ee01258f2aad9cc4e133f6ad27520f407cf753ff3b`.
O hash difere da execução histórica, pois a fixture contém identidades/datas geradas.
CRC e hashes dos payloads foram novamente verificados por Python. A cópia enviada
para Downloads foi conferida por SHA-256 no aparelho; o usuário confirmou sua
seleção manual no SAF. O teste integrado continua sendo SQLite desktop e arquivos
simulados, não restauração Android.

A inspeção no aplicativo exibiu **Backup —**, zero livros e a mensagem
**“Existe um backup ou uma restauração anterior que precisa ser revisado antes de
continuar.”** Não ofereceu verificação completa/execução nessa prévia. Nenhuma nova
biblioteca foi ativada; a seleção continuou Biblioteca restaurada 3. A segunda
exportação acima foi realizada depois dessa recusa, com novo destino escolhido no
SAF, e também terminou com integridade verificada.

O código do inspetor contém recusas conservadoras de ownership/inventário do cache
que podem produzir a categoria de recuperação apresentada. **A causa específica
no aparelho não foi comprovada**: a tela não expõe o motivo interno nem os arquivos
privados, e a homologação mantém diagnósticos/depuração desativados. Não se presume
cache corrompido, falta de espaço ou ZIP inválido a partir dessa mensagem. Não houve
limpeza de cache/journals/staging, alteração de gates, reinstalação destrutiva ou
tentativa de contornar o sandbox. A investigação dessa recusa é a próxima pendência;
restauração em C, ativação, fechamento/reabertura e retorno ainda não foram executados
neste ensaio.

Evidências sintéticas em `/tmp/minhaestante50b-physical-20261129/`:
`apk-audit.json`, `before-active-v2.zip`, `after-active-v2.zip`, seus relatórios
`*-verified.json`, `source-verified.json`, `preservation.json` e capturas da
homologação. Logs de montagem em `/tmp/minhaestante50b-authorized-apk.log` e
`/tmp/minhaestante50b-authorized-native.log`. Arquivos temporários podem não
persistir em outra sessão; os resultados resumidos acima não dependem de sua
disponibilidade futura. Nenhuma evidência binária foi adicionada ao repositório.
Somente este relatório e os apontamentos de contexto/arquitetura foram alterados
nesta continuação; código, esquema, versões e assinatura permaneceram como estavam.

## I. Diagnóstico comprovado e correção de classificação — 29/11/2026

Esta continuação atendeu ao pedido de investigar a recusa, reutilizando o ZIP já
disponível e os testes existentes. Não repetiu as exportações aprovadas, a suíte
completa ou a campanha de ZIPs grandes. **A fase permanece funcionalmente incompleta:
a causa foi diagnosticada e a mensagem corrigida, mas a inconsistência de ownership
continua impedindo a restauração.**

**A. Causa real.** A cadeia observada foi seleção SAF →
`createSettingsRestore.adapter.inspect` → `inspectNativeRestoreZip` →
`BackupV2RestoreInspection.prepare` → `BackupRestoreInspection.findCached` →
`cacheFiles`. A primeira atualização registrou a falha em `CACHE_LOOKUP`, com código
`RECOVERY_REQUIRED` e condição `OWNER_IDENTITY`. O diagnóstico foi então refinado,
sem alterar o conjunto de estados aceitos. A leitura seguinte comprovou:

```json
{"operation":"prepare","stage":"CACHE_LOOKUP","code":"INSPECTION_CACHE_UNTRUSTED","cacheCondition":"OWNER_MISSING","catalogJournalOrLeaseConsulted":false}
```

Dentro de um diretório de inspeção preexistente, a comparação canônica do caminho
do marcador passou e `marker.exists()` retornou **false**. O inventário global do
cache abortou antes de procurar um snapshot equivalente e antes de analisar os
JSONs do ZIP. O desaparecimento do marcador **não tem causa comprovada**; não se
atribui esse estado a limpeza Android, corrupção, interrupção ou ação do usuário.
Não há evidência de incompatibilidade com a identidade do pacote: o gate da
homologação passou e a recusa ocorreu depois do fingerprint da fonte externa.
Catálogo ativo, journal de restauração e lease não são consultados nessa etapa.
Portanto, esse erro não identificou uma operação de restauração pendente; não é
uma afirmação sobre a inexistência global de pendências em outros catálogos.

A frase enganosa era produzida por `BackupRestoreFlow.errorText`:
`RECOVERY_REQUIRED` → `safeRestoreError(...)=recovery` → `pendingHint`. A coleção
vazia de um resultado de inspeção falho também era exibida como conteúdo encontrado,
criando o falso resumo **Backup — / 0 livros**.

**B. Correção.** `BackupRestoreInspection.kt` distingue as condições fixas de recusa
do cache e projeta essas falhas como `INSPECTION_CACHE_UNTRUSTED` na bridge. A condição
continua bloqueante; nenhum marcador é refeito, arquivo ignorado ou verificação
suprimida. `BackupV2RestorePlugin.kt` registra apenas operação/etapa/código/condição
predefinidos, sem caminhos, URIs, hashes ou dados bibliográficos. A leitura dos logs
foi restrita ao PID da homologação e à tag `BackupInspection`. Não foi adicionado
endpoint de diagnóstico, console ou depuração WebView.

O código dedicado foi incluído nos contratos TypeScript e na allowlist de
`NativeRestoreInspector`. `RestoreFlowController` distingue essa categoria de uma
recuperação real, e `BackupRestoreFlow` não apresenta uma inspeção desconhecida como
prévia válida. `presentationMessages` contém a nova mensagem nos seis idiomas:
**“Não foi possível verificar o backup com segurança. Os dados existentes foram
preservados. É necessária uma revisão antes de tentar novamente.”** A apresentação
foi confirmada no aparelho; a mensagem anterior e o resumo com zero livros deixaram
de aparecer nessa falha. Um `RECOVERY_REQUIRED` sem a condição de cache mantém o
tratamento de recuperação existente.

**C–E. Inspeção e ciclo físico.** O usuário selecionou manualmente o ZIP já
verificado em sessões novas do SAF após cada atualização. A inspeção permanece
recusada por `OWNER_MISSING`, antes da prévia dos nove livros e da verificação
integral. Nenhum novo destino C foi criado ou reutilizado nesta continuação.
Executor/`RECONCILED`, recibo de commit em C, integridade de C, ativação de C,
reabertura em C e retorno não foram executados. Os reparos/reviews existentes de
exportação, anexos e executor não reconstroem esse marcador do cache de inspeção.
Criar outro cache para desviar da recusa, fabricar propriedade, limpar arquivos ou
relaxar os gates contrariaria as restrições desta tarefa; nenhum desses caminhos
foi usado.

**F. Preservação.** Após a atualização final e a recusa, a interface confirmou
**Biblioteca restaurada 3 · Ativa · 9 livros**. Sua ação **Visualizar** concluiu com
**Integridade verificada**, zero posições, uma sessão deliberada e um progresso.
Esse fluxo normal confere ownership, schema, journals/recibos, capas e os hashes dos
anexos vinculados e lê o catálogo atual. É evidência de acessibilidade/integridade
do estado existente; não compara todos os campos bibliográficos com o ZIP anterior
nem calcula hash do SQLite. A igualdade dos 19 payloads relatada em H permanece
evidência daquela execução anterior, sem nova exportação nesta tarefa. Nenhum
catálogo existente foi usado como destino ou alterado deliberadamente; caches,
journals, staging e documentos SAF foram preservados.

**G. Datas v1.** A validação física curta de v1 não foi iniciada: o ciclo v2 não
terminou e o mesmo inspetor continua bloqueado no inventário do cache, antes de
identificar v1/v2. A aprovação automatizada anterior da correção de datas permanece
válida, sem ser apresentada como validação Android nova.

**H. Impedimento concreto.** O marcador ausente impede comprovar ownership de um
registro retido, e não há procedimento existente de reparo seguro/auditável para
ele. A correção de classificação não resolve essa inconsistência nem autoriza
ignorá-la. Enquanto ela permanecer, restauração física e conclusão funcional da
Fase 5.0B continuam bloqueadas. Produção/publicação continuam fora do escopo.

Verificações desta correção:

- Um teste Vitest dirigido em `backup_settings_presentation.test.tsx` aprovado:
  categoria dedicada, resultado falho sem vazamento de detalhes e distinção de uma
  recuperação real. Os demais testes do arquivo foram filtrados, sem executar a suíte.
- Três testes JVM dirigidos aprovados: marcador ausente com ZIP retido e código
  dedicado; cache válido reutilizável sem alteração dos arquivos; rejeição de link
  no marcador. São JVM/filesystem, não SAF/SQLite Android. Na primeira versão apenas
  diagnóstica, a classe relacionada também passou (28 aprovados e um ignorado por
  depender de fixture histórica explícita); a validação final foi limitada aos três.
- `npm run lint`, Vite/PWA da homologação e compilação Kotlin/Java aprovados.
  `:app:assembleHomologation` final aprovado. Avisos existentes de bundle grande e
  depreciações Gradle permanecem. O gate de assets rejeitou a opção local `--tests`;
  os filtros foram aplicados por configuração temporária Gradle, sem mudar o gate.
- APK final: **13.840.279 bytes**, SHA-256
  `995ca9385162ab4a860cb132a348b19648cc09d9ddbf50fd2b13dfc91fc4e19e`.
  Pacote `com.booknookapp.homolog`, versão `31 / 2.0-31`, assinatura verificada e
  aceita por `adb install -r` (`Success`), sem depuração nativa/WebView, servidor
  externo ou permissão ampla de armazenamento. Não houve `cap sync` ou `clean`.
- `git diff --check` aprovado. Nenhum SQL, DDL, migração, versão ou assinatura foi
  alterado; não houve commit, push, novo export ou acesso a produção/DEV.

Evidências sintéticas adicionais em `/tmp/minhaestante50b-physical-20261129/`:
`inspection-first-diagnosis.json`, `inspection-final-diagnosis.json`,
`inspection-correction-build.json`, `inspection-correction-outcome.json` e capturas
`corrected-inspection-result.png`/`corrected-active-preview-ready.png`. Logs
estruturados em `/tmp/minhaestante50b-inspection-*-safe.log`; logs de compilação e
teste usam o prefixo `/tmp/minhaestante50b-inspection-`. Nenhum binário ou evidência
de aparelho foi adicionado ao repositório.

## J. Ciclo de vida e conclusão física v2 — 29/11/2026

O complemento autorizou implementar encerramento seguro e aposentadoria lógica do
cache. A restrição histórica de I (ausência de procedimento existente) foi superada
pela implementação abaixo; a origem do desaparecimento do marcador continua desconhecida.

**A. Uma execução pendente.** `BackupRestoreExecutionPlugin` descobre journals em
todos os destinos privados reconhecidos, sob `LibraryActivationPolicy.monitor`, e
reutiliza `SyntheticTargetLeases.holders`. Uma aquisição ativa impede outra; uma
operação durável não resolvida impede criar/autorizar/iniciar outro destino. A única
exceção é adquirir o próprio registro pendente para revisão/cancelamento, com posse
exclusiva do mesmo lease. O início também é conferido no `RestoreJournal`/executor.
Não foi criado outro gerenciador de concorrência. Destino vazio apenas preparado,
seleção SAF e prévia não são classificados como execução iniciada. A descoberta
independe do último target em localStorage. Registros `RECONCILED` são resolvidos
somente após conferência nativa do recibo SQL; `CANCELLED` exige confirmação de
cancelamento e ausência nativa de commit/conteúdo no destino. Registros históricos
sem essa confirmação continuam exigindo revisão. Arquivos e journals permanecem.

**B. Cancelamento real.** Seleção/verificação podem terminar sem executar. No v2,
o cancelamento é cooperativo até a preparação do commit: impede novas etapas,
sinaliza a cópia/verificação, aguarda o retorno das chamadas nativas e do pedido de
interrupção e só então grava o resultado. A bridge conta I/O sob o lease existente
e recusa liberação/confirmação com escritor pendente. O encerramento durável exige
recibo SQL ausente e todas as tabelas de destino vazias; grava `CANCELLED` com prova
versionada no mesmo journal. Não remove arquivos, recibos de cópia ou staging.
`Cancelar restauração` em operação interrompida aplica essas mesmas verificações.
Um commit encontrado segue reconciliação; não se apresenta como desfeito. Durante
commit/reconciliação o botão de cancelamento fica indisponível. Falta de prova resulta
em `NEEDS_REVIEW`, nunca em cancelamento confirmado.

**C. Morte do processo e interface.** A próxima abertura descobre o início durável,
sem depender de callback de fechamento. A tela apresenta “Restauração interrompida”
e preservação da biblioteca atual. Antes do commit não há replay nem botão fictício
de continuação: oferece cancelamento comprovado. Na fronteira de commit, a revisão
consulta o recibo; com commit, o executor existente pode concluir a reconciliação.
Sem prova suficiente, mantém revisão. Não há reinício automático. Um cancelamento
terminal permite outra tentativa em novo UUID/diretório; os registros antigos não
são apagados. As mensagens funcionais foram traduzidas nos seis idiomas.

**D. Cache preservado.** A ação funcional `Revisar inspeção preservando os arquivos`
exige ausência de leases, troca de seleção, I/O de exportação/armazenamento e journals
de restauração não resolvidos. Usa os monitores existentes da seleção e do storage.
Aceita apenas a condição específica de marcador ausente, com diretório canônico,
nome restrito, sem links/filhos desconhecidos. Registra presença/tamanho/SHA-256 dos
bytes retidos, pacote, geração da seleção e prova de inatividade em um registro
atômico do **registro de seleção já existente**, com readback; não cria outro journal.
O marcador ausente não é reconstruído e o arquivo retido jamais é usado como fonte.
Cada inventário posterior confere a evidência; mudança ou ausência inesperada volta
a bloquear. Os arquivos aposentados continuam contando no teto de cache de 256 MiB.
Uma nova cópia com ownership próprio vem da fonte SAF atual, novamente fingerprintada.
No aparelho, a ação passou e a inspeção seguinte reconheceu o conteúdo correto.
Não houve leitura externa dos arquivos privados para obter hashes independentes;
a preservação física desse registro foi conferida pelo próprio procedimento nativo.

**E. Ciclo Android efetivamente executado.** O usuário liberou o aparelho e escolheu
manualmente o mesmo ZIP sintético `691d5f88…` pelo SAF. Prévia e inspeção integral
identificaram nove livros, sete capas, oito e-books, dois audiolivros, zero posições,
uma sessão e um progresso; a tela confirmou integridade. Com confirmações de destino
novo e espaço SAF desconhecido, foi criado **C = Biblioteca restaurada 6**, sem usar
um catálogo existente como destino. O executor terminou em `RECONCILED` e a auditoria
em `verified`: a interface apresentou “Biblioteca restaurada com sucesso” e
“Integridade confirmada”. Esses estados exigem recibo SQL, digest do catálogo,
recibos de staging e readback dos arquivos/capas nos serviços reais.

A visualização normal de C confirmou nove livros, integridade verificada e histórico
0/1/1. Os títulos sintéticos, capas e formatos/tamanhos visíveis foram confrontados
com o ZIP, incluindo “Edited B”, o PDF de 25.166.499 bytes, EPUBs de 1.281 bytes e
“New B after restore”. É uma conferência funcional com auditoria do aplicativo;
não é comparação externa de todas as colunas do SQLite com o JSON de origem.
A ativação usou o diálogo normal. Após `am force-stop` **somente da homologação**
e nova abertura, Minhas bibliotecas mostrou **Ativa: Biblioteca restaurada 6 · Livros: 9**.
O botão normal `Voltar à biblioteca anterior` e seu diálogo retornaram à **Biblioteca
restaurada 3 · Ativa · 9 livros**. Sua visualização concluiu novamente com integridade
verificada, zero posições, uma sessão e um progresso. C permaneceu disponível.
A conferência nativa inclui ownership, schema, seleção, recibos, capas e hashes dos
anexos. Não é hash privado do banco nem comparação integral de todos os campos
bibliográficos antes/depois. Não houve escrita deliberada no domínio anterior ou
nova exportação. As duas exportações equivalentes de H continuam sendo a evidência
portátil daquele intervalo histórico.

**F. Limitação v1 explícita.** A fixture sintética histórica `A-synthetic-v1.zip`
continua disponível: 802 bytes, dois livros e uma capa, CRC válido, SHA-256
`a9c3bafb855e986d599d2a3b140216a157d2267aec8d2847f0da2bd84fe33c1e`.
As datas esperadas são 1700000000000/1700000001000 e
1700000000001/1700000001001. O impedimento atual é de contrato: `withEmptyTarget`
utiliza o importador legado, sem início durável/recovery do executor v2. Não se pode
prometer a regra de pendências desse executor para uma importação v1 interrompida.
A capability nativa da homologação informa `legacyLifecycle=false`; a UI explica a
indisponibilidade e não oferece execução, e a composição também recusa a chamada
antes de preparar um destino. Inspeção v1, bibliotecas v1 já existentes, exportação
ZIP padrão e os fluxos públicos legados foram preservados. Produção/DEV não foram
instaladas ou acessadas. Nenhuma restauração v1 nova foi executada neste ensaio;
as datas continuam aprovadas somente nos testes automatizados anteriores.

**G. Verificações e limites.** Sete testes Vitest distintos dirigidos, nos arquivos
já existentes: interrupção/reabertura, bloqueio, cancelamento durável sem apagar
arquivos, pós-commit, concluída sem pendência, distinção de cache e capability v1.
Três testes JVM dirigidos: política do lease existente, recusa de owner ausente e
aposentadoria com preservação/não reutilização/rejeição de mudança. Zero falhas.
São doubles/SQLite desktop e JVM/filesystem; não comprovam cancelamento concorrente
ou morte durante escrita Android. O único fechamento físico desta continuação foi
após commit e ativação concluídos. Não foi aberta campanha de encerramentos forçados.
TypeScript, Vite/PWA da homologação, Kotlin/Java e assembleHomologation passaram.
Avisos de bundle grande e depreciações Gradle permanecem. Não houve mudança de DML,
DDL, migração, versão, assinatura, clean ou cap sync nesta continuação; as novas
consultas SQL nativas são apenas de contagem/recibo, sem DML/DDL.

O primeiro APK desta continuação, usado no ciclo v2 acima, tinha **13.858.599 bytes**,
SHA-256 `c2234a07ba82257105a6b4fd793a198b318a3d29abdf1b8f9b8f64ce2fe7b5e6`.
A revisão final acrescenta somente a indisponibilidade funcional v1 e explicita
nullability Kotlin; não repete o ciclo v2. O APK final tem **13.859.171 bytes**, SHA-256
`042746a044bba9ed372b64f970ed031b5a9f59838c5dd932d7445099131c6f71`;
auditoria aprovada e atualização por `adb install -r` com `Success`. Na revisão final,
o usuário escolheu a fixture v1 manualmente pelo SAF: a tela mostrou dois livros,
uma capa e o aviso de indisponibilidade, sem oferecer execução/criar destino.
Esse reconhecimento não comprova a preservação de datas no SQLite Android.
Versão 31 / 2.0-31, assinatura existente, sem depuração nativa/WebView, servidor
externo, Activity diagnóstica ou permissão ampla de armazenamento.

Persistem limites: ausência de replay pré-commit, revisão manual quando falta prova,
v1 isolado indisponível na homologação, cache histórico ainda consumindo espaço,
tetos de 101/104 MiB, ausência de readback externo v1 e limitações Web/PWA anteriores.
A origem do marcador ausente não foi demonstrada. Nenhum serviço foi habilitado em
produção. Sem commit, push, release, uninstall, reset, limpeza ou exclusão física.
Evidências sintéticas em `/tmp/minhaestante50b-physical-20261129/lifecycle-*`, incluindo
capturas de prévia, execução, ativação, persistência e retorno; logs
`/tmp/minhaestante50b-lifecycle-*.log`. Nenhum binário foi adicionado ao repositório.
