# 5.0C — Restauração v1 isolada com ciclo de vida durável

Implementação de 01/12/2026, retomada autorizada pelo usuário. Escopo: restauração
v1 em **nova biblioteca Android isolada**, usando a infraestrutura existente.
Não habilita serviços em produção nem substitui o importador público legado.

## Comportamento

O v1 segue seleção SAF → prévia → verificação integral → plano → confirmação →
execução. O arquivo continua identificado como v1, sem manifesto v2 fabricado.
Capacidade, espaço desconhecido, confirmação de destino vazio e propriedade dos
arquivos continuam bloqueantes. A capability `legacyLifecycle=true` permite esse
caminho na homologação; o antigo callback `withEmptyTarget` foi removido, assim
como a execução sem journal em `createSettingsRestore.restoreLegacy`.

O inspetor Android verifica os mesmos bytes da fonte na prévia e na leitura
integral, com CRC, SHA-256, limites e assinatura das capas. Só a composição isolada
solicita `isolatedLegacy`; os inspetores/fluxos públicos mantêm o encaminhamento v1
anterior. Entradas de mídia ou arquivos inesperados em v1 são recusados. Uma capa
referenciada ausente ou inválida impede executar, sem restaurar parcialmente livros.
Capas não referenciadas permanecem no ZIP/cache retido, não são associadas a livros.

O normalizador reutiliza `migrateLegacyBooks(..., false)`, sem deduplicar título,
autor ou ISBN. UUIDs fornecidos são preservados; UUIDs ausentes são derivados de
forma estável do fingerprint e do índice de origem. IDs SQLite são locais e
remapeados pelo executor. Datas fornecidas, inclusive zero, são conservadas; quando
ausentes, usa a data válida do manifesto ou zero, sem variação entre revalidações.
Notas zero/fracionárias, posse, status e modalidades continuam independentes.
Campos que não passam pela validação de livros/capas bloqueiam o novo caminho;
não há promessa de aceitar toda variante histórica tolerada pelo importador público.

## Persistência e recuperação

`restoreContent` fornece ao planner/executor os dados comuns de execução, mantendo
`sourceVersion=1` no journal e no recibo SQL. Registros históricos sem esse campo
continuam interpretados como v2. O v1 não traz histórico digital: nenhuma posição,
sessão ou progresso é inferido do status de leitura.

`BackupV2RestoreExecutor`, `RestoreJournal`, o lease nativo global e
`SqlRestoreDomain` são reutilizados. Não há outro executor, journal, conexão SQLite,
gerenciador de concorrência, DDL ou migração. A mesma transação existente insere
livros e recibo em `restore_commit_receipts`, com parâmetros posicionais existentes.
Capas são copiadas e verificadas fora da transação, sob intenção durável, com nomes
novos gerenciados. Capas compartilhadas são vinculadas pelo recibo/referência,
sem exigir outra cópia para cada livro.

- Antes do commit: uma pendência descoberta na reabertura impede outra execução.
  Não há replay automático. Cancelamento terminal exige I/O encerrado, domínio
  vazio e ausência de recibo; os arquivos copiados e o journal ficam preservados.
- Após commit, inclusive com resposta perdida: o recibo SQL determina o resultado.
  Recuperação/cancelamento solicitado conclui a reconciliação, sem novos INSERTs.
- Resultado desconhecido, alteração do domínio ou falta de prova: mantém revisão
  bloqueante, sem declarar cancelamento ou sucesso.

Ativação, visualização e exportação nativas distinguem v1 histórico sem journal de
v1 novo com recibo. O novo v1 passa pelas mesmas conferências duráveis do v2, e a
origem selada registra `restoreLifecycle=journaled`. O v1 histórico conserva sua
política anterior; não recebe recibo retroativo nem migração. A versão de origem
continua aparecendo como 1, mesmo usando o executor compartilhado.

## Verificação e limites

Arquivos alterados nesta tarefa (além dos documentos de contexto/arquitetura e da
nota histórica em 5.0B):

| Área | Arquivos |
| --- | --- |
| Inspeção v1 | `restore/legacy.ts`, `restore/contracts.ts`, `restore/android/NativeRestoreInspector.ts` |
| Execução comum | `restore/planning.ts`, `execution/BackupV2RestoreExecutor.ts`, `execution/contracts.ts`, `execution/domain.ts`, `execution/inspection.ts`, `execution/android/runtime.ts` |
| Composição/interface | `settings/android.ts`, `settings/source.ts`, `settings/restoreModel.ts`, `settings/capabilities.ts`, `settings/RestoreFlowController.ts`, `BackupRestoreSection.tsx`, `BackupRestoreFlow.tsx`, `library/androidLibrary.ts` |
| Android | `BackupRestoreExecutionPlugin.kt`, `BackupRestoreCovers.kt`, `LibraryActivationPlugin.kt`, `SyntheticExportCatalog.kt`, nova `RestoreReceiptPolicy.kt` |
| Regressões | Novos `backup_v1_restore_lifecycle.test.ts`, `backup_v1_restore_native_inspection.test.ts`, `helpers/isolatedLegacyRestoreFixture.ts`, `RestoreReceiptPolicyTest.kt`; ajustes em `backup_v2_settings.test.ts`, `backup_v2_android_connections.test.ts` e `BackupRestoreCoversTest.kt` |

Os caminhos `restore/` e `settings/` são relativos a
`src/services/storage/backupV2/`; `execution/` fica sob `restore/`. Os componentes
ficam em `src/components/`, a composição da biblioteca em `src/services/library/`.
Kotlin funcional fica em `android/app/src/backup/java/com/booknookapp/`, testes JVM
em `android/app/src/test/java/com/booknookapp/`.
O helper sintético público anterior permaneceu idêntico ao original após corrigir
um conflito de nome na preparação dos testes.

Testes novos usam fixtures **sintéticas**, SQLite desktop, storage/bridge doubles
e regras puras JVM. Cobrem preservação de campos/datas, capa compartilhada,
verificação nativa projetada, roteamento público conservado, recusa de entradas
inválidas, intenção anterior à cópia, journal indisponível, rollback atômico,
reabertura, bloqueio de outra execução, cancelamento aguardando escritor, destino
inconsistente e reconciliação após resposta perdida sem repetir SQL.

Verificações executadas:

- Suíte completa final: `npm test -- --maxWorkers=4`, **1.174 testes aprovados em
  57 arquivos**, zero falhas, incluindo a última conferência de hashes dos JSONs.
- 23 testes dirigidos finais nos dois arquivos v1: 17 de ciclo de vida/validação
  e seis da bridge de inspeção; zero falhas.
- 139 testes dirigidos de v1, posse, roundtrip legado e contratos v2 após corrigir
  o conflito do helper, sem dados privados configurados como fixture.
- `npm run lint` final aprovado.
- `npm run build` aprovado; o log também confirmou **sucesso real de `cap sync
  android`**, além do código de saída do script. Os dois assets rastreados que esse
  build regenerou foram devolvidos ao conteúdo anterior, sem alterar fontes do app.
- Vite/PWA de homologação final aprovado em `/tmp/minhaestante-v1-final-web`.
- Compilação Kotlin/Java de homologação e `:app:testHomologationUnitTest` finais
  aprovados: 146 testes JVM aprovados, quatro ignorados, zero falhas. A primeira
  versão dos três testes de política dependia de `JSONObject` não implementado no
  stub JVM; foi corrigida para testar as regras puras, mantendo o adaptador nativo.
- `git diff --check` aprovado. Permanecem avisos de tamanho de bundle e depreciações
  Gradle já conhecidos.

A compilação usa o script de homologação **sem `--apk`** e, na última conferência
Kotlin, os mesmos assets preparados pelo script.
Não foram gerados APK/AAB, alteradas versão/assinatura, instalados pacotes, acessados
catálogos do aparelho, feitos commit/push ou apagados dados/journals/arquivos do app.

**Validação física pendente:** SAF + `@capacitor-community/sqlite` no Android,
incluindo cancelamento concorrente, morte do processo durante execução, datas v1
persistidas, visualização, ativação, reabertura e retorno à biblioteca anterior.
Desktop/JVM e compilação não comprovam esses cenários. O ciclo físico v2 de 29/11
continua sendo evidência histórica, sem nova execução nesta tarefa. Esta entrega
não declara a campanha física v1 concluída nem autoriza publicação.

Na próxima validação autorizada, usar somente ZIP sintético e um destino novo:
verificar prévia/CRC/SHA, concluir e visualizar o v1, ativar, reabrir e retornar à
biblioteca anterior. Uma reexportação padrão v1 da biblioteca de teste permite
conferir datas, UUIDs, posse, status, formatos e capas fora do app, sem alegar hash
privado do SQLite. Os ensaios de interrupção devem conferir separadamente a
descoberta global da pendência, cancelamento pré-commit com arquivos retidos e
reconciliação pós-commit sem repetição dos livros. A geração/instalação do pacote
de teste exige a solicitação explícita prevista em `AGENTS.md`.

## Instalação solicitada — 01/12/2026

Após a implementação, o usuário pediu explicitamente instalar no smartphone e
confirmou a conexão/autorização USB. `build_android_homologation.sh --apk` concluiu
com sucesso. APK auditado: pacote `com.booknookapp.homolog`, versão **31 / 2.0-31**,
13.859.490 bytes, SHA-256
`7093692e48c422dea0c5fa3d70924f8e27df325654c4e94e97d817f6c496ca0a`.
Assinatura verificada; sem depuração nativa/WebView, servidor externo, Activity de
diagnóstico ou `MANAGE_EXTERNAL_STORAGE`. O bundle contém a nova validação v1.

O aparelho autorizado não tinha `com.booknookapp.homolog` instalado; possuía o pacote
principal `com.booknookapp`, que não foi substituído. `adb install -r` retornou
**Success**, instalando a homologação separadamente. A abertura explícita de
`com.booknookapp.homolog/com.booknookapp.MainActivity` retornou **Status: ok**, e o
processo permaneceu ativo. Versão instalada conferida por `dumpsys package`.
Não houve uninstall, limpeza de dados, importação, restauração, ativação/troca de
biblioteca, atualização do pacote principal, commit ou push. O pedido de instalação
autoriza este APK; não altera as restrições de publicação ou de versões/assinatura.

Instalação e abertura não comprovam o ciclo v1 físico descrito acima, que continua
pendente. Evidência técnica em `/tmp/minhaestante-v1-install-build.log`,
`/tmp/minhaestante-v1-install-audit.json` e `/tmp/minhaestante-v1-install-outcome.json`,
sem serial do aparelho, banco ou arquivos pessoais nos relatórios.

## Compatibilidade de capa local no v1 — 01/12/2026

Uma cópia local privada autorizada pelo usuário reproduziu a recusa
`NON_PORTABLE_FIELD / books.capaUrl`, tanto na prévia quanto na inspeção completa.
O ZIP tinha CRC válido, imagens JPEG válidas e todas as capas referenciadas presentes.
O formato histórico podia repetir `capaLocalPath` no campo de exibição `capaUrl`.
O novo normalizador mantinha essa repetição e a submetia à regra de URL HTTPS dos
dados portáteis. Era falha de compatibilidade do importador, não corrupção do ZIP.

`restore/legacy.ts` agora limpa a URL de exibição **somente quando ela coincide
exatamente com o caminho da capa local** (além do caso data URL já existente).
A validação de caminho seguro e presença da capa no ZIP continua obrigatória; os
bytes ainda passam por CRC/SHA e verificação de assinatura. URLs locais diferentes,
capas ausentes e caminhos inseguros continuam recusados. A validação v2 não mudou.
O executor atribui a nova referência gerenciada normalmente, preservando a capa.

Foram adicionadas quatro regressões sintéticas em
`backup_v1_restore_lifecycle.test.ts`, com opção de fixture em
`helpers/isolatedLegacyRestoreFixture.ts`: restauração/commit/auditoria com URL
espelhada, recusa de URL diferente, capa ausente e caminho inseguro. A regressão
positiva também confere que o mesmo campo permanece proibido na validação v2.
Não houve mudança de SQL, schema, bridge ou Kotlin.

O original privado permaneceu intacto, fora do repositório. A pedido do usuário,
foi criada uma cópia ZIP v1 compatível para a versão já instalada: apenas os campos
de exibição redundantes foram definidos como null. Todos os demais valores dos
livros e todos os bytes descompactados das outras entradas, inclusive manifesto e
capas, foram comparados com o original e permaneceram iguais. Não se fabricou v2.
A cópia passou pela validação TypeScript anterior à correção; com a correção, o
próprio original também passou pela inspeção completa projetada em desktop.
Essas conferências não são restauração física SAF/SQLite no Android. Não houve
importação da biblioteca pessoal no aparelho nem APK novo nesta correção.

Verificações desta correção: **1.178 testes aprovados em 57 arquivos** na suíte
completa (`npm test -- --maxWorkers=4`), incluindo 109 testes dirigidos executados
antes. `npm run lint`, `npm run build` e a sincronização Capacitor real passaram;
`git diff --check` aprovado. O inspetor Kotlin compilado foi executado em JVM contra
original e cópia, verificando integralmente as entradas de ambos, sem gravar seu
conteúdo em relatórios ou fixtures públicas. Isso é JVM/ZipFile, não SAF Android.
Os assets rastreados regenerados pelo build foram devolvidos ao conteúdo anterior.
