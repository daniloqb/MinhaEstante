# Fase 4.5 — Backup v2 nas Configurações DEV

## Implementação e uso

No aplicativo normal DEV, abrir **Config → Configurações & Backup → Backup da
biblioteca**. Os dois checkboxes começam desmarcados e são independentes:

| E-books | Audiolivros | Exportação |
|---|---|---|
| Não | Não | ZIP legado v1 |
| Sim | Não | v2 com EPUB/PDF |
| Não | Sim | v2 com MP3/M4A/M4B |
| Sim | Sim | v2 com ambas as categorias |

**Criar backup** usa o serviço legado existente quando não há seleção de mídia.
Com mídia, prepara uma prévia da biblioteca ativa pelos repositórios existentes;
**Selecionar destino e exportar** inicia o seletor e o coordenador existente.
**Descartar prévia** não cria documento. Não há alteração de posse, modalidades,
status ou histórico durante a exportação.

`SettingsBackupScreen`, `BackupExportGate` e `BackupExportSection` compõem o fluxo
na área existente, sem página diagnóstica. `export/runtime.ts` liga o serializer
legado e `BackupV2ExportCoordinator` aos destinos Android/Web existentes. Não há
outro ZIP writer, manifesto, banco ou journal. O snapshot só é lido após ação;
contagens/tamanhos aparecem na prévia, sem varredura contínua de mídia.

O resultado v1 informa geração e solicitação de entrega: não declara arquivo no
disco verificado. O resultado v2 depende do recibo, readback, tamanho, CRC/SHA das
entradas e revalidação da origem. Progresso usa eventos reais, arquivos e bytes;
etapas sem medida são indeterminadas. Há cancelamento nas etapas suportadas e
orientação para cancelar no seletor do sistema. Falhas podem conservar saída
parcial; nenhum original é apagado.

Pendências nativas SAF são autoritativas sobre o espelho JS. A interface apresenta
estado e bloqueia nova exportação digital com `RECOVERY_REQUIRED`; consultar
pendências não descarta evidências. O recovery exclusivo restoretest não foi
copiado para DEV. A consulta nativa falha de forma conservadora.

## Android e isolamento

`BackupV2Export` mantém o gate exato de `com.booknookapp.dev`, usa SAF e nome novo
por UUID. Confere nome e destino vazio antes de abrir para escrita. Registra
privadamente o documento retornado antes das validações posteriores e conserva
recibo verificado nativo. Não devolve URI privada à interface.

Na aplicação DEV normal, `BackupExportTiming` separa **20 minutos para escolha
humana** de **10 minutos para transferência/verificação/confirmação**, usando
relógio monotônico. A segunda janela começa somente com seleção válida ainda não
expirada; não pode ser renovada por repetir o callback. Não há liberação automática
de ownership por tempo nem confirmação de sessão expirada. A prévia não abre essa
autorização. O runtime sintético restoretest conserva sua política anterior.

Build normal DEV, sem entradas diagnósticas:

```sh
DIGITAL_DEBUG_CONFIG=vite.app-dev.config.ts bash scripts/build_android_saf_debug.sh
```

O script também aceita `--compile-only`. Usa assets temporários, sem `cap sync`,
sem instalar e sem mudar versão/assinatura. Gerar APK continua exigindo solicitação
explícita. O usuário autorizou geração, instalação exclusivamente DEV e fixtures
sintéticas nesta sessão. Build público mantém o botão/fluxo legado e omite o chunk
da nova interface, exportador experimental e worker de exportação.

## Verificação executada

- Vitest direcionado: **67 aprovados**; completo: **1.119 aprovados em 52 arquivos**.
- JVM completo do aplicativo (`:app:testDebugUnitTest --rerun-tasks`): **119 aprovados,
  três condicionais ignorados**, zero falhas/erros. Inclui três testes de autorização
  temporal; os condicionais exigem artefatos de interoperabilidade ausentes.
- TypeScript/lint, compilação Kotlin/Java DEV, assemble debug autorizado, build
  público Vite/PWA e `git diff --check`: aprovados. Sem sincronização dos assets
  Android normais. APK auditado: `com.booknookapp.dev`, versão 31/2.0-31, certificado
  debug existente e nenhuma página HTML diagnóstica.
- Chrome, **Configurações normais**: v1 com download real; v2 e-book, áudio e ambas
  com worker/streaming/readback reais; cancelamento de seleção e retorno aos dois
  checkboxes desmarcados. O seletor v2 foi substituído na fronteira por handles OPFS
  sintéticos: isso comprova a composição da interface, **não homologa salvamento
  externo FSA**. Foram observadas 11 atualizações com arquivos/bytes reais.
- ZIP v1: três livros, uma capa, CRC íntegro. ZIP v2 ambas: **179.259 bytes**, sete
  entradas, três mídias; CRC e tamanho/SHA de cada payload conferidos de forma
  independente. SHA do ZIP igual ao recibo. Snapshot sintético idêntico antes/depois
  de todos os backups/cancelamento. Largura 393 px sem overflow horizontal.
- Seis idiomas integrados. Evidências e ZIPs exclusivamente sintéticos permanecem
  em `/tmp/minhaestante-45-evidence`, fora do Git.

## Validação física e limites

O aparelho Android 14 recusou duas instalações por streaming com
`INSTALL_FAILED_USER_RESTRICTED`, sem mostrar confirmação. A instalação autorizada
com `adb install --no-streaming -r` passou; `com.booknookapp.dev` abriu normalmente e
seus repositórios confirmaram biblioteca vazia. A pasta SAF exclusivamente sintética
foi escolhida pelo usuário. Pelos serviços/repositórios já empacotados foram criados
três livros, uma capa, EPUB, PDF, MP3 e uma posição; sem entrada diagnóstica no APK.
Backup **v1 iniciado pelas Configurações normais DEV**, salvo manualmente e relido
diretamente do documento externo: 1.148 bytes, três livros, uma capa, manifesto v1,
CRC íntegro. Evidências: `native-seed.json`, `native-before.json`, `native-v1-ui.json`
e `native-v1-external.json`.

Backup **v2 iniciado pelas mesmas Configurações**, ambas as categorias selecionadas,
salvamento manual SAF e confirmação nativa: operação
`backup-8715a316-825b-4c76-a49e-873ef72b0e5a`, `completed`, sem bloqueio. **4.405 bytes**,
sete entradas, três livros, uma capa, EPUB/PDF/MP3 e uma posição. SHA-256
`383e806abc5ab62fa9fbc66ccd4b92808a8a76d1da68b028838f09c66db002ac`.
Leitura independente do documento externo confirmou tamanho/SHA iguais ao recibo,
CRC e tamanho/SHA dos seis payloads. Cinco atualizações reais na interface incluíram
transferência, finalização e verificação; checkboxes voltaram a desmarcados. Nova
prévia independente foi permitida e seu seletor foi aberto para testar cancelamento.
Evidências: `native-v2-preview.json`, `native-v2-result.json`, `native-v2-external.json`.

O usuário salvou também essa segunda seleção, em vez de cancelá-la. O arquivo foi
preservado: operação `backup-7370c1a0-9d2f-4441-a850-9a071b2571e8`, `completed`,
3.861 bytes, somente e-books. Seu documento externo também passou em CRC e SHA de
todos os payloads, com recibo coincidente. Não se conta esse salvamento como teste
de cancelamento.

Nova operação `backup-62d26bee-e258-4530-aedd-3902e56c0a6c` foi cancelada manualmente
no SAF. Journal durável `cancelled`, **sem destino/recibo e sem bloqueio**; a tela
confirmou cancelamento e opções desmarcadas. Uma prévia só de áudio pôde ser
preparada em seguida e foi descartada pela interface, sem abrir outro seletor ou
criar journal. Reabrir a interface manteve as duas operações concluídas e a
cancelada, nenhuma pendência e botão disponível.

Comparação final: hash do banco SQLite DEV, bytes da capa e hash semântico dos três
livros/três anexos/posição **idênticos** ao estado anterior aos backups. Os ZIPs
legado e v2 com ambas as categorias também conservaram todos os bytes. Não havia
sessões/progresso nessa fixture nativa; não se apresenta esse teste como nova prova
nativa de transporte desses registros. Evidências finais: `native-second-save.json`,
`native-cancel-preservation.json`, `native-after-cancel-preview.json`,
`native-reopened.json`, `native-final-preservation.json` e `native-settings-final.png`.

**Fluxo funcional da Fase 4.5 concluído em DEV/Android**, com v1, v2 com ambas as
categorias e cancelamento executados pelas Configurações normais, usando documentos
SAF reais. Isso não publica o recurso nem homologa outros provedores. Não se conta
OPFS como arquivo externo nem testes simulados como testes nativos.

Produção manteve versão 31/2.0-31 e atualização de 25/10/2026. As operações do agente
instalaram exclusivamente DEV, sem desinstalar ou limpar nenhum package. A ausência
final de `com.booknookapp.restoretest`, presente no início, foi esclarecida:
**o usuário confirmou que o removeu manualmente durante os testes**. O package de
testes `com.booknookapp.restoretest.test` continua listado. Pendência de
esclarecimento encerrada; nenhuma reinstalação ou tentativa de recuperar/modificar
seus dados foi realizada. Essa confirmação não comprova retenção dos dados locais
após a remoção, nem invalida as evidências históricas das fases anteriores.

Chrome/PWA desktop conserva o destino externo existente. Firefox e plataformas
sem File System Access mostram limitação explícita e preservam v1. Não foi criado
fallback v2 por download: o contrato existente exige readback, e acumular o ZIP em
memória acrescentaria outra modalidade de destino/resultado. Firefox, PWA instalada,
outros provedores SAF, backups acima dos limites DEV existentes (Android 101 MiB;
Web 129 MiB) e recovery na biblioteca DEV normal não foram homologados nesta fase.

Sem commit/push, release, publicação experimental, limpeza de dados, uninstall,
migração pessoal ou exclusão de backups. Trabalho local anterior preservado.
