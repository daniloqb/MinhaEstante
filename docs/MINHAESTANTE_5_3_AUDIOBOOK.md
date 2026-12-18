# MinhaEstante 2.0 — Fase 5.3: audiolivros

**Atualização na solicitação da fase 5.4 (14/12/2026):** o usuário relata ter
testado o player no smartphone, com funcionamento muito satisfatório. Esse relato
constitui aceitação geral de uso; não discrimina codecs, capítulos, concorrência
SQLite ou todos os cenários A–M. O player foi preservado. A indicação de reprodução
pendente abaixo descreve a entrega anterior a esse retorno; ver a
[revisão 5.4](MINHAESTANTE_5_4_ESTABILIZACAO.md).

Implementação em **14/12/2026**, na branch `feature/posse-independente`.
**Homologação instalada para testes; reprodução física ainda pendente.** Após
autorização explícita, o APK 32 / 2.0-32 e seu pacote de testes foram gerados e
instalados em 14/12/2026. Os dois testes instrumentados passaram no smartphone.
O aplicativo principal instalado na etapa anterior permanece sem o novo player.
A fase 5.2 e suas alterações foram preservadas.

## Motor e ciclo de vida

Media3 **1.11.1**, versão estável indicada nas
[notas oficiais](https://developer.android.com/jetpack/androidx/releases/media3),
é uma dependência somente dos build types `debug` e `homologation`.
`AudiobookService` contém um único ExoPlayer e uma MediaSession, seguindo o modelo de
[reprodução em segundo plano](https://developer.android.com/media/media3/session/background-playback).
Não há player Web, serviço externo, fonte HTTP ou segundo motor oculto.

O player aceita anexos `audiobook` de formatos MP3/M4A/M4B já previstos no modelo.
Não adiciona MP4. A decodificação efetiva depende do codec e do suporte do aparelho.
Erros de DRM, decodificação ou acesso são apresentados sem alterar o original.

AudioAttributes usa mídia/conteúdo falado; ExoPlayer administra o foco de áudio e
trata saída desconectada. A sessão fornece notificação e controles Android.
O serviço pode continuar sem a Activity, com wake lock de reprodução local.
Pausa, seek e velocidade dos controles do sistema passam pelo mesmo player.
Não foi implementada retomada automática de serviço morto ou troca automática de obra.
Fechar a interface visual conserva a reprodução; Encerrar reprodução faz checkpoint,
libera motor/sessão/descritor e solicita encerramento do serviço.

Reabrir o mesmo anexo na mesma revisão valida o vínculo e reutiliza o motor atual,
preservando o estado de reprodução. Abrir outro encerra e drena a sessão anterior.
Controles externos confiáveis podem controlar a sessão, mas não podem fornecer
media items/URIs arbitrários ou substituir a fonte local validada.

## Arquivos e isolamento

`NativeReaderAccess` foi estendido para o tipo áudio, reutilizando o resolvedor de
catálogo, journal, integridade e lease de leitura existentes. PDF/EPUB conservam a
mesma validação; a extensão também fornece metadados da obra ao serviço.
JavaScript envia somente catálogo/livro/UUID/anexo e intenção de abertura.

O hash/tamanho são verificados pelo engine existente antes da primeira abertura.
O descritor deve permitir seek. `OwnedAudioDataSource` lê incrementalmente uma
duplicata por abertura do extrator, mantendo o descritor principal válido nos seeks.
Não copia o audiolivro para temporário nem transporta seus bytes pela bridge,
SQLite ou localStorage. A verificação inicial de integridade percorre o arquivo;
não é uma promessa de abertura instantânea de mídias multigiB.

O lease de leitura passou a permanecer visível entre instâncias da Activity.
Uma barreira opcional em `CatalogPlaybackLifecycle` solicita parada/checkpoint antes
da prévia/ativação, criação vazia ou exclusão efetiva por troca de contexto.
Ela é chamada fora dos monitores de catálogo/armazenamento para permitir drenar a
fila. O bloqueio existente continua recusando leitores/escritores incompatíveis.
Esse ajuste não implementa novamente o gerenciamento da fase 5.2.

Cada checkpoint revalida seleção nativa, UUID da obra, anexo, referência, hash
registrado, formato e `updated_at`. Uma substituição/remoção invalida o escritor
antigo; callbacks não recebem um novo banco por troca de biblioteca.
Falha de gravação pausa a reprodução e conserva a última posição confirmada.
Não há verificação contínua de hash de todos os bytes durante a audição.

## Posição, Lendo e histórico

`AudioCheckpointStore` é um adaptador nativo do esquema existente para permitir
gravação sem JavaScript em segundo plano. Não cria tabela, migração, biblioteca,
modelo de sessão ou formato de backup novo.

Uma fila serial grava `reader_positions.location_type='audio_seconds'` e, somente
se já existir um acompanhamento de áudio correspondente, atualiza
`reading_tracking.current_value/total_value/chapter`. As duas mudanças compartilham
a mesma transação SQLite, com parâmetros posicionais e validação de revisão.
INSERT OR IGNORE seguido de UPDATE preserva a identidade da posição e evita exigir
UPSERT recente em Android API 24.

Checkpoints periódicos: **10 segundos** enquanto há reprodução. Pausa, seek,
encerramento, fechamento visual, eventos do motor e temporizador solicitam saves
adicionais. Os controles de pausa/seek não descartam a posição final apenas porque
um checkpoint anterior ainda está na fila. O tempo visual vem do motor, sem SQL
a cada atualização de tela; os cards consultam valores confirmados no banco.
Após morte do processo, somente o último commit concluído pode ser retomado.

Ouvir não cria acompanhamento, sessão histórica nem muda `status_leitura`.
O fluxo Acompanhar leitura continua sendo o existente. Ao selecionar áudio, pode
reutilizar a última posição válida; não duplica o vínculo da obra.
Cards mostram tempo, total conhecido e percentual calculável, com Continuar ouvindo
na homologação. Progresso manual continua disponível. Parar de acompanhar conserva
livro, anexo e posição e registra o evento terminal pelo serviço existente.
Quando a origem é um checkpoint nativo confirmado, o evento usa `reader_device`;
atualizações manuais continuam usando `manual`. Não se abre uma sessão histórica
indefinida nem se cria evento a cada atualização técnica. Chegar ao fim do áudio
não marca a obra como Lido.

## Interface, capítulos e temporizador

`AudioPlayerAction` exibe capa/título/autores, tempo/duração, slider, play/pause,
saltos de 15 segundos, velocidades **0,75 / 1 / 1,25 / 1,5 / 1,75 / 2×** e retorno ao
app ou encerramento. A velocidade é preferência nativa, sem modificar o arquivo.
Textos incluídos nos seis idiomas existentes.

Capítulos são lidos somente de entradas Media3
[`Chapter`](https://developer.android.com/reference/androidx/media3/extractor/metadata/Chapter),
com tempo reconhecido, nome quando disponível e offset de timeline aplicado.
São recebidos tanto dos tracks como dos eventos de metadados, ordenados e limitados
a 256 entradas. M4A/M4B usam os extratores MP4; MP3 pode usar ID3 CHAP, que implementa
a mesma [interface no Media3 selecionado](https://github.com/androidx/media/blob/1.11.1/libraries/extractor/src/main/java/androidx/media3/extractor/metadata/id3/ChapterFrame.java).
Sem metadados reconhecidos, a lista é ocultada. Não foram fabricados intervalos.
**Nenhum arquivo com capítulos foi validado fisicamente nesta etapa.**

Temporizador nativo: desligado, 15/30/45/60 minutos. Ao expirar, pausa e solicita
checkpoint; não inicia outro arquivo. A contagem é da sessão do serviço e não é
restaurada para reativar áudio após morte do processo.

## Gates e preservação

`AUDIOBOOK_ENABLED` é falso por padrão e no principal; verdadeiro apenas em
DEV/homologação. Classes de `src/audio` e permissões/serviço de mídia são incluídos
somente nesses build types. `MainActivity` registra o plugin apenas nessas identidades.
`__AUDIOBOOK_DEV_BUILD__` faz o mesmo no frontend. O principal mantém as funções
anteriormente autorizadas, sem receber prematuramente o player.

Backup v3 conserva os contratos existentes: posições em segundos, acompanhamentos
de áudio e duração no `total_value` já previsto. Não houve alteração do serializer,
inventário, ZIP, mídia externa, planner ou executor de restauração. Os testes
conferem leitura dos dados produzidos pelos repositórios atuais; não repetem um
ciclo integral de backup/restauração.

## Validação executada

- **17 testes JavaScript aprovados em três arquivos**: `audiobook.test.ts`,
  `reading_tracking.test.ts` e `pdf_reader.test.ts`. Sete são novos. Executam as
  consultas SQL literais do adaptador Kotlin em SQLite desktop real, conferindo
  parâmetros/esquema, atualização do vínculo certo, rollback de posição e tracking,
  identidade estável da posição, remoção do anexo, histórico, ausência de
  acompanhamento implícito, contrato lógico da bridge e idiomas.
- **13 testes JVM aprovados**, zero falhas/erros/ignorados: três novos de
  `AudioPolicyTest` e dez de barreiras/proteções de biblioteca. Verificam regras,
  não reproduzem áudio nem exercitam MediaSession/foco/SAF.
- TypeScript e builds Vite/PWA da homologação, principal e Web público aprovados
  em `/tmp`. Shell EPUB foi compilado como etapa do script existente, sem campanha
  dos leitores ou alteração do shell.
- Kotlin/Java DEV/homologação e compilação do principal aprovados. Manifestos/gates
  auditados: serviço, permissões de reprodução e classes de áudio ausentes do principal;
  capability/interface/bridge presentes na homologação e ausentes dos bundles públicos.
- **Dois testes instrumentados executados e aprovados no smartphone**:
  `AudioCheckpointInstrumentedTest` usa contexto/diretório sintéticos exclusivos
  para SQLite Android (checkpoint/rollback/revisão) e para reabertura de descritores.
  Não toca o banco selecionado ou pessoal. Não é prova do plugin Capacitor SQLite,
  SAF ou reprodução real. Execução filtrada para essa classe:
  `OK (2 tests)`. O opt-in Gradle `audioHomologationTests` seleciona a homologação e
  exclui as suítes antigas que exigem outro pacote ou catálogo de teste.
- APK **com.booknookapp.homolog**, 32 / 2.0-32, instalado e relido com SHA-256
  `8ec46f25bfe6cff528edede448836456f6a4120eb44ded6bcfe1ae3192e70c23`.
  Compilação/assinatura, assets/marker/serviço de áudio auditados; abertura COLD
  com `Status: ok` e Home carregada conferida visualmente. Homologação deixada
  aberta para testes. A versão 32 já estava configurada antes desta geração.
  O principal conserva versão 31 / 2.0-31, metadados de instalação e APK idênticos
  aos anteriores; nenhum banco pessoal foi usado como fixture.
- `git diff --check` aprovado. Sem suíte completa, cap sync, AAB,
  exclusão de biblioteca, dados pessoais de teste,
  limpeza global, commit, push ou publicação.

## Respostas A–M

| Item | Estado e evidência |
| --- | --- |
| A — Player Android funcional? | Motor, serviço e UI implementados/compilados; funcionamento físico ainda não comprovado. |
| B — MP3/M4A/M4B? | Aceitos pelos contratos e encaminhados ao Media3. Nenhum foi reproduzido no aparelho nesta etapa. |
| C — Controles e velocidade? | Implementados; regras testadas em JVM. Motor/UI ainda precisam do cenário físico A. |
| D — Segundo plano/tela bloqueada? | Serviço, sessão, foco e permissões implementados. Cenário físico B pendente. |
| E — Controles Android? | MediaSession e notificação do serviço implementadas. Bluetooth, lock screen, chamadas e foco não exercitados fisicamente. |
| F — Posição? | Checkpoint, rollback e recusa de revisão obsoleta aprovados em SQLite Android com fixture isolada. Checkpoints durante reprodução e encerramento real de processo pendentes. |
| G — Independência? | SQL/testes confirmam ausência de acompanhamento/sessões/status implícitos. Falta o ciclo físico. |
| H — Lendo? | Atualização do vínculo explícito, tempo/percentual e Continuar ouvindo implementados. Regras/repositórios testados; UI física pendente. |
| I — Parar acompanhamento? | Preservação de anexo/posição/livro e evento terminal conferida em SQLite desktop. Sem novo ensaio físico. |
| J — Biblioteca ativa? | IDs lógicos, ownership, revisão, seleção e barreira nativa implementados. Troca concorrente real com áudio pendente. |
| K — Capítulos? | Integração com metadados Chapter/ID3 implementada; nenhum capítulo aprovado fisicamente. |
| L — Backup v3? | Esquema/contratos preservados; sem formato novo ou reimplementação. Não se repetiu a homologação completa. |
| M — Limites? | Execução física, codecs reais, SAF/seek/permissões, controles/foco/Bluetooth, gravação concorrente com o plugin SQLite, kill do serviço e capítulos. |

## Próxima validação física

A geração e instalação **somente da homologação e do pacote de testes** foram
autorizadas e concluídas. A homologação está disponível no smartphone para os
cenários A–D do prompt com livros/áudios sintéticos. O principal com dados pessoais
não foi fixture nem destino dessa instalação. Os testes instrumentados aprovados
não exercitam o motor Media3 nem os controles do player.

Conferir MP3, M4A e M4B reais; pausa/seek/velocidade, checkpoints e reabertura;
segundo plano/tela bloqueada/controles/foco; inclusão/parada explícitas em Lendo;
troca segura de catálogo. Capítulos somente com arquivo que realmente os contenha.
Sem esses ensaios, **não encerrar a fase como homologada no Android**.

Logs/evidências locais: `/tmp/minhaestante-53-tests.log`,
`/tmp/minhaestante-53-lint-verified.log`,
`/tmp/minhaestante-53-homologation-web-final.log`,
`/tmp/minhaestante-53-homologation-verified.log`,
`/tmp/minhaestante-53-checkpoints-final.log`,
`/tmp/minhaestante-53-instrumentation-verified.log`,
`/tmp/minhaestante-53-release-gate-native.log`,
`/tmp/minhaestante-53-gate-audit.json` e
`/tmp/minhaestante-53-native-gate-audit.json`.
Geração/instalação: `/tmp/minhaestante-53-apk-build.log`,
`/tmp/minhaestante-53-test-apk-build.log` e
`/tmp/minhaestante-53-install-0y85bqms` (auditorias, logs de instalação,
`native-tests.log` e conferência dos APKs instalados).
