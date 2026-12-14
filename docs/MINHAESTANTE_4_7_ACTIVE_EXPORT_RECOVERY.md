# Fase 4.7 — revisão segura de exportações DEV inconclusivas

## Implementação

A área **Operações de exportação pendentes**, nas Configurações normais, consulta
o runtime nativo independentemente de uma sessão de exportação. Mostra operação,
estado traduzido, destino conhecido/desconhecido, presença de recibo, observação do
documento e decisões persistidas. Revisar disponibiliza somente as ações oferecidas
pelo runtime. Erros de acesso não viram sucesso nem desaparecem em um código genérico.

O mesmo motor `SyntheticExportRecovery`/`BackupExportRecoveryPolicy`, introduzido
na 4.4B.1, agora atende também o diretório fixo do DEV ativo. Não aceita caminho,
URI ou banco fornecido pelo JS; identidade exige debug, package, marker e dataDir.
O painel isolado usa a mesma bridge e a mesma política. Não há novo exportador,
formato ZIP ou diretório de journal da biblioteca ativa.

### Encerramento administrativo

A ação **Encerrar tentativa sem confirmar backup** é distinta de reconciliar e de
encerrar uma seleção abandonada. Exige todas estas condições revalidadas no nativo:

- Journal íntegro, pertencente ao escopo, em `failed`/`cancelled`, com destino e sem
  recibo. Outros estados, inclusive escrita interrompida ambígua, continuam bloqueados.
- Nenhuma sessão, callback autorizado, writer ou lease ativo do escopo. A decisão
  reserva o mesmo ownership exclusivo usado pelo writer ativo, ou o lease do
  catálogo isolado. Escritas nativas não podem adquirir essa autorização em paralelo.
- Revisão atual pelo digest do journal; releitura imediatamente antes da decisão;
  confirmação explícita. Nenhuma condição depende de idade ou timeout.
- Gravação AtomicFile de `closed-unconfirmed`, com o journal anterior integral,
  digest, operação/origem, ação, data e condição de exclusão nativa no mesmo registro
  de auditoria já existente. Repetir a decisão lê a auditoria, sem duplicá-la.

O destino externo continua registrado e **não confirmado**. Nada é excluído,
truncado ou declarado backup utilizável. Staging e dados bibliográficos não mudam.
Somente a tentativa termina; nova exportação exige novo UUID e nova escolha SAF.
Um `closed-unconfirmed` sem auditoria válida continua bloqueante.

### Examinar e verificar são ações diferentes

Sem recibo, **Examinar destino sem confirmar backup** exige permissão persistida de
leitura e abre somente o documento registrado. Distingue documento acessível com
bytes, vazio nessa leitura e inacessível. Não analisa um ZIP como backup confirmado,
não fabrica recibo e não modifica journal/documento. Uma falha de acesso não invalida
a prova separada de término da tentativa, mas mantém a saída não confirmada.

Com recibo, reutiliza readback/tamanho/SHA, CRC/SHA de todas as entradas e manifesto
exato. Catálogos isolados também revalidam origem/ownership e podem reconciliar pelo
procedimento anterior. Para o journal ativo, os recibos existentes não registram a
prova nativa de revisão da origem exigida pela reconciliação isolada: a verificação
confirma somente o documento contra o recibo e não oferece `reconcile` sem essa
prova. Não há promoção artificial a `completed`.

O callback SAF conserva a referência privada e tenta persistir a permissão concedida
antes das validações seguintes. Uma recusa de nome ou sessão não oculta um documento
conhecido. O exportador 4.2B e seus gates de novo nome, documento vazio, streaming,
CRC/SHA, snapshot e confirmação continuam sendo reutilizados.

## Evidências e estado da entrega

Antes de qualquer decisão: journal histórico
`backup-5e1ff0c8-531a-4d0d-86ee-e689f9c8cd30` novamente conferido somente para leitura:
`failed/CONFLICT`, destino conhecido, sem recibo/contexto antigo. SHA dos bytes
`70a44b8f4e755d9c1f68920335aed7b4ddc0af0a7e2ea00183f744908b4c9142`.
Não se infere a causa original do código genérico. Nenhuma decisão sobre esse
journal é autorizada automaticamente pelos testes sintéticos.

Os três arquivos externos do catálogo sintético C anterior não estavam mais nos
seus destinos registrados nesta execução; o runtime manteve integridade indisponível.
Esse catálogo e seus journals foram preservados. A nova prova usa outro destino
isolado e uma cópia conferida do ZIP sintético da 4.6, sem reparar/reimportar por cima.

Evidências sanitizadas em `/tmp/minhaestante-47-evidence/`, fora do Git. Linha de base
`before.json`: SHA do SQLite ativo, hashes de 255 arquivos preexistentes e valores de
31 vínculos SAF. Nenhum backup real ou conteúdo bibliográfico pessoal foi copiado.

Regressão final: 1.126 Vitest/52 arquivos, 125 JVM aprovados/três condicionais
ignorados, TypeScript, builds público/DEV e compilação Android aprovados. O build
público não contém os marcadores da recuperação DEV. APK somente DEV, versão
31/2.0-31 e certificado existentes preservados. Sem commit/push/release.

### Prova física sintética pelas Configurações

Catálogo novo `3c7e35e9-f87e-41f9-8d83-3b882f26544f`: dois livros, uma capa,
EPUB/PDF/MP3 e histórico 1/1/1, restaurados e verificados pela tela normal.

- Seleção ativa: revisão retornou lease ocupado, nenhuma ação, `newExportAllowed`
  falso. Chamada direta de encerramento foi recusada com `CONFLICT` sem transição.
- A primeira tentativa prevista para recusa de nome retornou o nome original pelo
  SAF e produziu um ZIP válido só de e-books. Foi preservado e não foi contado
  como caso inconclusivo.
- Na tentativa `backup-a766ee1c-4182-449b-b4fd-6cf98a9e353c`, a falha DEV de escrita
  **já existente** foi armada somente para a sessão/UUID sintéticos. O seletor e o
  coordenador foram os normais; journal/recibo não foram fabricados. Resultado:
  `failed/DESTINATION_WRITE`, destino conhecido, sem recibo, parcial real de
  **1.043 bytes**, SHA `a62ee9d9c6ae21aa7bdebb98222c55853703d344289c9911ae028e41accc2ff5`.
- Botões reais: Revisar operação → Examinar destino → Encerrar tentativa sem
  confirmar backup → Confirmar decisão. Leitura persistida constatou documento
  acessível, sem declarar backup válido. A seleção v2 ficou bloqueada antes da
  decisão e habilitada depois. Resultado `closed-unconfirmed`, uma auditoria e o
  journal anterior semanticamente idêntico integralmente preservado. Documento
  parcial manteve tamanho/SHA, nenhuma mídia/livro foi alterado.
- Repetição nativa da mesma decisão e nova repetição após atualizar/reabrir:
  sucesso idempotente, uma auditoria. O UUID antigo foi recusado com `CONFLICT`
  **antes** de abrir seletor em uma nova sessão, que foi fechada normalmente.
- Nova exportação independente `backup-4caa1ced-4d8f-42ca-bf1f-d94f7f2fe60b`:
  **4.484 bytes**, SHA
  `254ca220f6622327df1f7149915d3811d66bcd8ec678c88226508482a88ac828`.
  Documento externo igual ao recibo, CRC/SHA de todas as entradas corretos,
  manifesto exato, EPUB/PDF/MP3 e histórico 1/1/1. Todas as tentativas mantiveram
  a mesma revisão nativa da origem. Reabertura: biblioteca com integridade
  confirmada, auditoria persistida e nova exportação permitida.
- Foi corrigida uma apresentação desatualizada descoberta no aparelho: a revisão
  agora se atualiza automaticamente quando muda a lista de pendências, evitando
  mostrar a consulta anterior após uma falha nova.

Conferência anterior à decisão real: SQLite ativo, 255 arquivos preexistentes,
31 vínculos SAF e bytes do journal histórico inalterados. Os novos registros e
arquivos sintéticos foram adicionados sem sobrescrever os anteriores.

Evidências principais: `active-attempt-refused.json`, `unconfirmed-private-before.json`,
`unconfirmed-inspected-ui.json`, `synthetic-confirmation.json`,
`synthetic-retired-ui.json`, `synthetic-retired-native.json`,
`synthetic-reopened-repeat.json`, `old-operation-refused.json`,
`new-independent-external.json`, `synthetic-final-ui.json` e
`preservation-before-real-decision.json`. ZIP sintético somente em `/tmp`.

### Biblioteca ativa — decisão manual persistida e correção da tela

A confirmação manual real chegou ao nativo com sucesso, capturada somente com
`action: retire`, `confirmed: true`, `status: success`, sem conteúdo privado. O
journal histórico está em **`closed-unconfirmed`**, com **uma auditoria**, destino
registrado inalterado e nenhum recibo. O journal anterior integral é semanticamente
idêntico ao da linha de base. SHA atual do registro auditado:
`045f01f3b08c9c0febccb3ea1d04bb7d692472b9b7f591fd9cfccc8ce6be41d2`.
O encerramento ocorreu por ação manual do usuário; o agente não executou uma
confirmação positiva sobre esse journal. Nenhuma nova confirmação é necessária.
A saída antiga permanece não confirmada e sem permissão persistida de leitura.

O usuário informou **Recuperação de Tela** após a confirmação. A gravação nativa
foi distinguida da falha de apresentação: uma conferência anterior ainda mostrava
`failed`; uma ação manual posterior capturada retornou sucesso e a auditoria acima
foi comprovada. Não se atribui o estado anterior a uma decisão já gravada.

Não foi obtido stack conclusivo da ocorrência anterior. A revisão de leitura
posterior exibiu a decisão corretamente sem reproduzir a tela de erro. Foi removida
uma fragilidade concreta: mudar a lista de pendências reinicializava serviço,
resultado e diálogo enquanto a ação terminava. Agora atualização de lista preserva
o painel/diálogo, ignora respostas de leitura anteriores à ação e conserva o
resultado nativo mesmo quando uma atualização posterior falha. Motivos nativos
seguros permanecem disponíveis para mensagens; detalhes arbitrários são descartados.
Os botões têm alvo mínimo de 44 px e a confirmação recebe foco.

Regressão dirigida em Chrome real, perfil temporário e bridge simulada inteiramente
sintética: diálogo e mesmo painel sobreviveram à atualização de lista; uma decisão
simulada foi entregue uma vez; falha posterior de refresh manteve a decisão visível
sem ErrorBoundary. Botão de 44 px e foco conferidos. Isso é teste de interface com
bridge simulada, não nova prova nativa. Evidência: `followup-browser-regression.json`.
Vitest completo final: 1.126 aprovados; TypeScript, build público e compilação/APK
DEV aprovados. Fontes Kotlin não mudaram em relação aos 125 JVM aprovados/três
condicionais ignorados da execução anterior.

Após o usuário reconectar o USB, o APK final foi novamente auditado e instalado
somente em `com.booknookapp.dev` com `install --no-streaming -r`, preservando dados,
versão e certificado. A tela normal reabriu sem Recuperação de Tela e mostrou a
decisão histórica, uma auditoria e nova exportação permitida. A decisão não foi
reaplicada. Isso comprova a apresentação após a atualização, sem atribuir uma causa
única à ocorrência anterior cujo stack não foi recuperado.

### Nova exportação da biblioteca ativa

Pelas Configurações normais, ambas as categorias foram selecionadas. A prévia real
apresentou **231 livros, 228 capas e zero anexos digitais registrados**; nenhuma
categoria ou anexo foi inventado para a biblioteca pessoal. EPUB/PDF/MP3 foram
comprovados separadamente na origem sintética acima.

O usuário salvou pelo SAF um documento novo, operação
`backup-950908dd-babd-43d8-ab47-c368f2a01018`. Resultado visível:
**Backup concluído. Integridade verificada.** ZIP de **4.667.720 bytes**, SHA-256
`659c3e10178fc59adf508a1d0f10010ce909a2ba82ed258d68520dd938f46804`.
O pipeline existente releu o documento externo, comparou tamanho/SHA do ZIP e
inspecionou CRC/SHA/tamanho de todas as entradas contra os valores esperados,
incluindo o manifesto, antes da confirmação. Essa é a verificação nativa do fluxo
normal; não se apresenta como uma segunda inspeção independente em Node. Nenhum
ZIP, manifesto ou conteúdo bibliográfico pessoal foi copiado para o computador.

Após encerrar e reabrir somente o DEV: nova operação **`completed`**, sem bloqueio;
histórica **`closed-unconfirmed`**, uma auditoria, sem recibo e sem ações; revisão
nativa **`READY`**, `newExportAllowed: true`, sem tela de erro. A saída histórica
permanece não confirmada e preservada; o backup novo é uma operação independente.

Conferência final: SHA do SQLite ativo idêntico à linha de base, **254 outros
arquivos preexistentes** idênticos e **31 vínculos SAF** conservados. Dos 255 arquivos
iniciais, somente o journal histórico autorizado mudou, mantendo o SHA auditado
acima e o journal anterior integral. Produção mantém versão 31/2.0-31 e última
atualização de 25/10/2026 às 19:04:33. O backup não alterou o domínio bibliográfico.

Evidências sanitizadas: `followup-installed-native.json`, `active-new-preview.json`,
`active-new-result.json`, `active-after-export.json`, `final-reopened.json`,
`final-preservation.json` e `final-production-package.json`.

**Fase 4.7 concluída no escopo Android DEV.** A: revisão/decisão integrada às
Configurações; B: recuperação sintética auditada e persistente; C: ZIP novo sintético
com mídias e ZIP novo da biblioteca ativa verificados; D: decisão histórica manual
persistida e biblioteca ativa efetivamente livre para nova exportação.

Evidências adicionais: `confirmation-event-trace.json`,
`real-manual-decision-native.json` e `real-confirmation-diagnostic.json`. O último
exerceu somente `confirmed=false` e recebeu `CONFIRMATION_REQUIRED`, antes de qualquer
gravação; não foi usado como confirmação real nem alterou o journal.

Não há ativação de catálogo, merge/replace, reset, limpeza de staging, exclusão SAF,
publicação, migração pessoal ou alteração de produção. Cap sync dos assets normais
não foi executado. As limitações de receipt/prova de origem e de permissão SAF
acima são concretas; outros providers não receberam nova campanha nesta fase.
