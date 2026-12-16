# MinhaEstante 2.0 — Fase 5.4: estabilização

**Instalação conferida em 16/12/2026:** homologação 32 / 2.0-32 atualizada sob
solicitação explícita, com abertura COLD aprovada. O APK gerado já era idêntico ao
instalado antes desta atualização; os três hashes (anterior/auditado/relido) foram
conferidos. Portanto, a indicação anterior de correção ainda não instalada foi
superada pela auditoria direta. Não foi estabelecido quando esse APK havia sido
instalado. Os cenários funcionais específicos de criação vazia/exclusão e da
recuperação EPUB continuam pendentes. As seções de revisão abaixo registram o
estado e o alcance das evidências anteriores à conferência; ver o adendo final.

Revisão em **14/12/2026**, branch `feature/posse-independente`, base `ac75aef`.
Workspace limpo no início. Inspecionados AGENTS, contexto, arquitetura, relatórios
5.1B/5.2/5.3/v3 e os fluxos atuais de seleção, leitores, Lendo e backup.

**Auditoria e correção local realizadas; encerramento físico da 5.2 e validação
da correção ainda pendentes.** Não foi identificado novo defeito de perda de dados,
gravação em biblioteca errada ou controle de áudio. Isso não substitui prova física.
O pedido atual relata uso muito satisfatório do áudio no smartphone; essa aceitação
é incorporada sem atribuir ao relato cenários específicos não descritos.

## Diagnóstico

| Estado | Evidência e alcance |
| --- | --- |
| Funcionando e validado | Biblioteca/posse, PDF, EPUB, Lendo e posições com as evidências anteriores da 5.1B; ativação e seleção de bibliotecas restauradas; Backup v3 com ciclo físico sintético aceito em 10/12. Áudio com aceitação de uso pelo usuário nesta solicitação. |
| Implementado, sem validação física específica | Criação vazia, cadastro/reabertura nessa biblioteca e exclusão elegível da 5.2; concorrência áudio/plugin SQLite, troca de catálogo com áudio e bordas de foco/serviço/capítulos. Não são defeitos presumidos. |
| Defeito confirmado | Cópias EPUB interrompidas não tinham identidade de catálogo: ficavam fora do inventário de exclusão. Três cópias retidas esgotavam a quota de abertura. Reproduzido com arquivos sintéticos em JVM, sem afirmar ocorrência no smartphone. |
| Não implementado | Atribuição segura dos temporários EPUB antigos a suas bibliotecas. Nenhuma outra ausência foi identificada nos fluxos centrais solicitados; novos recursos de player/visual não fazem parte desta fase. |

## Correção restrita e situação da 5.2

`EpubTemporaryFiles` usa `MetadataFiles`/`AndroidMetadataFiles` existentes para
persistir intenção de criação **antes** da cópia. Há um nome exclusivo por catálogo;
somente cópias registradas e sem leitor vivo são recuperadas na próxima abertura.
Um registro por catálogo permanece como prova técnica, sem conteúdo do livro.
Leitores de outras instâncias da Activity conservam suas cópias em uso.
Os limites anteriores de quantidade, bytes e tamanho do EPUB foram mantidos.

`EpubReaderPlugin` usa esse helper. `LibraryActivationPlugin` acrescenta a cópia
comprovada ao plano existente de exclusão, com hash, revisão e remoção idempotente
pelos helpers atuais. Não foi criado outro executor de exclusão ou backup.
Arquivo desconhecido, prova divergente ou symlink são recusados.

Temporários históricos `reader-epub-*.epub` sem prova permanecem preservados.
Se já consumirem a quota, a abertura ainda pode ser recusada; não foi possível
consultar esse estado no aparelho. Não houve varredura destrutiva nem tentativa
de deduzir ownership pelo conteúdo. A correção nova **não está instalada**.

A criação vazia já usa SQLite/UUID novos, origem `empty`, seleção durável por
AtomicFile e recarga. O bootstrap resolve essa seleção antes dos repositórios;
`shouldImportLegacyCatalog()` impede repovoar um catálogo isolado vazio.
A ação ambígua **Limpar dados** não existe na interface atual.

A exclusão já protege original/ativa, verifica elegibilidade e referências
compartilhadas, grava `DELETING` antes de remover e conserva recibo de retirada.
Backups externos não integram esse inventário. Essas funções não foram refeitas.
**A fase 5.2 permanece sem encerramento Android:** faltam os cenários físicos
específicos de criação vazia/reabertura/cadastro e exclusão sintética autorizada.

## Integrações e respostas A–M

| Item | Conclusão |
| --- | --- |
| A — Implementado/validado? | Conforme o diagnóstico acima; evidências anteriores conservadas, sem repetir campanhas aceitas. |
| B — Fase 5.2 concluída? | Implementação central existente; não homologada integralmente no Android. |
| C — Excluir/criar vazia? | Fluxos implementados e verificações dirigidas aprovadas; falta comprovação física específica. |
| D — Defeitos reais? | Temporários EPUB sem ownership e esgotamento de quota após interrupções; nenhum novo bloqueador confirmado nos demais fluxos. |
| E — Correções? | Prova durável das novas cópias, recuperação das abandonadas e inclusão no inventário de exclusão. Legado sem prova preservado. |
| F — Persistência/isolamento? | Home/Estante recebem livros do `BookStorage`/banco selecionado; Lendo usa o mesmo serviço. Adaptador por processo, fence JS, leases e barreira nativa de áudio impedem retarget de callbacks. Testes dirigidos aprovados; sem nova prova física de concorrência. |
| G — PDF/EPUB? | Posição independente e acompanhamento explícito preservados; PDF não mudou. A correção EPUB altera só o ciclo da cópia privada. Retomada/CFI já aceitas na 5.1B; nova cópia ainda sem ensaio físico. |
| H — Áudio? | Media3/serviço/UI preservados. Checkpoint valida catálogo, obra, anexo e revisão; atualiza posição e apenas tracking existente na mesma transação. Cards recarregam após confirmação e retorno ao app. Relato positivo do usuário mantido. |
| I — Backup v3? | Integração preservada: `dados.zip`, mídias externas, tracking/posições, seleção, criação isolada e cancelamento/recovery existentes. Serializer, planner/executor e formato não mudaram; sem nova exportação/restauração física. |
| J — Verificações? | Detalhadas abaixo; sem suíte completa ou stress. |
| K — Android? | Evidências históricas e relato do usuário; nenhum aparelho apareceu em `adb devices -l`. Não houve cenário físico novo nem releitura/comparação do APK instalado com o código atual. |
| L — Limitações concretas? | Correção ainda não instalada; temporários legados sem prova; cenários físicos da 5.2 e concorrência nativa áudio/plugin SQLite pendentes. Limites anteriores de codecs, SAF e backup multigiB não foram convertidos em defeitos. |
| M — Visual/usabilidade? | Nenhuma mudança. Transição branca breve do PDF já registrada na 5.1B pode ser revista com as observações futuras do usuário; não foi reenquadrada como falha funcional. |

Parar acompanhamento continua preservando livro/anexo/posição e registrando
histórico pelo serviço existente. Abrir mídia não cria tracking, sessão ou status.
O bootstrap e a UI v3 continuam cancelando operações incompletas quando há prova
segura; estados incertos conservam o bloqueio, sem limpeza global.

## Verificação desta tarefa

- **43 testes JS aprovados em seis arquivos existentes:** `library_activation`,
  `library_management_ui`, `reading_tracking`, `pdf_reader`, `audiobook` e
  `backup_hybrid_lifecycle`. SQLite desktop/bridges simuladas não são SQLite Android.
- **16 testes JVM aprovados**, zero falhas/erros/ignorados: seis novos de
  `EpubTemporaryFilesTest` e dez de `LibraryLifecycleTest`/`LibraryActivationPolicyTest`.
  Regressões de recuperação após interrupção repetida,
  leitor vivo entre instâncias, inventário/remoção idempotente, provas inválidas,
  symlinks e quota legada. Metadados simulados, arquivos reais sintéticos em `/tmp`;
  sem exercício do AtomicFile ou WebView Android.
- TypeScript (`npm run lint`), builds Vite/PWA público/homologação e shell EPUB
  aprovados em `/tmp`; shell compilado pelo preparador existente.
- Compilação Kotlin/Java homologação e Release aprovadas, sem empacotamento.
  Manifestos, BuildConfig e classes conferidos: áudio habilitado na homologação,
  ausente/desabilitado no Release; sem permissão ampla de armazenamento.
- Auditoria dos bundles: bridges de áudio/bibliotecas/restauração e ações de
  criar/excluir presentes na homologação e ausentes da Web/PWA pública.
- `git diff --check`; sem SQL/DDL/migração, versão, assinatura, layout ou dependência nova.

Arquivos alterados: `EpubReaderPlugin.kt`, `LibraryActivationPlugin.kt`, novo
`EpubTemporaryFiles.kt` e `EpubTemporaryFilesTest.kt`, este relatório, contexto e
adendo de aceitação do usuário no relatório 5.3.

Logs locais: `/tmp/minhaestante-54-{lint,tests,homologation,native,native-final,jvm-final,public,release-gate}.log`,
`/tmp/minhaestante-54-isolation.json` e `/tmp/minhaestante-54-native-isolation.json`.
O wrapper Gradle encontrou cache somente
leitura; a compilação usou a distribuição local 8.14.3. O filtro inicial `--tests`
foi recusado pelo gate de tarefas; o init script em `/tmp` manteve o gate e filtrou
somente as três classes pertinentes.

Nenhum APK/AAB gerado/instalado, cap sync, commit/push, alteração da instalação
principal, exclusão no aparelho ou uso de dados pessoais. A consolidação local
permite preparar a revisão visual, mas não autoriza declarar a 5.2 fisicamente
homologada nem a correção entregue ao smartphone. A próxima fase não foi iniciada.


## Retomada — 16/12/2026

Conferido o estado atual na branch `feature/posse-independente`, base `ac75aef`.
As mudanças locais da revisão acima foram preservadas; a retomada não refez as
funcionalidades 5.2 ou o player. A arquitetura recebeu a descrição do ciclo de
ownership dos novos temporários EPUB. Não foi encontrada outra falha que exigisse
mudança funcional nesta conferência.

Verificações realmente executadas nesta retomada:

- **24 testes JavaScript aprovados** em `library_activation` e
  `library_management_ui`: seleção/reabertura simulada, preservação do catálogo
  anterior, fence, proteção de exclusão e confirmações nos seis idiomas.
- **16 testes JVM aprovados**, zero falhas/erros/ignorados, em
  `EpubTemporaryFilesTest` (seis), `LibraryLifecycleTest` (cinco) e
  `LibraryActivationPolicyTest` (cinco). A tarefa de teste foi executada novamente;
  os metadados são simulados e os arquivos são sintéticos. Não é prova de
  AtomicFile, SAF, WebView ou SQLite no Android.
- `npm run lint` aprovado; o preparador de homologação sem `--apk` também passou
  por TypeScript, bundles da aplicação/shell EPUB e compilação Kotlin/Java:
  **BUILD SUCCESSFUL**. Assets separados em
  `/tmp/minhaestante-homologation.hcIQpf`, com ações de criar/excluir presentes e
  licença do shell conferida. Sem `cap sync` ou modificação de assets rastreados.
- `git diff --check` aprovado. Não repetidos a suíte geral, o build público ou as
  campanhas de áudio, backup e leitores; as verificações anteriores continuam
  históricas, sem serem apresentadas como executadas nesta retomada.

ADB iniciou normalmente, mas não encontrou dispositivos. O usuário informou que
avisará quando o smartphone estiver conectado. Nenhum cenário físico foi executado;
nenhuma biblioteca foi aberta, criada ou excluída no aparelho nesta retomada.
A correção segue sem instalação comprovada. A validação pendente usará somente a
homologação e um destino sintético novo e descartável, preservando as bibliotecas
de evidência existentes. Geração/atualização para essa correção ainda depende da
solicitação específica exigida pelo AGENTS.md.

Sem APK/AAB, alteração de versão/certificado, instalação principal, commit ou push.
O bloqueio de revisão automática por limite de uso da tentativa anterior não se
repetiu: compilação e testes nativos foram permitidos e concluídos.
Logs: `/tmp/minhaestante-54-retomada-{tests,lint,build,jvm}.log`;
conferência de assets em `/tmp/minhaestante-54-retomada-assets.json`.


## Atualização solicitada — 16/12/2026

Após o pedido explícito “instalar o .apk”, o preparador existente foi executado com
`--apk`, somente para `com.booknookapp.homolog`: **BUILD SUCCESSFUL**, com TypeScript,
assets separados em `/tmp/minhaestante-homologation.HKWRqZ` e empacotamento Android.
Sem `cap sync` ou alterações de versão/certificado.

APK **32 / 2.0-32**, **16.797.897 bytes**, SHA-256
`d2554968f618aa7c9c5a6d1b9bcbdbb49a66e84df19212adb886bf086eab017e`.
A auditoria verificou assinatura igual à do APK relido antes, identidade/versão,
depuração nativa/WebView desativada, marker da homologação, helper de ownership
EPUB e módulos funcionais presentes, licenças do shell e ausência de servidor
externo, permissão ampla de armazenamento ou bancos/backups/mídias nos assets.

**O APK anterior já tinha exatamente esse hash e tamanho.** A atualização foi
reaplicada por solicitação do usuário; não representa entrega de bytes diferentes.
Essa observação corrige a suposição anterior, feita sem conferência do APK
instalado, de que o aparelho ainda não possuía a correção. A causa/data da presença
prévia não foi investigada nem atribuída ao usuário ou a uma sessão específica.

`adb install --no-streaming -r`: **Success**. O APK relido depois tem o hash do
artefato auditado. Versão, certificado, data original de instalação e diretório de
dados da homologação preservados; a data de atualização mudou. MainActivity com
**Status: ok / COLD**, processo ativo. Isso comprova instalação e abertura, sem
alegar execução dos cenários funcionais pendentes ou comparação de conteúdo SQLite.

O APK do principal `com.booknookapp` e todos os metadados comparados ficaram iguais
antes/depois: versão 31 / 2.0-31, datas e SHA-256
`fa6d2a019c12cddbb138ef9499585a9409a3a553a35fbe70fc924dc270c81c5d`.
Não houve abertura de ficha, consulta/extração de banco privado, criação/exclusão de
biblioteca, importação/restauração, limpeza, uninstall, AAB, commit ou push.
Os testes dirigidos já aprovados não foram repetidos sem mudança de código.

Evidências locais: `/tmp/minhaestante-54-install-build.log` e
`/tmp/minhaestante-54-install/` (`before.json`, `audit.json`, `after.json`,
`outcome.json`, `launch.log` e APKs relidos/auditado), fora do repositório.
