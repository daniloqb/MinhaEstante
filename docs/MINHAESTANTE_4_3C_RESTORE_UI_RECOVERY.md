# MinhaEstante 2.0 — Fase 4.3C: interface DEV, recuperação e conferência

Data: 03/11/2026. Branch: `feature/posse-independente`.

Atualização posterior na mesma data, pela [Fase 4.4A](MINHAESTANTE_4_4A_BACKUP_RESTORE_VALIDATION.md):
a interface foi exercitada em Android físico com ZIPs do coordenador real Chrome e
Firefox, em dois destinos novos. Conferência verified/equivalent, três capas
decodificadas, histórico, reabertura do processo e recovery repetido aprovados.
O usuário executou o segundo fluxo por toque e confirmou cancelamento SAF pelo botão
Voltar. Houve APK/instalação somente restoretest com autorização explícita nessa
etapa posterior. Cancelamento durante cópia, interrupção nos checkpoints e parte
da acessibilidade manual continuam pendentes. O texto abaixo conserva a evidência
e as limitações da sessão original 4.3C; não deve substituir a matriz atual da 4.4A.

## 1. Resumo executivo

Interface React DEV compartilhada entre Web e Android, ligada ao planejador e ao
executor existentes. Web/Chrome, Firefox e PWA instalada foram exercitados com dados
sintéticos. Android tem composição, bundle e compilação nativa, mas a validação
física da **nova interface** permanece pendente: ADB disponível, nenhum dispositivo.
A evidência física de 02/11 pertence à 4.3B.1 e não homologa esta interface.

A entrega tem aceitação condicionada à homologação física Android e às verificações
manuais de acessibilidade ainda pendentes. Não disponibiliza restauração pública.

## 2. Escopo e auditoria

Preservadas as alterações locais anteriores de 4.3A/4.3B/4.3B.1. Baseline da análise:
1.054 Vitest/46 arquivos, TypeScript e três bundles aprovados. A documentação anterior
registrava 1.034 Vitest, 96 JVM e três instrumentados na 4.3B.1.

Consultados AGENTS, contexto/arquitetura, contratos 4.1, streaming 4.2A, exportação
4.2B, planejamento 4.3A, executores 4.3B/4.3B.1 e implementação real. Sem migração,
SQL novo, mudança de versões/assinatura, instalação, APK/AAB, commit ou push.

## 3. Arquitetura visual e arquivos

- `src/dev/backupRestoreUi/BackupV2RestoreFlowController.ts`: estado visual,
  serialização de ações, consentimento efêmero, chamadas às portas e erros seguros.
- `RestoreApp.tsx`, `model.ts`, `messages.ts`, `restore.css`: tela, contadores,
  apresentação, seis dicionários completos, foco e responsividade.
- `src/dev/backupRestoreExecution/main.tsx` e `execution.worker.ts`: seletor Web,
  protocolo Worker, inspeção preliminar e integral, execução, journal e conferência.
- `src/dev/backupRestoreAndroid/main.tsx` e `session.ts`: configuração SAF explícita, identidade
  durável do destino e adaptador do runtime nativo existente.
- `restore/execution/inspection.ts`: conferência somente leitura com recibo,
  fingerprints, readback e fechamento de snapshot; nenhuma importação/reconciliação.
- `restore/execution/runtime.ts` e `android/runtime.ts`: composição da conferência
  sob os locks já existentes; o Android usa a identidade da operação para a consulta.
- `BackupRestoreInspection.kt`, `BackupV2RestorePlugin.kt` e
  `NativeRestoreInspector.ts`: progresso nativo correlacionado por operação, sem URI.
- `BackupV2RestoreExecutor.ts`: checkpoints adicionais antes/depois de verificar
  cada arquivo. Ordem transacional, recibo e algoritmo de recovery preservados.

A interface não escreve SQL, não cria anexos/posições/sessões e não manipula journals
diretamente. O executor mantém a única autorização executável, consumida uma vez.

## 4. Estados da interface

Estados visuais: empty, selected, inspecting, preliminary, verifying, verified,
blocked, stale, authorizing, executing, cancelled, failed, interrupted, review e
complete. Os estágios de execução derivam dos checkpoints reais; os estados duráveis
continuam exatamente os contratos existentes. Não foi criado outro estado persistido.
`complete` identifica RECONCILED; a mensagem de integridade depende da conferência.
Falha/cancelamento não reutilizam a mensagem de sucesso da verificação do ZIP.

## 5. Seleção da origem

Web usa input de arquivo ZIP, sem dependência de showSaveFilePicker. Cancelar o
seletor resolve a ação e devolve foco ao status. Android usa o seletor SAF de leitura
existente; a interface recebe somente token de sessão, sem URI ou concessão ampla.
A seleção reinicia consentimentos e invalida análise/autorização anteriores.

## 6. Inspeção preliminar e identificação

Ação separada com `complete:false`, identidade/versão, data, quantidade de livros,
backupId abreviado, tamanho e categorias. Informações declaradas não recebem selo de
integridade. V1 é identificado e bloqueado neste fluxo, sem chamar o importador antigo.
ZIP inválido, versão desconhecida e manifesto incompatível não prosseguem.

## 7. Verificação integral

O planejador existente verifica estrutura, manifesto, referências, livros, histórico,
CRC, tamanhos, SHA-256 e assinaturas estruturais das mídias. Nenhum segundo validador
bibliográfico foi criado na UI. Inspeção integral/cancelamento preservam os contratos.
Web recebe contadores incrementais de leitura; Android recebe contadores por entrada
com CRC/SHA conferidos. Preparação e hashing sem medida exposta são indeterminados.

## 8. Plano e prévia

Resumo de livros, capas, anexos, posições, sessões e progresso; tamanho descompactado,
staging e cópia estimados. Prévia lista título, autores, modalidades, posse independente,
status, indicação de capa e estado da mídia. Não há download remoto de capas.
Na Web, até 16 capas/8 MiB são lidas diretamente do ZIP integralmente verificado,
com CRC/tamanho/SHA conferidos e URLs Blob temporárias, sem extração persistente.
No Android, a prévia anterior ao commit indica presença; as imagens são resolvidas
na biblioteca restaurada pelo mecanismo existente.

## 9. Conflitos e destino

Conflitos e bloqueios vêm do plano. A UI exige destino lido e globalmente vazio
(livros, anexos, posições, sessões e progresso), sem operação anterior registrada.
O executor continua revalidando fonte/plano/destino no momento real de autorizar e
confirmar. Alteração do destino invalida o plano; não há reaproveitamento automático.
Merge/replace permanecem indisponíveis.

## 10. Capacidade e estimativas

Estados suficiente, insuficiente e desconhecido permanecem distintos. Estimativa não
é garantia de espaço. Web bloqueia UNKNOWN_SPACE. Limites e proteção efetiva permanecem
no runtime, mesmo que alguém manipule o estado da tela.

## 11. UNKNOWN_SPACE Android

Além do consentimento normal, há checkbox separado para aceitar tentativa sintética
de até 8 MiB/16 arquivos com espaço SAF desconhecido e possível retenção de arquivos.
O adaptador transmite a intenção literal já exigida nativamente. Cache mínimo, orçamento,
package, marcador e demais verificações da 4.3B.1 não foram relaxados.

## 12. Autorização

Consentimentos não são persistidos; nova seleção, análise, falha, execução ou recovery
os revoga. Planos JSON não são capabilities. O objeto de autorização não sai do Worker
Web e não é serializado no Android. Não há execução automática após reabrir.

## 13. Progresso

Contadores de execução indicam arquivos efetivamente copiados e posteriormente
verificados. O total usa capas e mídias incluídas. O relógio não reinicia a cada
checkpoint. Bytes são somas dos arquivos reconhecidos, não uma estimativa de throughput
nem percentual de toda a transação. Commit e reconciliação têm mensagens próprias.
A barra é indeterminada quando não existe medida disponível.

## 14. Cancelamento

O botão aciona AbortSignal nas etapas permitidas. Depois da fronteira de commit,
não oferece interrupção que sugira rollback. Cancelar mantém possíveis arquivos
retidos e o resultado real do executor. Erros retornados como inspeção cancelada
também são apresentados como cancelamento, não como integridade confirmada.

## 15. Commit e recibo

SQLite/IndexedDB continuam confirmando domínio e recibo atomicamente pelos serviços
anteriores. A UI distingue confirmação de domínio de conclusão reconciliada.
Não houve migração de recibos para o aplicativo pessoal nem mudança de SQL.

## 16. Reconciliação

Somente o executor reconcilia. A interface permite solicitar recovery mesmo quando
falta o recibo no journal: a autoridade é o recibo transacional consultado no destino.
NEEDS_REVIEW continua revisão, sem mensagem de restauração concluída.

## 17. Recuperação e ações

| Estado da operação | Mensagem da interface | Ações disponíveis | Risco de alteração |
| --- | --- | --- | --- |
| Verificação pendente | Inspeção preliminar; integridade não confirmada | Verificar, selecionar outro ZIP | Sem escrita de domínio |
| Plano bloqueado/obsoleto | Bloqueio ou necessidade de nova verificação | Inspecionar/verificar novamente | Sem escrita de domínio |
| Staging parcial | Arquivos retidos; operação interrompida | Consultar e reconciliar pelo executor | Pode atualizar journal; sem replay/exclusão |
| Arquivos verificados | Arquivos verificados; commit não confirmado | Consultar recibo por recovery | Sem replay/exclusão |
| Commit em andamento | Confirmando biblioteca | Aguardar; após reabertura consultar recibo | Não interrompe transação ativa |
| Commit confirmado | Reconciliação pendente | Reconciliar com segurança | Atualiza vínculos/journals comprovados; sem novos INSERTs |
| NEEDS_REVIEW | Necessita revisão | Consultar recibo e tentar reconciliação conservadora | Divergências mantêm revisão |
| RECONCILED | Operação reconciliada e conferência atual | Conferir e repetir recovery idempotente | Sem replay/exclusão |

O controlador bloqueia ações concorrentes na mesma tela; os locks e CAS/leases
continuam protegendo outros contextos. Recovery nunca é um botão de executar o plano.

## 18. Staging retido

Mostra operação, estado, recibos conhecidos/arquivos planejados, bytes conhecidos,
verificação, vínculo no journal e reconciliação. Contagem não afirma que todos os
arquivos parciais possuem recibo nem que bytes retidos estão liberáveis.
Não existe limpeza, remoção física, exclusão em lote ou liberação automática.
Uma política futura exige ownership, ausência de vínculos ativos, recibos conferidos,
journal consistente, ausência de operação ativa e defesa contra links/caminhos inseguros.

## 19. Capas

Web resolve os blobs no OPFS gerenciado. Android reutiliza a leitura de
Directory.Data/covers, sem nova cópia persistida. Tamanho/SHA são conferidos também
nos bytes entregues para visualização. URLs Blob são revogadas ao trocar/desmontar.
Falha de decodificação retira a confirmação visual da interface. Chrome, Firefox e
PWA instalada decodificaram as capas sintéticas; Android físico permanece pendente.

## 20. Mídias

A consulta mostra associação com livro, tipo, formato, tamanho, SHA abreviado e estado
de readback. EPUB/PDF/MP3 foram conferidos nos ensaios Web. Isso não afirma reprodução;
não foi criado nem iniciado leitor/player. M4A/M4B e arquivos >4 GiB não homologados.

## 21. Histórico

Posições aparecem vinculadas ao anexo e livro. Sessões exibem status/datas e registros
de progresso com unidade, valores e origem. Identidades remapeadas podem ser consultadas
sem exibir referências físicas. Nenhuma consulta inicia sessão, altera status ou recalcula
progresso. Omissão de mídia não gera posição fictícia.

## 22. Conferência pós-restauração

`inspectRestoredLibrary` exige uma operação reconciliada, recibo de journal igual ao
recibo atômico, origem/plano correspondentes, digest do staging e fingerprint do
catálogo persistido. Verifica cada arquivo e lê as capas; ao fim relê catálogo/recibo
para detectar mudança durante o readback. Usa os helpers existentes, sem segundo modelo.

O fingerprint do commit representa o conteúdo importado com IDs locais remapeados.
A comparação inclui UUIDs, metadados, posse/modalidades/status, capas, anexos e todo
histórico. Trata-se de consistência com o recibo do import verificado, não de prova
de autoria/autenticidade. Estados: verified, divergent, unavailable e pending.
Recibo ausente, leitura impossível ou parte não conferida nunca recebem sucesso.
A conferência não chama recovery, não grava domínio/journal e não adota arquivos.

## 23. Reabertura e continuidade

Somente identidade sintética do destino e preferência de idioma são persistidas no
localStorage. Após reabrir, fonte/plano/consentimentos estão ausentes. O journal e o
catálogo reconstituem a consulta, sem importar novamente. Biblioteca ocupada bloqueia
nova execução; não há botão de limpar/restaurar novamente ignorando a proteção.

Android inicializa uma única conexão por vez. Configuração de pasta é uma ação
explícita; erro ao abrir o destino conserva seu UUID e mostra falha, sem selecionar
outro diretório ou trocar silenciosamente para uma biblioteca nova. Permissão revogada
ou preparação incompleta requerem revisão; não há reparo destrutivo automático.

## 24. Internacionalização

Dicionários completos e independentes para pt-BR/en-US/es-ES/fr-FR/de-DE/it-IT,
incluindo erros, etapas, omissões, consentimentos e mensagens de retenção. Não há
fallback inglês para preencher idiomas incompletos. O seletor altera document.lang.
Identificadores técnicos permanecem identificadores em campos code; paths internos
ou mensagens de providers não são apresentados.

## 25. UX e acessibilidade

Controles nativos, labels, foco no status após ações, aria-live/atomic, navegação com
etapa atual, progress determinado/indeterminado e destaque de execução. Estado não
depende somente de cor. Testados consentimento com Space, foco, largura de 360 px e
CSS zoom 200%. O zoom CSS é uma aproximação automatizada: zoom nativo do navegador,
leitores de tela e ergonomia no aparelho ainda exigem verificação manual.
Não há modal próprio; a autorização é uma seção com checkboxes e botão.

## 26. Testes automatizados

- **1.075 Vitest / 47 arquivos**, todos aprovados (41 testes nas duas suítes 4.3C).
- **98 JVM**, zero falhas/skips com fixtures novas explícitas. Dois novos testes
  comprovam contadores de progresso e cancelamento cooperativo a partir do callback.
- TypeScript (`npm run lint`) aprovado; o script não é uma suíte ESLint.
- Suítes anteriores incluídas: legado v1, contratos/exportação v2, streaming, plano,
  execução, journals, adaptadores SQLite/IndexedDB e domínios digitais.
- Testes com doubles de arquivos/IndexedDB e SQLite desktop não são chamados de
  testes SAF ou SQLite Android físicos.

As regressões novas cobrem consentimento, biblioteca ocupada, plano obsoleto,
UNKNOWN_SPACE por plataforma, cancelamento pré/tardio, checkpoint perdido,
serialização de ações, erro de journal, leitura indisponível, corrupção de capa/mídia,
mudança concorrente, ausência de escrita pela conferência e traduções completas.

## 27. Web real

Chrome headless: **24/24 checks de interface**, seleção de ZIP pelo input via CDP,
prévia da capa diretamente do ZIP verificado,
inspeção, verificação, consentimento por teclado, execução, capas decodificadas,
histórico, seis idiomas, foco, layout, zoom CSS, reabertura, recovery, bloqueio de
biblioteca ocupada, v1, ZIP inválido, versão incompatível e cancelamento do seletor.

Firefox headless: **8/8 checks de interface**, incluindo prévia das capas, arquivo sintético via DataTransfer
(no input real; sem afirmar validação do diálogo do sistema), verificação, autorização,
execução, capas decodificadas, domínio/histórico, reabertura e recovery sem duplicação.
Regressão do harness do executor: **33/33**, snapshot preservado. O endpoint Kotlin
opcional retorna 404 quando não configurado, evitando interpretar HTML fallback como ZIP.

Artefatos de teste e perfis permanecem em diretórios sintéticos exclusivos, sem
limpar namespaces para mascarar falhas. ZIPs Web/Kotlin novos foram cruzados também
nos testes JVM e seis arquivos tiveram os descritores comparados pelo inspector Web/Node; o ZIP de navegador usa prepareExport/writeBackupZip.

## 28. PWA instalada

PWA Chrome instalada em perfil novo pelo runner CDP: fluxo DOM completo por controles
com arquivo sintético (DataTransfer), três capas decodificadas e conferência verified.
Fechamento/reabertura em modo standalone e reload offline mantiveram o mesmo snapshot
com integridade conferida. Não equivale a teste de seleção pelo diálogo do sistema.
Não foi instalada PWA no perfil pessoal. Web/PWA Android não disponíveis nesta sessão.

## 29. Android físico e builds

ADB iniciou e listou zero aparelhos. Não foram executados novos instrumentados,
instalação, fluxo SAF físico, cancelamento pelo botão Android ou interrupção controlada.
Os três instrumentados históricos da 4.3B.1 não entram no total desta entrega.

Builds Vite público, DEV Web e bundle DEV Android aprovados, todos em /tmp sem cap sync.
Compilações Kotlin/Java DEV e restoreDebug isolado verificadas separadamente; sem APK/AAB.
Avisos existentes de bundle público grande permanecem.

## 30. Isolamento e matriz

| Ambiente | Interface | Execução | Recovery | Conferência visual |
| --- | --- | --- | --- | --- |
| Chrome desktop headless | 24 checks aprovados | Real OPFS/IndexedDB sintéticos | Reabertura e repetição | Capas decodificadas |
| Firefox desktop headless | 8 checks aprovados | Real OPFS/IndexedDB sintéticos | Reabertura e repetição | Capas decodificadas |
| PWA Chrome desktop instalada | Fluxo DOM aprovado | Real em standalone | Reabertura/offline | Três capas decodificadas |
| Android restoretest | Bundle e compilação | Código integrado; físico pendente nesta fase | Código integrado; físico pendente | Pendente |
| Chrome Android | Não executado | Não executado | Não executado | Pendente |
| PWA Android | Não executado | Não executado | Não executado | Pendente |
| Safari | Não executado | Não homologado | Não homologado | Pendente |

Web mantém localhost/127.0.0.1, flag de compilação e prefixo
restore-synthetic-43b-UUID. Não aceita nome arbitrário de catálogo pessoal.
Android mantém applicationId, marcador, dataDir, banco e subpasta SAF verificados
nativamente. Não executa em com.booknookapp.dev ou com.booknookapp.

## 31. Segurança e privacidade

Build público auditado por nomes de arquivos, strings DEV e precache: sem interface,
executor, bridge, Worker experimental ou fixtures de restauração. Não houve alteração
de entrada/rota pública. Não há merge, replace ou exclusão automática. Não foram
abertos backups pessoais, alteradas instalações existentes ou modificadas versões,
assinaturas, banco pessoal ou migrações. Sem commit/push/release. Publicação continua
bloqueada pelas pendências históricas de privacidade e limites não homologados.

## 32. Pendências e limites da aceitação

- Homologar a interface restoretest em aparelho autorizado: package/certificado/assets,
  SAF, UNKNOWN_SPACE, capa após reabertura, cancelamento real, interrupção e recovery.
- Leitor de tela real, zoom nativo, ergonomia por toque e outros provedores SAF.
- Não foi ensaiada interrupção física/morte de processo em todos os checkpoints da UI;
  regressões injetadas e reabertura automatizada não substituem esse ensaio.
- No Android, a prévia de capa antes do commit indica presença; a imagem é
  consultada após restauração. A prévia Web tem teto de 16 capas/8 MiB.
- Política de limpeza, migração pública do recibo, discos cheios/provedores adicionais,
  >4 GiB, Safari e Web móvel continuam fora da homologação desta entrega.

## 33. Preparação para a Fase 4.4

Há base DEV verificável para planejar validação integrada Backup → Restauração.
A prontidão multiplataforma permanece condicionada à prova física da interface Android
e à matriz restante. Nenhuma funcionalidade da 4.4 foi implementada. Disponibilização
pública exige decisões explícitas sobre recibos/migração, staging, espaço SAF,
concorrência, limites e privacidade. Não remover proteções para facilitar os testes.
