# MinhaEstante 2.0 — Fase 4.3B.1: executor Android sintético isolado

Data: 02/11/2026. Branch: `feature/posse-independente`.
A árvore já continha as fases 4.3A e 4.3B não commitadas e foi preservada.
Sem commit, push, release, alteração de versão/assinatura de produção ou backup pessoal.

## 1. Resultado e fronteira

O executor 4.3B foi composto no Android na variante diagnóstica separada
`com.booknookapp.restoretest`. Ela possui UID, armazenamento privado, SQLite,
preferências SAF, journals e WebView próprios. `com.booknookapp.dev` e
`com.booknookapp` não são destinos possíveis dessa composição.

O fluxo integra planejador e executor TypeScript, `SqlRestoreDomain`, os cinco
repositórios, inspeção/cache Kotlin, `ZipFile`, `BackupRestoreStaging`,
`DigitalStorageEngine`, `ImportJournal`, journal coordenador, capas em
`Directory.Data/covers`, recibo SQL transacional e recovery sem replay.

A variante exige package efetivo, marcador empacotado, dataDir próprio, destino UUID
registrado nativamente e raiz SAF sintética. O plano permanece `executable:false` e
`readyToCommit:false`; autorização é uma capacidade de sessão consumida uma vez.
Não há merge, replace, tela pública, migração da instalação existente ou exclusão.

## 2. Isolamento efetivo

| Item | Ambiente sintético 4.3B.1 |
| --- | --- |
| ApplicationId | `com.booknookapp.restoretest` |
| Rótulo | `MinhaEstante Restore TEST` |
| Versão | 31 / `2.0-31`, preservada; não é release |
| Assinatura | Android Debug, separada da produção |
| Dados privados | `/data/user/0/com.booknookapp.restoretest` |
| SQLite | `restore_synthetic_43b1_<UUID>SQLite.db` |
| SAF | concessão própria; subpasta `restore-synthetic-<UUID>` por destino |
| Provider authorities | derivados de `${applicationId}` |
| Assets | diagnóstico, marcador e esquema; sem ZIP, mídia ou backup |

`prepareTarget` só cria banco quando o marcador não existe e o arquivo SQLite também
não existe. O marcador passa por `PREPARING` e só vira `PREPARED` depois de raiz SAF,
esquema e validação. Uma interrupção falha fechada, sem reparo silencioso.

## 3. Banco e recibo atômico

O banco novo recebe o esquema bibliográfico v2 existente e exatamente:

```sql
CREATE TABLE restore_commit_receipts (
  operation_id TEXT PRIMARY KEY NOT NULL, receipt_json TEXT NOT NULL
);
```

O SQL vira asset somente no build sintético. Kotlin cria o esquema no arquivo novo e
valida `PRAGMA table_info` antes de o adaptador Capacitor abrir a conexão. Reaberturas
apenas validam. Estrutura ausente, adicional, anulável, com tipo ou chave diferente
retorna `ATOMIC_MARKER_UNAVAILABLE` sem DDL corretivo.

`SqlRestoreDomain` confirma livros, anexos, posições, sessões, progresso e recibo na
mesma transação curta. A cópia SAF termina antes da transação. A verificação de vazio
percorre as cinco tabelas e detecta histórico órfão. Falha pré-COMMIT executa rollback
integral e preserva staging identificado.

`CURRENT_DB_VERSION`, `schema_migrations` e os bancos instalados não foram alterados.
Habilitação futura exigirá migração aditiva explícita da tabela acima, com testes
nativos de upgrade/rollback; essa migração não pertence a esta fase.

## 4. ZIP, mídia e capas

O seletor de origem concede leitura na sessão. O inspetor cria cache privado limitado,
verifica o ZIP e guarda a cópia sob token opaco. Bytes grandes não atravessam a bridge.
O staging usa `ZipFile` e leituras de no máximo 64 KiB para o motor digital existente,
conferindo tamanho/SHA durante a cópia e após reabrir o documento SAF. O destino usa
UUID gerenciado; nome/caminho ZIP nunca vira identidade física.

Capas usam o diretório existente `covers/`, com nome
`covers/restore-<childId>.<ext>`. A cópia incremental é sincronizada, reaberta e
conferida por tamanho, SHA e assinatura PNG/JPEG/WebP. Arquivo existente não é
sobrescrito. URL HTTPS remota permanece metadado e não é baixada. O legado não mudou.

Cada arquivo só recebe vínculo após readback. EPUB/PDF/MP3/M4A/M4B mantêm as validações
básicas do provedor; isso não certifica reprodução, codec completo ou DRM. Um livro
pode receber simultaneamente um e-book e um áudio.

## 5. Identidades, histórico e commit

O executor reutiliza `importRestored` dentro do contexto transacional. UUID,
bibliografia, posse, modalidades, status, datas, nota e empréstimo são preservados.
IDs numéricos da origem não são impostos. Anexo, posição, sessão e progresso recebem
IDs locais novos, registrados no recibo.

Posição depende de anexo incluído e compatível: CFI→EPUB, página→PDF, segundos→áudio.
Mídia omitida não cria posição. Sessões/progresso preservam valores, fontes, unidades,
estados e timestamps, sem iniciar sessão, somar valores ou alterar status do livro.

O adaptador SQLite isolado não publica o contexto da transação para operações globais.
Outras leituras/escritas aguardam o mutex. O lock nativo cobre chamadas Capacitor e a
transação relê o destino vazio; apenas uma restauração concorrente pode confirmar.

## 6. Journal, cancelamento e recovery

O journal coordenador usa `AtomicFile`, chave hash e JSON de até 240 KiB. Aceita apenas
IDs `restore-<UUID>`, até 16 arquivos e 8 MiB somados, e rejeita URI/caminho físico.
`fd.sync` e `finishWrite` terminam antes da transição seguinte. O journal de mídia
continua sendo o `ImportJournal` existente.

Cancelamento alcança inspeção, planejamento, ZIP, escrita/readback, verificação e
pré-commit. Staging parcial fica identificado. Iniciado o commit bibliográfico, o
resultado é commit integral ou rollback; commit comprovado não vira `CANCELLED`.

| Interrupção | Domínio | Arquivos | Recovery |
| --- | --- | --- | --- |
| Antes da intenção | vazio | nenhum | nenhuma operação |
| Após intenção | vazio | nenhum | `INTERRUPTED`, sem replay |
| Durante staging | vazio | parcial próprio | retém, sem exclusão/cópia |
| Após staging | vazio | verificado | retém para revisão |
| Durante commit sem recibo | rollback | verificado | não presume sucesso |
| Após commit/journal pendente | integral + recibo | vinculável | verifica e reconcilia |
| Recovery repetido | integral | gerenciado | não repete INSERT/cópia |

Divergência de journal, recibo, catálogo ou arquivo retorna `NEEDS_REVIEW`. Recovery
nunca executa merge, replace, INSERT, recópia ou exclusão.

## 7. UNKNOWN_SPACE

O espaço SAF permanece desconhecido; `StatFs` interno não vira capacidade externa.
A única exceção é uma tentativa explícita no pacote sintético com intenção literal
`allow-bounded-synthetic-attempt-with-unknown-saf-space`.

Ela exige ZIP e total descompactado de até 8 MiB, no máximo 16 arquivos, cache privado
com pelo menos 32 MiB observados, plano integral, destino vazio, journal durável e
contadores de escrita. Espaço conhecido insuficiente bloqueia. Espaço desconhecido
continua `UNKNOWN_SPACE` no plano/interface: consentimento não afirma suficiência.
ENOSPC/erro de quota aborta antes do domínio e retém evidência. A exceção não existe
em `com.booknookapp.dev`, produção ou Web.

## 8. Evidência de 02/11/2026

Baseline: **1.019 Vitest/44 arquivos**, TypeScript aprovado, **90 JVM** e compilação
DEV aprovados. ADB encontrou o 22101316G com Android 14/API 34.

Após a implementação, **1.034 Vitest/45 arquivos** e **96 JVM** passaram sem falhas ou
skips. TypeScript, builds público/Web DEV/`restoreDebug`, auditoria de assets/package,
compilação DEV e `git diff --check` passaram. O build público não contém bridge,
runtime, entrada, package ou política 4.3B.1. A regressão Chrome Web 4.3B passou
**34/34**, com snapshot preservado. JVM/filesystem não é chamado de SAF/SQLite Android.

### Prova física Android

O APK auditado tinha package `com.booknookapp.restoretest`, versão 31/`2.0-31`,
certificado Android Debug e nenhum ZIP/EPUB/PDF/áudio empacotado. No aparelho,
`restoretest` e `com.booknookapp.dev` receberam UIDs/dataDirs distintos. O seletor SAF
autorizou uma pasta sintética; a origem permaneceu somente na sessão.

Um ZIP Web sintético de 1.096.184 bytes foi verificado. O plano manteve
`UNKNOWN_SPACE`, cache privado suficiente e orçamento externo desconhecido. A tentativa
explícita importou 4 arquivos: 2 livros, 1 capa, 3 anexos (EPUB/PDF/MP3), 1 posição
CFI, 1 sessão e 1 progresso. O resultado foi `RECONCILED`. UUIDs, datas, posse,
modalidades, status e checksums foram comparados; IDs locais foram remapeados.
Fechar/reabrir e dois recoveries repetidos mantiveram as contagens sem replay.

Duas autorizações preparadas sobre outro destino vazio executaram em paralelo: uma
terminou `RECONCILED`, a outra `OPERATION_CONFLICT`; o destino continha uma única
cópia (2 livros, 3 anexos, 1 sessão, 1 progresso). A prova revelou e corrigiu o ciclo
de vida da conexão Capacitor: planejamento/autorização são serializados e conexões
compartilhadas usam referência contada.

Uma interrupção após o COMMIT retornou `NEEDS_REVIEW` com
`RECONCILIATION_REQUIRED`. Após reabrir, o recibo levou a `RECONCILED` com 2 livros/
3 anexos, sem repetir INSERT/cópia.

Três testes instrumentados passaram no Android real: preparação/reabertura do esquema,
rollback conjunto de livro+recibo, rejeição de esquema incompatível sem reparo e
applicationId efetivo. O runner Gradle removeu somente o package sintético durante a
limpeza de uma tentativa recusada; o APK auditado foi reinstalado e o runner direto
passou 3/3. `com.booknookapp.dev` permaneceu instalado.

Não foram ensaiados ENOSPC físico, desligamento durante cada checkpoint, M4A/M4B
reproduzíveis ou outro provedor SAF. Falhas automatizadas não substituem essas provas.

## 9. Limites e prontidão

A composição Android aceita somente biblioteca sintética vazia. Staging retido ainda
não tem UX de revisão/limpeza. Não há atomicidade filesystem–SQLite; recibo/journal
permitem reconhecer/reter, sem apagar bytes. Provedores SAF adicionais, disco cheio,
perda de energia em todos os checkpoints e payload >4 GiB permanecem pendentes.

A 4.3C pode consumir estados/resultados em DEV. Publicação exige política de staging,
espaço SAF e migração explícita do recibo. Merge/replace continuam fora do escopo.
