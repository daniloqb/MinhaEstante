# Fase 5.0A — interface de backup e restauração

Estado em 13/11/2026: implementação e regressões automatizadas concluídas; APK DEV
atualizado com autorização. Ciclo v2 pelas novas telas validado no Android físico,
incluindo ativação, reabertura e retorno a D49. O ciclo v1 também foi exercitado,
mas a comparação encontrou renovação de `dataAtualizacao` pelo importador legado;
essa pendência impede declarar equivalência integral v1. As ressalvas históricas
da 4.9 permanecem. Compilação e simulação não são apresentadas como prova física.

## Interface e composição

Configurações apresenta uma seção **Backup e restauração**, com duas ações iniciais:
**Fazer backup** e **Restaurar backup**. Cada ação abre seu próprio fluxo. A seção
secundária **Minhas bibliotecas** fica recolhida; lista atualizada ao abrir, nomes
amigáveis numerados, livros, data conhecida e indicação da ativa. UUIDs, hashes,
URIs e estados internos não são títulos nem instruções do caminho principal.

A identidade visual usa PaperCard, paleta de madeira, botões e espaçamento existentes.
Controles novos têm alvo mínimo de 44 px; confirmações de ativação usam dialog modal,
foco inicial conservador, restauração de foco e bloqueio de recarga existente.
Estados têm aria-busy/status/live, progresso indeterminado sem totais confiáveis e
traduções em português, inglês, espanhol, francês, alemão e italiano.

Componentes principais:

- `SettingsBackupScreen` integra `BackupSettingsSection`; demais preferências e
  confirmações legadas foram preservadas. Gerenciamento destrutivo fica fora da seção.
- `BackupExportSection` é apresentação compartilhada, com serviços injetados; serve
  também o público v1, sem importar o executor digital em runtime.
- `ActiveLibraryBackupSection` usa a pequena composição `settings/source.ts`, que
  captura a biblioteca selecionada, escolhe a origem existente e recusa divergência
  sem fallback para outra biblioteca.
- `BackupRestoreSection` compõe os serviços Android existentes;
  `BackupRestoreFlow` apresenta seleção, prévia, confirmação, execução e resultado.
- `LibraryActivationSection` reutiliza list/preview/activate da 4.8, tanto na seção
  secundária quanto nas ações do resultado da restauração.

O controlador/modelo de apresentação da restauração foram movidos de `src/dev` para
`backupV2/settings`; os imports antigos são reexports do mesmo código. As mensagens
existentes também são compartilhadas. Não existe segundo planner/executor, outro
banco, formato, journal, mecanismo de ativação ou fixture no produto.

## Fazer backup

As duas opções de mídia são independentes e começam desmarcadas. Sem seleção, usa
`BackupService.exportZipBackup` e delivery legado. Com alguma seleção, usa
`BackupV2ExportCoordinator`, snapshot, writer streaming, manifesto, CRC/SHA, journal,
fechamento e readback existentes. Categoria sem anexo não muda a rota para v1.

A preparação não gera outro ZIP para prévia. O snapshot confere livros/capas/mídias;
a escolha de destino continua em botão próprio, preservando a ativação de usuário
necessária ao seletor Web e ao SAF. Prévia preparada bloqueia alternância de fluxo
até salvar ou descartar. Cancelamento só aparece nas etapas suportadas.

O resumo inicial usa livros do catálogo selecionado e, quando a consulta do snapshot
está disponível, contagens reais de anexos. Capas são rotuladas **referências locais**;
essa contagem não promete readback dos bytes. A preparação informa as capas realmente
elegíveis. Não se deduz anexo de modalidade ou posse.

Resultado v2 só anuncia **Backup concluído / integridade verificada** após o recibo
verificado do coordenador. Resultado fechado sem confirmação e operação inconclusiva
têm mensagens diferentes. Nome disponível, data, livros, categorias e tamanho são
mostrados; SHA fica recolhido. V1 anuncia **Arquivo criado**, informando que a entrega
solicitada não comprova persistência/verificação externa. O delivery legado booleano
não distingue adequadamente cancelamento de todas as formas de entrega; a UI não
inventa essa distinção nem anuncia integridade v2.

## Restaurar backup

O seletor e inspector existentes classificam v1/v2 automaticamente. Selecionar não
executa. A prévia preliminar é identificada como ainda não verificada. Mostra livros,
capas, mídias incluídas, omissões e histórico disponível, sem apresentar hashes/IDs.

Para v2, **Verificar backup e preparar biblioteca** usa o SAF/configuração existente,
cria um destino isolado vazio e executa a análise completa do planner. Só depois
aparece a confirmação de **Restaurar biblioteca**. Espaço desconhecido exige também
o consentimento limitado existente; falta de espaço e limites não são contornados.
O executor/recibos reais fornecem progresso e o resultado conferido. Sucesso exige
`RECONCILED` e inspeção integral do destino `verified`.

V1 identificado tem prévia pelo validador legado e confirmação explícita de novo
destino. Usa o importador existente com repositório vazio e namespace de capas
próprio; não limpa nem substitui a biblioteca ativa. Conclusão registra o sucesso
legado nativo e não recebe alegação de integridade v2. O importador legado recusa
agora manifestos digitais ou de versão desconhecida, inclusive manifestos com campos
legados acrescentados; isso também protege a rota pública separada.

Depois de restaurar: **Visualizar biblioteca** verifica e consulta sem ativar;
**Usar esta biblioteca** verifica, mostra nome e confirmação, chama o serviço da
4.8 e recarrega os repositórios pelo bootstrap existente. Livros/capas/anexos e
contagens do histórico são consultáveis sem iniciar leitura. **Voltar à biblioteca
anterior** passa pela mesma prévia/confirmação. A original tem prévia conservadora
de resumo; não é inicializada/migrada só para visualizar sua lista de livros.

Ao reabrir Configurações, destino anterior só é retomado para recuperação quando
há operação realmente não reconciliada. Um destino concluído não vira destino de
nova importação. Seus livros permanecem em Minhas bibliotecas. Estado salvo que não
pode ser consultado não provoca fallback silencioso para outro target.

## Erros e revisão

Arquivo inválido, incompatível, inacessível, falta de espaço e pendência têm mensagens
compreensíveis. A interface não exibe mensagens brutas de provedor/SQL. Cancelamento
de seleção/verificação não é confundido com conclusão; execução interrompida informa
possível retenção de arquivos no novo destino. Não promete apagar parciais.

Pendências usam o recovery/review existentes sob **Revisar operação pendente**.
Detalhes técnicos ficam dentro dessa revisão. Nenhum journal, documento externo,
staging ou anexo é removido para liberar controles. Ativação continua sujeita a
ownership, revisão, seleção/generation e LibraryOperationFence.

## Capacidades, variantes e limites reais

| Variante/caminho | Capacidade conectada e limite |
| --- | --- |
| Público Android/Web/PWA | Exportação v1 e restauração legada separada/protegida. Opções digitais indisponíveis. Sem executor isolado ou ativação digital. |
| Android DEV normal `com.booknookapp.dev` | Exportação v2 mediante capability real; restauração isolada mediante capability nativa e ativação mediante plugin existente. Gates de build, package, marker, dataDir, ownership e leases preservados. |
| Exportação v2 da original Android DEV | Streaming existente; até 101 MiB de conteúdo, incluindo manifesto, com outros limites de JSON/capa da preparação. Não é o teto de 8 MiB do destino isolado. |
| Exportação v2 de catálogo restaurado DEV | Mesmos coordenador/writer; preparação até 8 MiB de conteúdo, incluindo manifesto, máximo de 16 entradas ZIP na política nativa, incluindo manifesto/JSONs. |
| Restauração v2 Android DEV | ZIP e soma descompactada até 8 MiB; máximo de 16 entradas ZIP não diretórios, incluindo manifesto/JSONs. Conferência nativa requer também 32 MiB privados disponíveis. |
| Inspeção Android DEV, inclusive fonte v1 | Tetos existentes de 104 MiB ZIP/101 MiB descompactados, 1 MiB JSON e 2 MiB por capa. Inspeção não autoriza a execução v2 acima de 8 MiB. |
| V1 isolado Android DEV | Importador legado em repositório vazio após inspeção; não passa pela autorização v2 de 8 MiB/16 entradas. Usa JSZip/delivery legados em memória, sem promessa para arquivos grandes. |
| Web DEV digital | Exportador existente até 129 MiB de conteúdo, conforme suporte real do navegador. Sem composição normal de restauração isolada/ativação Web nesta entrega. |
| `restoreDebug` / `.restoretest` | Variante diagnóstica existente; não usada para apresentar o produto, nem tratada como homologação distribuível. |

A nova apresentação recebe portas/capacidades das composições existentes. Os imports
DEV continuam condicionados nos gates; o público não inclui LibraryActivation,
SyntheticBackupExport, BackupRestoreExecution ou o inspector nativo experimental.
Nenhum applicationId, versão, assinatura, permissão ou source set nativo foi alterado.

Para disponibilização normal faltam implementações nativas não diagnósticas dos
contratos de origem/destino/registro/ativação, preservando provas de identidade e
isolamento; composição de homologação normal autorizada; ampliação validada dos
limites de restauração e exportação de restauradas; e evolução do delivery v1 caso
se queira readback externo e cancelamento discriminados. O streaming Android já
existe, mas sua existência não remove quotas nem autoriza promover src/debug.

## Verificações desta entrega

- `npm test`: **55 arquivos, 1.155 testes aprovados**. Doze regressões novas de
  apresentação, roteamento, consentimento, limites de entradas e recuperação;
  expectativas visuais anteriores atualizadas para a nova organização.
- `npm run lint`: TypeScript aprovado.
- Build público Vite/PWA em `/tmp/minhaestante50a-public`: aprovado. Auditoria dos
  assets/precache sem módulos/markers nativos experimentais. Aviso de bundle grande
  já existente; não houve `cap sync`.
- Build DEV Vite/PWA e `compileDebugKotlin`/`compileDebugJavaWithJavac`, Gradle
  offline/Java 21: aprovados via `build_android_saf_debug.sh --compile-only`.
  Sem assemble/install nesta validação. Kotlin/SQL/esquema não foram alterados;
  suítes JVM históricas não foram repetidas.
- Chrome local, perfil temporário exclusivo: **23 verificações** dos componentes
  reais. V1 usa delivery simulado; v2 usa coordenador/codec reais com destino de
  memória sintético; restauração usa inspector/planner/executor existentes com
  armazenamento sintético. Inclusão só e-books/só áudio/ambos, cancelamento de
  destino, indisponibilidade, prévia preliminar, consentimento, conteúdo/recibo
  restaurados, foco, seis idiomas, largura 360 px e zoom 200% passaram.
  Esses testes não são SAF nem SQLite Android. Harness temporário fora do produto;
  não foi acrescentada página diagnóstica ao aplicativo.

Evidências locais: `/tmp/minhaestante50a-vitest.log`,
`/tmp/minhaestante50a-public-build.log`, `/tmp/minhaestante50a-android-compile.log`,
`/tmp/minhaestante50a-ui/checks.json` e captura visual sintética nesse diretório.

## Prova física e aceitação

O bundle desta Fase 5.0A foi instalado conforme a autorização específica registrada
abaixo. A prova anterior de D49 na 4.9 não substitui o roteiro das telas novas.
Ainda falta concluir o roteiro autorizado no aparelho: v1/v2 pelas
novas ações, seleção manual SAF, prévia/confirmação, restauração isolada, consulta,
ativação, reabertura e retorno à biblioteca sintética anterior com checkpoint.
Não se afirma preservação atual da B49/original DEV removidas manualmente na 4.9.
Não foram usadas bibliotecas pessoais como fixtures.

Nenhum commit, push, release, uninstall, limpeza, reset, merge da biblioteca ativa,
exclusão física ou atualização de produção integra esta entrega.


## Atualização DEV autorizada — 12/11/2026

O usuário autorizou “Autorizar APK DEV e validação sintética”. O script existente
`build_android_saf_debug.sh`, com `vite.app-dev.config.ts`, gerou somente DEV;
TypeScript, build Vite/PWA e `assembleDebug` passaram. Sem `cap sync`.

Auditoria comparada com o APK instalado: `com.booknookapp.dev`, `31 / 2.0-31`, mesmo
certificado SHA-256
`855a6a2bace93549c4d2436f61c1163c858200f00928da902d5b3c73c209135c`.
APK da 5.0A: **15.546.473 bytes**, SHA-256
`db4a1d24e886b7cbacbf40d29e9239c9dbed88eb7f787c7c96e6d69caaeec5c6`.
Entrada normal, marker DEV isolado, sem servidor externo nem payloads pessoais nos
assets. `adb install --no-streaming -r` retornou `Success` somente para DEV.

Antes da atualização, os 17 arquivos e sete valores SAF do checkpoint continuavam
idênticos. Após instalar, nenhum arquivo ausente ou alterado e nenhum valor SAF
anterior divergente. A captura real do SQLite/journal D49 antes/depois foi
**idêntica**, incluindo seleção ativa/anterior/geração, revisão, quatro livros,
quatro anexos, zero posições, uma sessão, um progresso e recibo SQLite da restauração.
O domínio também coincidiu com o checkpoint final da 4.9; nenhuma B49 foi recriada.

Pelas Configurações normais, a nova seção mostrou exatamente Fazer backup / Restaurar
backup, ambos os painéis inicialmente recolhidos e Minhas bibliotecas secundária.
Fazer backup mostrou quatro livros, uma referência local de capa e quatro anexos
cadastrados, dois de cada categoria. Ambas as opções estavam desmarcadas.

O botão Criar backup gerou v1 de **1.369 bytes**, quatro livros e uma capa. A tela
anunciou Arquivo criado / Entrega solicitada sem confirmação externa, e não anunciou
integridade verificada. Esse estado **não comprova salvamento SAF**. Foi solicitada
a seleção manual de destino/nome novo ao usuário; salvamento e conferência do arquivo
externo ainda não foram comprovados neste checkpoint. O DEV esteve em segundo plano
durante a preparação; não se repetiu a exportação para simular conclusão.

Evidências sintéticas/metadados em `/tmp/minhaestante50a-physical/`:
`apk-audit.json`, `initial-source-continuity.json`, `install-preservation.json`,
`before.json`, `after-install.json`, `d49-before-install.json`,
`d49-after-install.json`, `backup-v1-initial-ui.json` e `build-dev.log`.
A fase continua em validação física; não foi declarado sucesso do ciclo novo.


### Backup v1 externo conferido e v2 preparado

O usuário confirmou o salvamento v1. O arquivo estava numa subpasta de Download,
com o nome sugerido `MinhaEstante_Backup_2026-11-13.zip` (nome legado baseado em UTC).
Foi lida somente essa fonte sintética: **1.369 bytes**, SHA-256
`f47e2796ab47fbd55b468b9d8c18f5d909e001719a9f61093b482e7066022067`.
Python `zipfile` confirmou CRC de todas as entradas, versão 1, quatro UUIDs de D49,
títulos, posse, status e modalidades iguais ao SQLite fonte. A única capa conservou
SHA-256 `ec01294a6fdbd9e1cdda8ba0b8776decfb40a42c14450b56b63994145522ead8`.
Nenhum arquivo digital entrou nesse ZIP. Essa conferência independente comprova o
arquivo salvo; não muda a capacidade limitada de confirmação do delivery legado.

Pela mesma seção normal, ambas as opções digitais foram marcadas. A preparação v2
aceitou os quatro livros/UUIDs atuais e mostrou uma capa, dois e-books, dois áudios,
zero omissões e **90.672 bytes** de entrada. Não foi gerado outro ZIP para prévia.
Operação `backup-c41de784-1cbb-4430-98f0-8d273b0ed74b`. O botão de salvar solicitou
SAF; o salvamento/verificação desse v2 ainda dependia da interação manual neste
checkpoint. A preparação suspensa em segundo plano continuou ao trazer DEV à frente;
não foi repetida nem houve renovação artificial de lease.

Evidências novas: `D49-v1.zip`, `v1-external-verification.json`, `v2-prepared.json`
e capturas de UI, exclusivamente sintéticas em `/tmp/minhaestante50a-physical/`.

### Retomada — 13/11/2026: regressões aprovadas, acesso USB pendente

Conferidos branch `feature/posse-independente`, instruções, implementação e alterações
locais anteriores. O ponto de continuidade é o salvamento/verificação v2 acima;
não foi iniciada outra fase nem modificada a implementação.

O comando `adb devices`, executado fora da restrição de rede do sandbox, detectou
o aparelho com **`no permissions (missing udev rules)`**. Não foi possível consultar
pacote, WebView, SQLite, seleção ativa, journals ou documentos SAF. Portanto, esta
retomada não confirma se o salvamento v2 terminou nem reafirma o estado atual de D49.
O acesso USB precisa ser restabelecido no computador para continuar a prova física.
Os diretórios históricos `/tmp/minhaestante50a-physical/` e
`/tmp/minhaestante50a-ui/` não estão disponíveis neste ambiente; as evidências novas
abaixo são independentes e não substituem os checkpoints físicos anteriores.

Verificações efetivamente repetidas nesta retomada:

- `npm test`: **55 arquivos, 1.155 testes aprovados**.
- `npm run lint`: TypeScript aprovado.
- Builds Vite/PWA público e `vite.app-dev.config.ts` aprovados, respectivamente em
  `/tmp/minhaestante-continue-public/` e `/tmp/minhaestante-continue-dev/`. Permanecem
  os avisos de bundle grande e de import estático/dinâmico do serviço de banco.
  Não foi executado `npm run build` nem `cap sync`.
- Auditoria dos assets públicos: ausentes os marcadores `LibraryActivation`,
  `SyntheticBackupExport`, `BackupRestoreExecution`, `NativeRestoreInspector` e
  `RestoredSafStorageProvider`.
- O teste integrado de catálogo mutável gerou novamente o ZIP **sintético** de
  três livros, uma capa e quatro mídias, com restauração `RECONCILED` em SQLite
  desktop e arquivos simulados. Python `zipfile` confirmou CRC das oito entradas
  e tamanho/SHA-256 dos sete payloads do manifesto. Não é prova de SAF/SQLite Android.

Logs dos builds: `/tmp/minhaestante-continue-public-build.log` e
`/tmp/minhaestante-continue-dev-build.log`. Auditoria e conferência independente:
`/tmp/minhaestante-continue-verification.json`. O ZIP sintético está em
`/tmp/minhaestante49-automated/B-current-v2.zip`, com **90.146 bytes** e SHA-256
`fa27de428c75c3ab5e1282528c22c7b0df622f5b41518699f8b1640e83d540e4`.

Após restabelecer o acesso, consultar primeiro o estado real do journal da operação
`backup-c41de784-1cbb-4430-98f0-8d273b0ed74b` e o destino salvo. Não reutilizar uma
sessão expirada nem repetir exportação para presumir conclusão; qualquer pendência
deve seguir a revisão existente. Depois, retomar a conferência externa e o roteiro
das novas telas: restauração em destino novo vazio, consulta, ativação, reabertura e
retorno à biblioteca sintética anterior, com checkpoints de preservação. A prova de
restauração v1 pelas novas telas também permanece pendente conforme a aceitação acima.

Nesta retomada somente este relatório foi alterado. Não houve geração/instalação
de APK/AAB, alteração de versão/assinatura, teste nativo novo, mudança de permissões
do computador/aparelho, limpeza de dados, commit ou push. A Fase 5.0A permanece em
validação física.

### USB restabelecido — 13/11/2026: backup v2 externo conferido

Após o usuário informar a liberação, o ADB retornou `device`. O pacote DEV instalado
conserva versão `31 / 2.0-31`, atualização de 12/11 e SHA-256
`db4a1d24e886b7cbacbf40d29e9239c9dbed88eb7f787c7c96e6d69caaeec5c6`.
Não foi necessário gerar ou instalar outro APK.

O checkpoint inicial desta retomada encontrou 18 arquivos privados preexistentes.
A seleção durável permanece D49 ativa, `previous: original`, geração 1. Uma cópia
somente leitura do SQLite sintético confirmou quatro livros, quatro anexos, zero
posições, uma sessão, um progresso e um recibo de commit. O banco original recebeu
somente registro de hash; seu conteúdo não foi usado como fixture.

O journal nativo da operação `backup-c41de784-1cbb-4430-98f0-8d273b0ed74b` está em
**`completed`**, com `verificationReceipt`. O ZIP salvo foi localizado em
`Download/MinhaEstante-D49-81f1f04a/MinhaEstante_Backup_v2_backup-c41de784-1cbb-4430-98f0-8d273b0ed74b.zip`:
**5.358 bytes**, SHA-256
`b423d8aeb5c269471926c72d94aa9fafdb500f9de0ed158b85a9b176ffe1c8b0`.
Tamanho e hash coincidem com o recibo nativo. Python `zipfile` confirmou CRC das
oito entradas e tamanho/SHA-256 dos sete payloads: quatro livros, uma capa, dois
e-books, dois áudios, zero omissões, zero posições, uma sessão e um progresso.
Não houve repetição de exportação nem reaproveitamento de autorização expirada.

O inspector e os repositórios existentes, aplicados ao ZIP e à cópia somente leitura
do SQLite Android, também confirmaram os campos/UUIDs/posse/modalidades/status,
metadados das mídias e histórico. `compareInventories` retornou `semanticMatch: true`,
sem diferenças; seu status foi **`partial`**, pois esse script desktop não decodificou
os pixels da capa nem realizou novo readback SAF da biblioteca. A conferência dos
bytes do ZIP e o recibo nativo acima são provas distintas dessas consultas de domínio.

O DEV foi aberto pela sua atividade normal e chegou a Configurações. O aparelho
está com tela bloqueada (`Dozing`, lockscreen presente) e a WebView está `hidden`;
consultas nativas da interface aguardam seu retorno ao primeiro plano. Foi solicitado
ao usuário desbloquear o celular e deixar o DEV aberto. Nenhum seletor SAF foi
contornado ou fonte injetada. O roteiro de restauração/consulta/ativação/reabertura/
retorno pelas novas telas continua pendente dessa interação.

Evidências sintéticas desta retomada em `/tmp/minhaestante50a-usb/`: `before.json`,
`before-summary.json`, `before-D49.sqlite`, `D49-v2.zip`,
`v2-independent-verification.json` e `source-domain-comparison.json`.
Somente este relatório foi alterado no repositório. As 1.155 regressões, TypeScript
e builds já aprovados nesta sessão não foram repetidos, pois não houve mudança
funcional. Sem instalação, alteração de versão/assinatura, limpeza, commit ou push.

### Ciclos pelas novas telas — 13/11/2026: v2 equivalente, ressalva v1

O usuário desbloqueou o aparelho e selecionou manualmente os dois ZIPs pelo SAF.
As ações seguintes usaram os controles normais das Configurações por automação
DOM/CDP na WebView DEV. Não foram injetados caminhos/URIs no seletor nem chamados
diretamente os métodos de execução/ativação. Capturas somente leitura do controlador,
bootstrap e SQLite complementaram a observação da interface.

**V2.** A seleção mostrou a prévia preliminar correta antes de criar destino ou
executar. **Verificar backup e preparar biblioteca** criou um catálogo novo vazio,
`432edcae-cab3-4890-a46b-e3c6d5fda5a4`, apresentado como Biblioteca restaurada 2.
A análise integral confirmou o SHA do ZIP externo já conferido; o único blocker
foi `UNKNOWN_SPACE`. Foram acionados os dois consentimentos normais, mantendo os
limites DEV de 8 MiB/16 entradas e a possibilidade declarada de retenção de parciais.

**Restaurar biblioteca** executou
`restore-28ea5410-a5a2-4790-8119-ff92d9c78721`, terminando em **`RECONCILED`**.
O runtime retornou **`verified`** para recibo, catálogo, arquivos e capas. Foram
restaurados quatro livros, uma capa, quatro anexos, zero posições, uma sessão e
um progresso. **Visualizar biblioteca** mostrou livros, formatos/tamanhos de mídia
e contagens de histórico; a capa decodificou em **96 × 128 pixels**. Não foi aberta
leitura/reprodução nem alterado status para obter essa consulta.

O comparador existente `semanticInventory` / `compareInventories` retornou
**`equivalent`, sem diferenças**, entre o domínio fonte D49 e o destino. A prova
de bytes usa o ZIP externo conferido, seus hashes coincidentes com os recibos da
restauração, o readback nativo `verified` e a capa decodificada no destino. Foram
comparados campos dos livros, UUIDs, posse, modalidades, status, datas, capa,
mídias e histórico, remapeando somente identidades/referências locais.

**Usar esta biblioteca** abriu o diálogo normal e ativou o destino; seleção
durável com D49 anterior e geração 2. Após `force-stop` somente DEV e reabertura,
bootstrap, revisão e SQLite do destino permaneceram **idênticos**. SHA-256 do
SQLite reaberto:
`e659d9c3a094eb38809b054f3e861b2b4b7695a943dcb16b1c284ce10118c0d0`.
**Minhas bibliotecas → Voltar à biblioteca anterior**, com prévia/confirmação,
retornou a D49 na geração 3. Não houve nova importação para testar persistência.

**V1.** O segundo seletor recebeu manualmente
`MinhaEstante_Backup_2026-11-13.zip`, com os mesmos 1.369 bytes e SHA histórico.
A prévia identificou quatro livros e uma capa, sem mídia/histórico digital,
explicando a ausência de integridade v2. Após a confirmação normal, o importador
legado restaurou em outro catálogo novo vazio,
`446dd494-ae21-4b49-a1a1-3cf767119b87`, apresentado como Biblioteca restaurada 3.
Não foi usado o destino v2 anterior nem a biblioteca ativa como destino.

A interface confirmou conclusão legada; a prévia nativa identificou
`legacy-checked`. A capa conservou o SHA
`ec01294a6fdbd9e1cdda8ba0b8776decfb40a42c14450b56b63994145522ead8`
e decodificou em 96 × 128 pixels. Ativação pelo diálogo normal passou na geração 4.
Após `force-stop` DEV e reabertura, seleção e SQLite legado persistiram; o banco
permaneceu binariamente idêntico, com SHA-256
`fa40322a8673453ae28bec6e73be898443f7824d6c5faaf5507cde47c7479ae2`.
O retorno normal a D49 passou na geração 5.

**Pendência encontrada no v1:** a comparação estrita retornou **`divergent`** em
`books`, exclusivamente no campo `dataAtualizacao` dos quatro livros. O caminho
`BackupService.restoreFromZip → BookRepository.bulkInsert → bookToInsertParams`
grava `now` nesse campo, substituindo a data exportada. Os demais campos dos livros,
inclusive UUIDs, `dataCadastro`, posse, status, modalidades, notas e empréstimos,
coincidiram, com remapeamento da referência local da capa. Não foi normalizada ou
ocultada a divergência para anunciar equivalência. O comportamento foi confirmado
no código legado e não foi modificado nesta tarefa de validação física.
Não há alegação de recibo/integridade v2 para o v1.

O próximo ajuste de preservação a avaliar é conservar `dataAtualizacao` na
restauração legada, com regressão de ida e volta e validação Android em outro
destino vazio. Os destinos desta prova devem ser retidos como evidência, sem
correção direta de seus registros, limpeza ou reimportação sobre eles.

**Preservação final.** D49 terminou ativa, com o destino v1 como anterior e geração 5.
Seu bootstrap confirmou integridade verificada. SQLite e journal de exportação
fonte D49 permaneceram idênticos ao checkpoint inicial desta retomada. Nenhum dos
18 arquivos privados preexistentes desapareceu: 14 conservaram seus hashes;
mudaram seleção de biblioteca, `profileInstalled`, preferência técnica WebView e
registro SAF global. O SQLite original DEV preservou seu hash. O destino v2 e seus
arquivos privados também permaneceram idênticos após o ensaio v1.

Antes do ciclo v2, o registro SAF global havia recebido somente hash do arquivo
inteiro; sua alteração impede afirmar continuidade individual de todos os valores
nesse intervalo. Para o ciclo v1 foi acrescentado checkpoint por valor: **os 11
valores anteriores permaneceram iguais e quatro valores novos foram adicionados**.
O retorno/readback nativo de D49 confirmou seus vínculos acessíveis, sem tratar isso
como substituto do checkpoint por valor ausente antes do v2.

Os dois ZIPs externos conservaram seus hashes finais. Produção permaneceu em
`31 / 2.0-31`, com atualização de 25/10; não foram lidos bancos pessoais da produção.
Não foi gerado/instalado APK, alterada versão/assinatura, executado `cap sync`,
apagado arquivo/journal/biblioteca ou feito commit/push nesta continuação.

Evidências em `/tmp/minhaestante50a-usb/`: `v2-selected-state.json`,
`v2-verified-state.json`, `v2-authorized-state.json`, `v2-restored-state.json`,
`v2-preview-ui.json`, `v2-preview.png`, `v2-semantic-readback.json`,
`v2-persistence.json`, `v2-returned-bootstrap.json`, `v1-restored-ui.json`,
`v1-restored-state.json`, `v1-preview-ui.json`, `v1-cover-verification.json`,
`v1-semantic.json`, `v1-persistence.json`, `final-bootstrap.json` e
`final-preservation.json`. Fixtures/cópias SQLite são exclusivamente sintéticas.

Somente este relatório foi alterado. As 1.155 regressões, TypeScript e builds
aprovados na retomada anterior continuam sendo resultados daquela execução; não
foram repetidos para esta alteração documental. Não houve novo teste JVM ou
instrumentado. Os ciclos descritos acima usaram SAF/SQLite no Android físico,
sem ampliar gates, limites ou autorização de publicação.
