# Fase 4.4B.1 — recuperação funcional de exportações DEV

## Problema e implementação

Uma perda de contexto deixou a operação histórica A em `selecting`; o gate
`RECOVERY_REQUIRED` funcionou, mas também impedia abrir uma sessão para revisão.
A revisão agora tem entrada própria no plugin `SyntheticBackupExport`, sem abrir
uma sessão de exportação nem depender do gate que ela precisa diagnosticar.

No painel existente de backup do **restoretest**, a área **Operações de exportação
pendentes** carrega ao escolher o catálogo. Exibe identificação abreviada, estado,
data (desconhecida nos journals antigos), destino conhecido/desconhecido,
integridade, bloqueio e decisões persistidas. Revisar, verificar, reconciliar e
encerrar chamam o runtime nativo. Somente ações autorizadas são apresentadas após
revisar a operação. Encerrar e reconciliar exigem confirmação explícita.

## Regras e segurança

- Reutiliza identidade nativa, catálogo somente leitura, leases compartilhados com
  restauração, `AndroidMetadataFiles`/AtomicFile, readback SHA e inspector ZIP.
  Não altera SQL, esquema, domínio bibliográfico ou formato do backup.
- Qualquer sessão, ownership ou lease ativo impede decisões. Não existe liberação
  por timeout. Journals novos registram contexto nativo e data; contexto antigo
  desconhecido permanece inconclusivo.
- `selecting` pode passar a `abandoned` somente com contexto anterior encerrado,
  origem/revisão válidas, ausência de destino, entradas e recibo, lease exclusivo,
  journal inalterado e confirmação explícita. A ausência de referência **não prova
  inexistência de documento externo**. A confirmação informa isso; nada é excluído
  e nenhum backup é declarado válido.
- Um destino retornado pelo SAF fica registrado privadamente antes das validações
  seguintes. Falha/expiração posterior não pode ocultar um documento conhecido.
- Exportações novas persistem recibo nativo com tamanho/SHA do ZIP, manifesto e
  entradas verificados. Recovery exige autorização persistida de leitura, relê
  somente o destino registrado, compara tamanho/SHA, CRC/SHA de todas as entradas e
  manifesto exato; revalida catálogo, ownership, vínculos e bytes de mídia/capas.
  Sem recibo ou permissão, conserva `NEEDS_REVIEW`/`RECOVERY_REQUIRED`.
- Verificar não muda journal. Reconciliar reexecuta a conferência e registra
  `completed`, sem reexecutar streaming. A cópia privada de readback é reutilizada
  e conferida; uma cópia divergente é conservada e bloqueia a decisão.
- Cada decisão grava atomicamente o journal anterior integral, seu digest, ação,
  origem, operação e data. Repetir a mesma decisão lê o resultado persistido, sem
  duplicar auditoria ou criar saída externa. A nova exportação usa nova sessão,
  novo UUID e nova seleção SAF; o UUID antigo é recusado antes de selecionar.
- Arquivos parciais, destinos sem confirmação, falhas e cancelamentos com evidência
  continuam pendentes. Sem retomada, sobrescrita ou limpeza automática.
- **A e D têm proteção nativa somente leitura**, inclusive contra chamadas diretas
  da bridge. Não se alteram seus journals para demonstrar o recurso.
- O espelho JS antigo permanece conservado; para SAF, o painel consulta o journal
  nativo autoritativo. URIs, caminhos, credenciais e manifesto privado não são
  retornados pela recuperação. Nenhuma função experimental entra no build público.

## Arquivos desta fase

- `android/app/src/debug/java/com/booknookapp/BackupV2ExportPlugin.kt`: hook de recibo,
  preservação do destino retornado e recusa de operationId já registrado.
- `android/app/src/debug/java/com/booknookapp/SyntheticBackupExportPlugin.kt`:
  integração da recuperação, contexto/data e gate conservador de saídas incompletas.
- `android/app/src/debug/java/com/booknookapp/SyntheticExportRecovery.kt` e
  `BackupExportRecoveryPolicy.kt`: decisões, conferência e auditoria nativas.
- `src/services/storage/backupV2/android/ExportRecovery.ts` e
  `SyntheticExportRuntime.ts`: contratos/composição da bridge e estado autoritativo.
- `src/dev/backupRestoreAndroid/SyntheticExportPanel.tsx`, `main.tsx` e
  `exportRecoveryMessages.ts`: interface integrada, confirmação e seis idiomas.
- `src/__tests__/backup_v2_export_recovery.test.ts` e
  `src/__tests__/backup_v2_synthetic_export.test.ts` e
  `android/app/src/test/java/com/booknookapp/BackupExportRecoveryPolicyTest.kt`:
  regressões direcionadas da nova regra.
- Este relatório, `MINHAESTANTE_2_0_CONTEXT.md` e
  `MINHAESTANTE_2_0_ARCHITECTURE.md`: continuidade, evidências e limites da entrega.

## Verificações executadas

- Vitest direcionado: **22 aprovados**; regressão completa: **1.114 aprovados em
  51 arquivos**. Bridge simulada não comprova SAF.
- JVM completo, forçado: **116 aprovados, três condicionais ignorados**, zero
  falhas/erros, incluindo **sete** novos testes da política. Os três condicionais
  dependem de artefatos de interoperabilidade não presentes nesta execução.
- `npm run lint`: aprovado. Build público Vite/PWA em `/tmp`: aprovado, sem
  marcadores de recovery/exportação sintética. Não se executou `cap sync` sobre
  assets normais; Kotlin/Java DEV e restoretest foram compilados separadamente.
- APK restoretest gerado e atualizado com `install -r`, após autorização explícita,
  auditoria do applicationId, assets, certificado e versão 31/2.0-31 preservados.
- `git diff --check`: aprovado, incluindo conferência dos arquivos novos.

## Evidências físicas e limites atuais

Android 14 físico, package restoretest atualizado com certificado existente.
Catálogo novo `bbe6d646-4c50-4c4e-a3e5-380051850ef3`, restaurado pela interface com
fixture nova: dois livros, uma capa, três anexos, uma posição, uma sessão e um
progresso. Conferência nativa/WebView `verified`.

- Tentativa real `backup-c5b92038-7f92-4d39-81c6-5611d7e6864f`: `selecting`, lease
  ocupado, ações indisponíveis; chamada de encerramento recusada com `CONFLICT`.
  `am kill` apenas do restoretest em segundo plano encerrou o processo. Após
  reabrir, revisão e confirmação pelos botões reais registraram `abandoned`.
- Repetição da mesma decisão manteve uma auditoria. Atualização `install -r` e
  reabertura conservaram a decisão. Nova exportação independente foi permitida.
  Comparador semântico existente: `equivalent`, sem diferenças na biblioteca,
  mídia, capa ou histórico antes/depois do encerramento.
- A reabertura revelou competição entre duas consultas pelo lease. Corrigida:
  revisão não reserva lease; decisões continuam exclusivas e revalidadas. Novo
  APK reabriu com conferência inicial da biblioteca `complete`/`verified`.
- Instrumentado Android **existente**, de identidade/snapshot somente leitura,
  passou com o catálogo novo (**um teste**). Ele reinicializou o processo durante
  uma segunda seleção; essa tentativa não é prova de ZIP gravado. Foi revisada e
  encerrada pela interface, preservando qualquer documento externo desconhecido.
- Consulta A/D: A continua bloqueado, inclusive seu `selecting` histórico e outro
  cancelamento com destino conhecido; nenhuma ação oferecida. D exige revisão da
  origem, sem operação de exportação fabricada. Comparação dos hashes dos bancos,
  inventários e bytes dos journals A/D: **inalterados**. ZIP sintético de origem
  inalterado. Package de produção com versão, certificado e atualização inalterados.
  Registros em `/tmp/minhaestante-44b1-evidence/before.json` e
  `preservation-check.json`; nenhum dado pessoal foi copiado para o repositório.

O aparelho recusou injeção de toques ADB (`INJECT_EVENTS`); seleção e confirmação
SAF dependem de interação manual. A terceira tentativa,
`backup-1e171551-734b-44fb-bebc-d4c64c35d610`, retornou `SESSION_EXPIRED` depois do
salvamento manual: destino privado registrado, zero entradas e nenhum recibo.
Foi preservada como `failed`/`NEEDS_REVIEW`, sem ações e com `RECOVERY_REQUIRED`.
Essa é prova física de bloqueio de uma saída não confirmada, sem exclusão nem
destravamento por tempo; não é backup validado. O usuário confirmou a preservação dos
documentos salvos. Resumo sanitizado: `third-after-manual-save.json`.

A prova física de ZIP verificado com recibo e reconciliação sem streaming passa a
usar uma operação nova no catálogo sintético B, que foi consultado e estava livre.
O banco e as mídias dessa origem não são alterados; somente o novo journal de teste
é autorizado. Operação `backup-91e32d39-71b3-412d-b9a1-c1336d505627`: inicialmente
`selecting`, zero entradas, sem destino registrado ou recibo (`b-native-state.json`).
Após o usuário confirmar o salvamento, o estado durável era `failed`, erro
`SESSION_EXPIRED`, destino registrado, zero entradas e nenhum recibo
(`b-after-manual-save.json`). O arquivo foi preservado e a operação permanece
inconclusiva. Hash do banco B idêntico ao anterior à tentativa
(`b-database-after-expiry.json`); nenhuma mutação bibliográfica observada.

Não se encerra esse journal por tempo nem se presume ausência de documento externo.
Uma consulta longa da biblioteca pela WebView oculta excedeu o timeout CDP e não
é contada como prova adicional. A tentativa seguinte só foi aberta depois de o
usuário confirmar disponibilidade para salvar dentro do limite existente.

### ZIP com recibo e reconciliação comprovados no aparelho

Origem sintética C, operação `backup-78def82e-4c83-43fe-93bd-8d6fb9c7a948`.
O usuário salvou um documento novo via SAF. O coordenador/pipeline existente gravou
**137.373 bytes**, nove entradas (oito payloads e manifesto), SHA-256
`6a57f9f9d2a37b1878e325eea60a04c7d728b2ffa276ab36957ebdbe28dfffb0`.

- O runner reteve somente a chamada JS de confirmação, depois do recibo nativo
  durável e da verificação real. Não fabricou journal ou recibo. Estado inicial
  `verified-awaiting-snapshot`, lease ocupado, sem ações de recuperação.
- Recriar apenas a tarefa restoretest fez o lifecycle registrar `cancelled`,
  conservando destino/recibo e liberando seu lease. Pelo painel: **Revisar operação
  → Verificar exportação → Reconciliar → Confirmar decisão**. A verificação nativa
  conferiu ZIP, manifesto, CRC/SHA de todas as entradas e origem atual. Resultado
  durável `completed`, uma auditoria com o journal anterior integral, catálogo livre.
- Nova reabertura e duas repetições da mesma decisão mantiveram `completed` e uma
  auditoria. Nove checks nativos passaram: nova sessão/credencial, origem inalterada,
  autorização antiga recusada, operationId antigo recusado antes do seletor,
  fechamento das sessões e recusa de reconciliação de operação de outro catálogo.
- O painel preparou outra prévia independente, exigindo nova escolha de destino;
  a prévia foi descartada pela interface, sem criar saída nem journal de exportação.
- Leitura independente do documento externo antes/depois, inclusive após repetir
  recovery: bytes e SHA idênticos. Banco C também manteve o SHA. Inspector Web
  executado em Node sobre a cópia sintética: `verified`, oito payloads; não se
  apresenta essa leitura em Node como novo ciclo de navegador.
- Conferência final: A/D com bancos e todos os journals inalterados; package de
  produção inalterado. E/B continuam `NEEDS_REVIEW`, sem ações, por seus destinos
  não confirmados. São bloqueios previstos pelo Caso C, preservados sem limpeza.
- Biblioteca E conferida novamente com a interface visível: `verified` e
  `equivalent`, sem diferenças em relação ao inventário anterior aos testes.

Evidências sanitizadas em `/tmp/minhaestante-44b1-evidence/`: `c-receipt-before.json`,
`c-verified.json`, `c-reconciled.json`, `c-reopened-repeat.json`,
`c-independent-session-checks.json`, `c-after-reconciliation.json`,
`c-web-inspector.json`, `final-ui-review.json`, `library-final.json` e
`final-preservation.json`.
O ZIP sintético fica somente em `/tmp`, fora do Git.

**Fase 4.4B.1 concluída no escopo DEV/restoretest.** Encerramento de tentativa
abandonada e reconciliação de ZIP confirmado foram executados pela interface real,
persistiram após reabrir e liberaram nova operação independente quando seguro.
Isso não libera A/D, saídas sem recibo, outros provedores SAF ou publicação.

Não houve commit/push, release, alteração de produção/assinatura/versão, limpeza
de dados, uninstall, exclusão de originais ou migração pessoal. A próxima entrega
funcional é compor os serviços existentes na experiência normal DEV: entrada de
backup em Configurações, seleção explícita das duas categorias, progresso/resultado
e acesso às pendências, mantendo o backup legado padrão. Esta fase não a inicia.
