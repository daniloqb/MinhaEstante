# MinhaEstante 2.0 — Fase 4.4A: homologação integrada Backup → Restauração

Data: 03/11/2026. Branch: `feature/posse-independente`. Resultado: **aceitação parcial; NO-GO para 4.4B**.

## 1. Resumo executivo

ZIPs produzidos pelo **BackupV2ExportCoordinator real**, com WebExportDestination e
Worker, foram restaurados em Chrome, Firefox, PWA Chrome instalada e Android físico.
Os destinos positivos terminaram RECONCILED, com conferência verified e equivalência
semântica integral. Reabertura e recovery repetido preservaram dados e identidades.

A entrega Web foi `test-opfs` seguida de transferência controlada com SHA-256.
**A exportação pelo seletor externo não foi homologada nesta sessão.** O exportador
Android 4.2B permanece restrito ao package DEV; não existe composição segura desse
exportador com o catálogo isolado restoretest. Assim, Android → Web/PWA e
Android → Android **não foram executados**. O ciclo bidirecional exigido permanece
incompleto. Nenhuma proteção foi relaxada para preencher a matriz.

## 2. Objetivo e escopo

Somente 4.4A: validação funcional integrada e interoperabilidade sintética. Não há
implementação de 4.4B, merge/replace v2, limpeza de staging, restauração pública ou
migração pessoal. O diff anterior de 4.3A/B/B.1/C foi preservado, sem git add,
commit ou push. Documentos de contexto, arquitetura e contratos foram consultados;
o código efetivo determinou os fluxos e limites descritos aqui.

Alterações desta etapa: harness isolado de origem real, referência sintética,
comparador/observadores somente leitura, runners de ciclos e documentação. Não se
alterou SQL, esquema, recibo, executor, algoritmo de recovery ou política nativa.
O Worker anterior recebeu apenas a lista dos checks já executados no relatório.

## 3. Baseline e regressões finais

| Prova | Baseline desta sessão | Final |
| --- | --- | --- |
| Vitest | 1.075 / 47 arquivos | **1.090 / 48 arquivos**, aprovados |
| JVM | referência anterior: 98 | **98**, zero falhas/erros/skips |
| Android instrumentado | runner sintético já instalado | **3/3**, executados no aparelho nesta sessão |
| TypeScript | aprovado | aprovado (`npm run lint` = tsc) |
| Builds | público e DEV Web aprovados | público, ciclo DEV Web e DEV Android aprovados |
| Nativo | compilação anterior conhecida | assembleRestoreDebug e compilação Kotlin/Java aprovados |
| Diff | alterações anteriores preservadas | `git diff --check` aprovado |

Os 15 novos testes verificam o comparador, remapeamento e diferenças relevantes.
Não são testes SAF. JVM usa fixtures codec sintéticas anteriores explícitas e os
novos ZIPs do coordenador Chrome/Firefox; não é Android físico.

**33 versus 34:** a matriz atual passou 33/33: 31 verificações comuns e duas
condicionais do ZIP Kotlin. O corpo de `run`, até a montagem do relatório, foi
comparado ao arquivo 4.3B já no index: é igual; nenhum check foi removido nesse diff.
Há 23 chamadas estáticas, algumas em loops, produzindo 33 resultados nesta fixture.
O número histórico 34/34 não foi reproduzido a partir dessa fonte; falta o artefato
exato daquela execução para atribuir a diferença. Não foi adicionado check artificial.
A lista efetiva está em `/tmp/minhaestante-43b-44a-chrome.json`.

## 4. Ambientes

Chrome desktop headless e Firefox headless reais, com perfis próprios; PWA Chrome
instalada em perfil novo via CDP pipe, modo standalone real. Origem exclusiva
`http://127.0.0.1:3427`, servindo somente assets compilados em /tmp. SQLite Android,
SAF, cópia/readback nativos e WebView Capacitor reais no aparelho **22101316G,
Android 14 / API 34**. Nenhum Safari, Chrome/PWA Android ou provedor SAF adicional
foi homologado nesta sessão.

## 5. Identidades de aplicação

| Package | Situação inicial → final | Identidade observada |
| --- | --- | --- |
| com.booknookapp | instalado → preservado | UID 10640; DataDir /data/user/0/com.booknookapp; versão 31 / 2.0-31; lastUpdateTime 25/10/2026 19:04:33 preservado |
| com.booknookapp.dev | ausente → ausente | não foi instalado nem usado como origem |
| com.booknookapp.restoretest | ausente → instalado/atualizado | UID 10643; DataDir /data/user/0/com.booknookapp.restoretest; versão 31 / 2.0-31 |
| com.booknookapp.restoretest.test | runner preexistente preservado | UID 10303; target restoretest |

A geração inicial foi rejeitada pela revisão automática por exigir autorização
explícita segundo AGENTS.md. O usuário autorizou: “Autorizo gerar e instalar somente
restoretest”. Foram gerados e auditados dois APKs restoretest, sendo o segundo uma
atualização com observador somente leitura. Não houve APK/AAB de produção, cap sync,
alteração de versão/assinatura, uninstall, pm clear ou leitura do banco pessoal.

Certificado Android Debug: SHA-256
`855a6a2bace93549c4d2436f61c1163c858200f00928da902d5b3c73c209135c`.
APK final auditado: SHA-256
`d87d40127e36e2255c14857bcad4b9c140838436a31d543210b3dd87e59b50ff`.
ApplicationId, marcador synthetic, configuração, esquema e ausência de arquivos
pessoais/ZIPs/mídias/chaves nos assets foram conferidos antes de instalar.
Isso comprova identidade e isolamento de configuração; não é auditoria byte a byte
do banco de outro aplicativo.

## 6. Biblioteca sintética de referência

Definida em `src/dev/backupCycle/reference.ts`, sem backups reais. Três livros com
UUIDs fixos `44000000-0000-4000-8000-000000000001`, `...0002` e `...0003`, IDs de
origem 101/202/303, títulos Unicode, autores, ISBNs sintéticos, descrição, editora,
datas, observações e empréstimo inteiramente fictícios.

| Livro | Modalidades | Posse | Status | Mídia |
| --- | --- | --- | --- | --- |
| 1 | físico | sim | lendo | EPUB + MP3 simultâneos |
| 2 | e-book + audiolivro | não | lido | PDF |
| 3 | audiolivro | sim | quero ler | nenhuma |

A presença de anexo não infere modalidade ou posse. Há três PNGs locais distintos,
64×96, uma posição por anexo, sessões active/completed/abandoned e três progressos
pages/percentage/seconds, incluindo manual/reader_device. A origem foi semeada pelos
repositórios e pelo coordenador de anexos existentes, com importação gerenciada e
readback. O inventário captura os timestamps efetivamente persistidos após semear.

## 7. Manifesto de homologação e artefatos

O manifesto textual revisável está em
[fixtures/backup-cycle-44a-reference.json](fixtures/backup-cycle-44a-reference.json).
Contém inventários portáveis completos das duas origens, hashes e contagens, sem
referências SAF/OPFS, tokens de seleção ou conteúdo pessoal. Cada origem tem datas
e IDs de sessão próprios; a equivalência compara cada exportação à sua origem.
Os [resultados estruturados](fixtures/backup-cycle-44a-results.json) registram oito
ciclos de navegador/Android, três estágios da PWA, comparação, integridade, hashes
dos mapas de identidades antes/depois e a lista dos 33 checks da fixture codec.

| ZIP de ambas as categorias | Bytes | SHA-256 na saída e após transferência ao aparelho |
| --- | ---: | --- |
| Chrome | 182376 | `7789e8419c2cb9fcd7562b6317744dc3a641380a8f6ade0246b6268f41fd10ab` |
| Firefox | 182379 | `7454b5a2b2de4dbe43cf99f0242e8310784f0483c1335cdd0964d5067a494e8e` |

Os ZIPs permanecem somente em `/tmp/minhaestante-44a-exports` e na pasta sintética
explicitamente autorizada `Downloads/MinhaEstante-44A-8b607da0`. Nenhum ZIP entrou no
repositório. Os recibos do exportador têm oito descritores de payload; o ZIP tem
nove entradas incluindo manifest.json. O manifesto não é contado como seu próprio
payload. Arquivos e targets anteriores foram retidos.

## 8. Matriz de exportação

| Origem/seleção | Produtor | Resultado observado | Entrega |
| --- | --- | --- | --- |
| Chrome, nenhuma categoria | BackupService legado | v1; 3 livros, 3 capas; sem reading/media | Blob sintético limitado; CRC conferido |
| Chrome, apenas e-books | coordenador real + Worker | v2 verified; EPUB/PDF; áudio omitido | test-opfs + transferência com SHA |
| Chrome, apenas áudio | coordenador real + Worker | v2 verified; MP3; e-books omitidos | test-opfs + transferência com SHA |
| Chrome, ambas | coordenador real + Worker | v2 verified; três anexos | test-opfs + transferência com SHA |
| Firefox, ambas | coordenador real + Worker | v2 verified; três anexos | test-opfs + transferência com SHA |
| Android | exportador real 4.2B não composto em restoretest | bloqueado especificamente | nenhum ZIP Android real nesta etapa |
| Web/PWA móvel | não executado | pendente | exportação externa não presumida |

A matriz planejada incluía Android → Chrome/Firefox/PWA/Android, Web → Android e
Chrome → PWA. A tabela seguinte registra os ciclos efetivos, sem promover OPFS a
exportação externa homologada. As opções da UI pública continuam desmarcadas;
o harness passa cada combinação literalmente ao coordenador.

## 9. Matriz de restauração

| Origem → destino | ZIP real do coordenador | Integridade/semântica | Restauração | Reabertura | Recovery | Resultado |
| --- | --- | --- | --- | --- | --- | --- |
| Android → Chrome | não produzido | pendente | não executada | — | — | bloqueado: composição da origem |
| Android → Firefox | não produzido | pendente | não executada | — | — | bloqueado: composição da origem |
| Android → PWA | não produzido | pendente | não executada | — | — | bloqueado: composição da origem |
| Chrome → Android | sim; entrega interna controlada | verified / equivalent | RECONCILED | processo fechado/reaberto | duas repetições | aprovado no escopo sintético |
| Firefox → Android | sim; entrega interna controlada | verified / equivalent | RECONCILED | processo fechado/reaberto | duas repetições | aprovado no escopo sintético |
| Android → Android | não produzido | pendente | não executada | — | — | bloqueado: composição da origem |
| Chrome → PWA instalada | sim | verified / equivalent | RECONCILED | standalone e offline | duas repetições | aprovado no escopo sintético |
| Chrome → Chrome | sim | verified / equivalent | RECONCILED | reload | duas repetições | ambas/ebook/áudio aprovados |
| Chrome → Firefox | sim | verified / equivalent | RECONCILED | reload | duas repetições | aprovado |
| Firefox → Chrome | sim | verified / equivalent | RECONCILED | reload | duas repetições | aprovado |
| Firefox → Firefox | sim | verified / equivalent | RECONCILED | reload | duas repetições | aprovado |

Nos ciclos positivos foram feitos seleção, inspeção preliminar, verificação integral,
plano, consentimento, staging, commit, reconciliação e conferência pelo executor e
pelos controles existentes. As provas não consistem apenas em ler o ZIP.

## 10. Android → Web

**Bloqueio funcional de composição**, anterior à geração. MainActivity registra
BackupV2ExportPlugin somente em `com.booknookapp.dev`; o próprio gate Kotlin exige
esse package. As fontes nativas usam configuração/journal do armazenamento digital
4.2B, sem vínculo atual com um catálogo de origem restoretest identificado por alvo.
Apenas permitir outro package não estabeleceria ownership ou isolamento das fontes.
Nenhum catálogo DEV/pessoal foi acessado e o gate não foi alterado.

Proposta mínima para tratar essa lacuna em trabalho específico: compor uma origem
sintética identificada por UUID em restoretest, reutilizando o coordenador 4.2B;
validar package/DEBUG/marcador/dataDir, banco exato, journal de importação e vínculo
bookUuid/attachmentId do mesmo alvo; usar fontes gerenciadas com readback/SHA e
lease do alvo, escrita SAF escolhida por gesto e journal de exportação separado.
Devem existir provas de rejeição entre alvos e packages. Não reutilizar singleton
pessoal nem aceitar URI fornecida pela UI. Essa composição **não foi implementada**;
não é uma simples alteração de allowlist.

## 11. Web → Android

Chrome e Firefox geraram ZIPs distintos pelo coordenador real. Arquivos limitados
foram transportados para /tmp e depois via adb push exclusivamente à pasta autorizada;
SHA-256 calculado no host corresponde ao sha256sum do arquivo no aparelho. A concessão
SAF e as seleções foram feitas pelo usuário; a UI recebeu apenas o token de sessão.

Chrome → Android: inspeção, verificação, dois consentimentos e execução por DOM/CDP
na WebView real. Firefox → Android: o usuário executou seleção, inspeção, verificação,
consentimentos, restauração e rolagem por toque, relatando “Concluído; capas e histórico
visíveis”. A comparação posterior foi somente leitura via CDP. Ambos usaram SQLite,
SAF e leitura das capas nativos; não são doubles de providers.

Destinos diferentes: `4a228eaf-fb71-4940-bf46-7eccf8b851e8` e `e09c7c23-af64-4830-b535-3a8ec4e23f69`. O segundo foi criado com novo UUID;
o primeiro permanece preservado. Não se limpou biblioteca ocupada para repetir.

## 12. Android → Android

Não executado pela mesma lacuna do exportador de origem. Restaurar ZIP Web em dois
alvos Android não foi contado como ciclo Android → Android.

## 13. Web → Web/PWA

Chrome/Firefox restauraram mutuamente os ZIPs reais e os próprios ZIPs em namespaces
novos, verificando todos os campos portáveis e arquivos. Chrome ainda restaurou
separadamente as seleções apenas e-book e apenas áudio.

Na PWA instalada, a seleção foi DataTransfer no input real, sem prova do diálogo do
sistema. O modo standalone foi confirmado; fechar/reabrir janela, recovery duas vezes
e reload offline mantiveram snapshot e comparação equivalent. Perfil sintético próprio,
sem instalação no perfil pessoal. Chrome desktop usou CDP no input de arquivo;
Firefox usou DataTransfer. A seleção por automação não foi chamada de diálogo nativo.

## 14. Verificação de arquivos

O destino WebExportDestination usa Worker, revalidação do snapshot, finalização,
readback CRC/SHA e recibo por payload. JVM abriu os novos ZIPs Chrome/Firefox com
CRC/SHA e inspector Kotlin. Os executores verificaram staging e bytes persistidos;
a conferência somente leitura verificou novamente arquivos e recibo atômico.

O observador semântico reutiliza essa conferência: só registra readback verified
quando a conferência integral e a disponibilidade daquele arquivo passam. Decodifica
as capas com Image.decode, revogando URLs temporárias. Não implementa outro inspector,
novo validador bibliográfico ou novo modelo persistido.

## 15. Comparação bibliográfica

`semantic.ts` mantém todos os campos bibliográficos, posse, modalidades, status,
notas, datas, empréstimos, observações e UUID; remove ID numérico e path físico da capa,
substituído pela associação ao UUID e evidência dos bytes. Modalidades são comparadas
como conjunto ordenado. Anexos resolvem slots por UUID/tipo; posições e sessões resolvem
suas referências remapeadas; progressos são comparados dentro da sessão correspondente.
Referências de armazenamento e MIME dependente do provider não entram na equivalência;
tipo e formato portáveis, nome, tamanho, checksum e datas entram.

Estados: equivalent, divergent, unavailable, partial, failed. Falta de readback ou
capa sem decode nunca aprova o ciclo. Os dois ciclos Android e os ciclos de navegador
registraram **zero diferenças**, preservando os IDs locais após recovery. Nos testes
unitários alterações de posse/status/modalidades/nota/empréstimo/data, capa, mídia,
posição e progresso são detectadas; o catálogo de entrada não é alterado pelo comparador.

## 16. Capas

Três PNGs distintos associados aos UUIDs, com readback/SHA e decode 64×96 em Chrome,
Firefox, PWA e Android. No aparelho: 392 px de viewport/392 px de scrollWidth, três
capas decodificadas e foco no status após a execução automatizada. Capas persistiram
após encerramento do processo e reabertura. Sem download remoto ou cópia nova para
visualização. Os hashes completos estão no manifesto de homologação.

## 17. Anexos

| Livro | Formato | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| 1 | EPUB | 1281 | `d950388261f5d44c88b26edf823a06b18cf5f48bfc542662f3937858f40d412b` |
| 1 | MP3 | 41700 | `ece91d3408254afd113f60893476145db69960b6ea2dd0898a930ee4dd413906` |
| 2 | PDF | 131743 | `854ba771a36a3d445f3fda71b86d8ba6b344ca49444f1b494c11fd48d5863378` |

Os bytes coincidiram entre origem e destinos. Isso comprova associação, estrutura,
tamanho e integridade; não homologa leitura EPUB/PDF nem reprodução MP3. Nenhum
leitor/player ou sessão foi iniciado para conferir arquivos.

## 18. ReaderPosition

Três posições: EPUB CFI, página PDF e segundos de áudio, remapeadas ao anexo correto.
Na seleção apenas e-books foram preservadas duas; apenas áudio, uma. Omissão não
inventou posição ou mídia. Valores e datas fazem parte da comparação.

## 19. ReadingSession

Três sessões por origem, active/completed/abandoned, com datas de início, conclusão,
abandono e atualização. Sessões são vinculadas ao UUID do livro, não ao ID numérico
original. Permanecem três em todas as seleções v2, sem iniciar acompanhamento novo.

## 20. ReadingProgress

Três registros com unidade, valor atual, total, origem e data preservados e associados
à sessão correspondente após remapeamento. Presença de mídia não recalcula progresso
nem altera status de leitura.

## 21. Reabertura

Chrome/Firefox: reload com fonte/consentimento revogados e mesmo domínio persistido.
PWA: janela standalone fechada/reaberta e reload offline com mesmo snapshot.
Android: `am force-stop` somente restoretest após conclusão, lançamento novo e
conferência verified. A seleção/autorizações efêmeras não foram reconstituídas.
Isso não é ensaio de morte de processo durante commit.

## 22. Recovery

Duas repetições após reabrir em cada ciclo positivo. Inventário e mapas de identidades
iguais antes/depois; operações RECONCILED. Não houve replay de importação.
A conservação de identidades e catálogo foi conferida; não se instrumentou um contador
nativo independente de chamadas de cópia/INSERT em todos os ciclos físicos.

Matriz Web do executor (fixture codec, separada do ciclo do coordenador): falha
injetada após arquivos, domínio vazio e recovery INTERRUPTED sem importação; falha
after-commit, domínio confirmado e recovery RECONCILED; repetição sem duplicações.
Perda de checkpoint e ausência de recibo no journal também permanecem nas regressões
unitárias existentes. Esses ensaios **não substituem interrupção física durante cada
checkpoint da UI Android**.

## 23. Concorrência

A matriz real IndexedDB/OPFS passou alteração concorrente em before-commit, bloqueando
o commit e preservando o livro externo sintético. Suítes existentes cobrem plano
obsoleto, destino ocupado, locks e autorizações efêmeras. O ciclo físico Android
com writer concorrente não foi executado nesta sessão; não se extrapola a prova Web.

## 24. Cancelamento

Android por toque: selecionar ZIP e pressionar Voltar no SAF resultou em phase
cancelled, controles liberados e inventário ainda equivalent. O usuário confirmou
“Cancelamento exibido; tela utilizável”. Não houve sucesso falso.

Cancelamento pré-commit com domínio vazio passou na matriz Web do executor; cancelamento
pré/tardio e inspeção cancelada passaram nas regressões existentes. Cancelamento
Android durante cópia e interrupção antes/depois do commit ainda exigem ensaio físico
específico. Cancelar o seletor não foi chamado de cancelamento de staging.

## 25. UNKNOWN_SPACE

Nos dois destinos Android o espaço SAF permaneceu desconhecido. Na prova automatizada,
somente consentimento normal manteve execução desabilitada; o checkbox adicional
habilitou a tentativa sintética limitada. Cache mínimo, limites 8 MiB/16 arquivos,
marcador e isolamento nativos permaneceram ativos. O resultado positivo pequeno não
comprova espaço garantido, disco cheio ou comportamento de outros providers.
Web continua bloqueando UNKNOWN_SPACE.

## 26. Interface Android

Nova interface 4.3C exercitada fisicamente: concessão de pasta, escolha de arquivo,
retorno SAF, inspeção preliminar/integral, plano, consentimento separado, execução,
conferência, capas, histórico, rolagem, fechamento/reabertura e recovery. O segundo
ciclo teve interação por toque do usuário. O primeiro e os recoveries usaram DOM/CDP
sobre WebView real; essa automação não foi apresentada como ergonomia por toque.

## 27. Acessibilidade

Confirmados largura sem overflow no aparelho, foco pós-execução e retorno cancelado
utilizável; controles por toque e rolagem conferidos pelo usuário. Labels/ARIA, Space,
foco e zoom CSS permanecem cobertos pela 4.3C/regressões.
**Não executados:** TalkBack/Orca, zoom nativo 200%, texto ampliado Android, teclado
virtual e uma auditoria completa de contraste. DOM/ARIA não foi apresentado como
prova de leitor de tela. Nenhuma preferência global do aparelho foi alterada.

## 28. Seis idiomas

pt-BR/en-US/es-ES/fr-FR/de-DE/it-IT exercitados no aparelho via seletor DOM, com
mudança de document.lang; tradução completa continua coberta por teste. Isso não
é revisão linguística humana nem homologação de todas as mensagens por leitor de tela.

## 29. Testes automatizados e reprodução

Arquivos novos: `src/dev/backupCycle/{reference,main,semantic,inspection}.ts`,
`diagnostics/backup-cycle.html`, `vite.backup-cycle-dev.config.ts`,
`scripts/lib/restoreValidationCdp.mjs`, `scripts/export_backup_cycle_chrome.mjs`,
`scripts/validate_backup_cycle_{chrome,firefox}.mjs`, teste semântico, manifesto e este relatório.
Os entrypoints DEV Web/Android ganharam observador somente leitura. O runner PWA
aceita `--cycle-export=chrome-both` com arquivo sintético limitado e SHA exigido.

Comandos usados (builds fora do repositório, sem cap sync):

```sh
npm test
npm run lint
node_modules/.bin/vite build --outDir /tmp/minhaestante-44a-public-final --emptyOutDir
node_modules/.bin/vite build --config vite.backup-cycle-dev.config.ts --outDir /tmp/minhaestante-44a-cycle-final --emptyOutDir
node_modules/.bin/vite build --config vite.backup-restore-android-dev.config.ts --outDir /tmp/minhaestante-44a-android-final --emptyOutDir
```

Com servidor loopback, Chrome/perfil exclusivo e página backup-cycle pronta:

```sh
node scripts/export_backup_cycle_chrome.mjs 9471
node --import tsx scripts/validate_backup_cycle_chrome.mjs 9471 chrome-both
node --import tsx scripts/validate_backup_cycle_chrome.mjs 9471 chrome-ebook
node --import tsx scripts/validate_backup_cycle_chrome.mjs 9471 chrome-audio
node --import tsx scripts/validate_backup_cycle_firefox.mjs 9472
node --import tsx scripts/validate_backup_cycle_chrome.mjs 9471 firefox-both
node --import tsx scripts/validate_installed_pwa.mjs http://127.0.0.1:3427 --backup-restore-execution --restore-ui --cycle-export=chrome-both --once
```

Cada restauração cria UUID novo; não repetir removendo armazenamento. O runner de
exportação produz ZIPs novos e atualiza seus relatórios /tmp; arquivar a evidência
anterior se necessário. Não reutilizar relatórios de um ZIP anterior para comparar
outra geração. Os snapshots sintéticos desta sessão constam no manifesto textual.

JVM: `:app:testDebugUnitTest --rerun-tasks --offline --no-daemon`, com
BACKUP_RESTORE_FIXTURE_ROOT=/tmp/minhaestante-4-3a-43c-validation e
BACKUP_EXPORT_ARTIFACT_ROOT=/tmp/minhaestante-4-2b-44a-validation explicitamente
sintéticos. O primeiro contém fixtures codec; o segundo recebeu os ZIPs novos do
coordenador real nomeados pelo backupId. Resultados XML somam 98/0/0/0.
O runner instrumentado preexistente foi chamado diretamente por `am instrument -w`,
sem connectedAndroidTest, instalação de outro runner ou rotina que desinstale o app.

## 30. Testes físicos e evidências

Três instrumentados reais no runner já instalado: preparo/reabertura/esquema, rollback
de domínio+recibo e rejeição de esquema divergente sem reparo, mais identidade do
package (duas funções de banco e uma de identidade). Rodaram contra o APK restoretest
atual; não foram apresentados como nova suíte instrumentada da interface.
Os ciclos completos da UI usam o plugin Capacitor SQLite, SAF e arquivos reais.

Evidências locais: `/tmp/minhaestante-44a-exports/*-restore.json`, arquivos
`*-pwa-{installed,reopened-recovery,offline}.json`, logs
`/tmp/minhaestante-44a-{final-vitest,jvm,instrumented,ts-final,public-final,cycle-final,android-final,pwa}.log`.
Inventários não contêm tokens/URIs físicos. Os destinos permanecem no aparelho;
o cancelamento final deixou a UI utilizável, sem apagar a biblioteca restaurada.

## 31. Limites

Sem exportação externa pelo seletor nesta sessão; Firefox usou destino interno de
teste. Sem origem Android real isolada, Safari, Web/PWA móvel, outros providers,
>4 GiB, ZIP64 grande, disco cheio, revogação SAF, leitor/player ou limpeza de staging.
Os ensaios de robustez aprofundada pertencem à 4.4B e não foram implementados aqui.

## 32. Regressões e correções

Nenhum defeito novo de domínio/SQL/executor foi demonstrado nos ciclos positivos;
nenhuma regra de negócio foi alterada. Foram corrigidos apenas erros de preparação
do novo harness durante seu desenvolvimento (tipagem de referências/Blob, entrada
async compatível com o target do build e dado de teste de nota). Os runners finais
passaram. Não se alterou o contador para fazer o histórico 34 coincidir.

O ZIP v1 sem categorias foi aberto com CRC, confirmando três livros/três capas e
ausência de reading/media. No navegador, a interface v2 o bloqueou sem executar o
importador legado. A regressão de restauração/importação/exportação v1 permaneceu
na suíte automatizada; não se executou replace/merge legado sobre catálogo existente.

## 33. Segurança

Aplicação principal manteve UID/versão/dataDir/lastUpdateTime; DEV permaneceu ausente.
Somente restoretest foi instalado/atualizado mediante autorização explícita. Sem
acesso a dados privados de outros aplicativos, backups pessoais, reset, exclusão,
reinstalação, migração, commit/push/release ou alteração de assinatura de produção.
Nenhum root, permissão privilegiada de injeção ou concessão ampla de armazenamento.
SAF concedido manualmente somente à pasta sintética.

Build público auditado por arquivos, strings de diagnóstico e precache: sem os
entrypoints, observadores, fixtures, Worker ou executor DEV de restauração/ciclo.
Não houve rota pública de transferência. O servidor local expôs somente assets
compilados e a fixture Kotlin explicitamente sintética, com guardas de host/origem.
Namespaces, arquivos e perfis anteriores foram preservados.

## 34. Pendências classificadas

- **Bloqueio funcional:** composição segura da origem Android com exportador 4.2B;
  consequentemente faltam Android → Chrome/Firefox/PWA e Android → Android.
- **Entrega externa:** executar seletor real, fechamento/reabertura/readback de ZIP
  Web externo. OPFS interno não atende esse critério de homologação externa.
- **Interface/experiência:** leitor de tela, zoom nativo, texto ampliado, teclado e
  ergonomia adicional; a prova por toque cobre o fluxo positivo e retorno SAF.
- **Robustez física:** cancelamento durante cópia, staging sem commit, checkpoint
  pós-commit pendente, writer concorrente e interrupção controlada no Android.
- **Plataforma/produção:** providers, quota/disco cheio, limites maiores, Safari,
  móvel, recibos/migração pública, retenção de staging, privacidade histórica.

## 35. Critérios de homologação

Aprovados no escopo observado: ZIP v2 do coordenador Web real; transferência com
SHA preservado; destinos novos vazios; remapeamento correto; metadados/posse/modalidades/
status/arquivos/histórico equivalentes; capas decodificadas; RECONCILED e verified;
reabertura e recovery; fluxo por toque e cancelamento SAF; regressões e isolamento.

**Não aprovados integralmente:** bidirecionalidade Android ↔ Web, geração Android
isolada real, entrega externa Web exigida, matriz física de cancelamento/interrupção/
concorrência e acessibilidade manual restante. Leitura de ZIP Kotlin não foi promovida
a exportação Android real; controle DOM não foi promovido a leitor de tela.

## 36. Preparação para a Fase 4.4B

**NO-GO para 4.4B como continuação de uma 4.4A homologada.** Há evidência funcional
nova e reproduzível de Web → Android e Web ↔ Web/PWA, mas falta a origem Android
real isolada e a entrega externa exigida. A próxima ação de 4.4A deve resolver essa
composição sem relaxar gates e completar os ciclos bloqueados, além dos ensaios
físicos essenciais pendentes. Nenhuma funcionalidade de 4.4B foi implementada.
A aceitação parcial desta sessão não autoriza publicação.

## 37. Adendo 4.4A.1 — 06/11/2026

O [relatório da retomada](MINHAESTANTE_4_4A1_ANDROID_SYNTHETIC_EXPORT.md) complementa
a composição Android local sem substituir os resultados históricos acima. Há
subclasse diagnóstica restoretest que reutiliza coordenador/motor 4.2B, valida
identidade nativa de catálogo/SQLite/SAF, vínculos/journals e sessão com lease.
O gate original DEV permanece restrito; pacotes de produção/DEV não são origens
sintéticas. Journals estrangeiros, links de owner/journal e troca de revisão são
recusados. Expiração permite somente limpeza operacional autenticada, sem excluir
arquivos nem autorizar novas leituras/escritas.

Nesta retomada: 1.107 Vitest/49 arquivos, 112 JVM sem falhas/erros/skips, TypeScript,
builds público/ciclo/Android DEV e compilação Kotlin/Java aprovados; fontes dos
instrumentados compiladas, **zero instrumentados executados**. ADB sem aparelhos.
Sem APK/AAB, instalação, cap sync, migração, exclusão, commit, push ou release.

Chrome ↔ Firefox e Chrome → PWA instalada foram repetidos com ZIPs novos do
coordenador, equivalência, capas, reabertura/recovery e offline na PWA. O seletor
nativo externo de Chrome/PWA retornou recibos verificados após close/readback/CRC/SHA;
a interação final com o diálogo não foi observada independentemente. Firefox
continua com OPFS interno, e Chrome Android externo segue sem novo ensaio.

**NO-GO para 4.4B mantido:** a composição compila, mas não gerou ZIP Android real
nesta sessão. Faltam SAF físico, prova A/B nativa, restauração → exportação Android
e Android → Chrome/Firefox/PWA/Android, além da robustez física já registrada.
As linhas Web → Android anteriores permanecem evidências históricas da 4.4A.

## 38. Homologação física 4.4A.1 — 06/11/2026

A lacuna de origem Android real foi fechada na
[Fase 4.4A.1](MINHAESTANTE_4_4A1_ANDROID_SYNTHETIC_EXPORT.md). Três ZIPs Android reais
foram gerados pelo coordenador/pipeline 4.2B, com SAF externo, close/readback/CRC/SHA
e revalidação da origem. A → Chrome/Firefox/PWA instalada/Android C vazio e Web →
Android A → Web passaram com equivalência, capas decodificadas, histórico,
reabertura e recovery repetido. A/B próprios e rejeições cruzadas foram físicos.

A coexistência SQLite tinha um defeito demonstrado: abrir A fechava a conexão C.
A correção compartilha o registro SDK e serializa seu ciclo de vida. Regressões
finais: 1.109 Vitest/50 arquivos, 112 JVM sem falhas/erros/skips, quatro instrumentados
repetidos, 27 probes de isolamento, nove checks de cancelamento e doze de expiração
real. A janela diagnóstica apenas mantém a tela acordada quando visível.

**GO PARA A FASE 4.4B**, sem implementação da 4.4B ou autorização de publicação.
A/D continuam como fixtures negativas protegidas: A tem export-journal selecting
após perda de contexto, bloqueando nova exportação com RECOVERY_REQUIRED, sem lease
preso; D mantém restauração CANCELLED, zero recibos/COMMIT e recovery sem replay.
Nenhum journal/SQLite/staging foi editado/apagado para remover esses bloqueios.
A biblioteca A permanece equivalente e com SHA SQLite inalterado. Revisão explícita
de exportação abandonada, interrupções em bytes, ENOSPC/revogação e outros providers
continuam como robustez posterior. Histórico sem aparelho e resultados anteriores
foram preservados. Dados pessoais e produção não foram acessados.
