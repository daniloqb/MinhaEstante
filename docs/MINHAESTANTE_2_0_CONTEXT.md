# MinhaEstante — contexto de continuidade para agentes de programação

## Continuidade 2.1.6 — estabilização — 17/12/2026

As fases locais 2.1.3–2.1.5 e a preparação 2.1.6 estão no workspace, sem commit.
O relatório registra homologação instalada em **34 / 2.1**. Nesta retomada,
65 testes dirigidos da Jornada, TypeScript e bundles Web/homologação/EPUB passaram.
Após autorização explícita adicional, gerado e atualizado **somente o pacote de
testes** `com.booknookapp.homolog.test`. O runner corrigido passou no Xiaomi:
**três testes nativos aprovados**, incluindo CRUD dos quatro tipos, Unicode,
rollback pela bridge Capacitor, rascunho após erro, reflexão inspirada, citação
autorizada na Home, reabertura, integridade e isolamento entre bibliotecas.
Duas bibliotecas sintéticas criadas e conservadas; seleção inicial restaurada.
Hashes e metadados dos APKs principal e homologação idênticos antes/depois,
sem novo APK do aplicativo, AAB, versão, limpeza ou acesso direto a textos pessoais.
O bloqueio anterior de empacotamento foi resolvido pela autorização do usuário.
Leitores contextuais, SAF v4 e os demais cenários manuais continuam pendentes;
não declarar homologação integral 2.1.6.
[Resultados, ajuste e pendências 2.1.6](MINHAESTANTE_2_1_6_ESTABILIZACAO.md#continuação-física--17122026).

## Continuidade 2.1.1A — Backup escalável — 16/12/2026

Nesta branch de desenvolvimento, a fundação 2.1.1 usa SQLite v3 e a nova exportação
usa pasta v4 com Jornada obrigatória em JSONL particionado. A leitura dos backups
v3 antigos, com ou sem extensão embutida, é preservada. As quotas antigas de JSON/
linhas não se aplicam à Jornada externa. Dados pessoais, release 2.0-33 e fases
anteriores preservados; nenhuma tela Minha Jornada iniciada. Testes locais,
compilação e interoperabilidade passaram; homologação Android física pendente.
[Contrato e resultados 2.1.1A](MINHAESTANTE_2_1_1A_BACKUP_ESCALAVEL.md).

## Fase 5.6 — associação, progresso EPUB e navegação — 16/12/2026

**Atualização posterior autorizada:** homologação instalada em **33 / 2.0-33**,
assinatura/primeira instalação/diretório de dados preservados. APK auditado e
relido idêntico (`b7ee78cc6cd560b9fa42f302101f7368ab759801fc39f41b4cff1d998c21e587`),
17.116.527 bytes; abertura COLD e processo ativo. Principal consultado na
32 / 2.0-32 (base + três splits), APKs/metadados intactos. Sem cenário funcional
A–E ou banco privado. Configuração nativa agora 33 / 2.0-33; pipeline `build:aab
-- --version-code 33 --version-name 2.0-33 --check` aprovado: 1.307 testes JS,
188 JVM aprovados/quatro ignorados, builds/sync/compilação/auditoria Release.
Para gerar depois: `npm run build:aab`, senhas só no terminal; novo AAB não gerado
nem publicado. Conferir código ainda não usado na Play Console antes do upload.
O parágrafo seguinte descreve a entrega inicial anterior à instalação.

Implementação local preparada para homologação, sem APK/instalação/publicação ou
mudança de versão. Cancelar operação encerra o recibo existente com preservação
de anexos confirmados e bloqueio de callbacks tardios; fontes com falha não são
reprocessadas no bootstrap. EPUB calcula localizações textuais e percentual com
epub.js 0.3.93, mantém CFI como âncora e usa os campos de tracking existentes,
sem migração. Rodapé e card mostram progresso; Ir para página no PDF e percentual
no EPUB reutilizam navegação e fixam o overlay durante o diálogo. Índice em memória
por abertura; posição visitada segue o modelo atual, sem maior avanço inventado.
210 testes JS/42 JVM, TypeScript, builds e Chrome sintético aprovados; não equivalem
a homologação Android. Sem nova campanha de backup/bibliotecas/player.
[Resultados A–O e limites](MINHAESTANTE_5_6_ASSOCIACAO_PROGRESSO_NAVEGACAO.md).

## Fase 5.5.2 — Estante e filtros por aba — 16/12/2026

**Concluída e aceita pelo usuário em 16/12/2026**, após atualização autorizada da
homologação; retorno: “tudo funcionou corretamente”.
`ShelfTabs`/`ShelfTabButton` reutilizam a barra e os contadores existentes na ordem
Meus Livros → Lendo → Lido → Quero Ler → Emprestado. Lendo conserva gate/serviço;
só o botão muda para o contador comum, sem parênteses. Critérios das abas intactos.

Nenhum + modo Capas usa grade responsiva com o mesmo `BookCoverView` 108 × 160;
Ano/Autor/Gênero conservam prateleiras horizontais e Lista continua disponível.
Predicados, ordenação e agrupamento foram extraídos sem mudar seus corpos.
BookStorage persiste modo, grupo, ordem e demais filtros por catálogo/aba após
resolver o catálogo no bootstrap. Meus Livros/Quero Ler iniciam Nenhum/Título;
Lido Ano/Data de leitura. Preferências globais antigas migram uma vez apenas
para Meus Livros do catálogo original, preservando escolhas/keys antigas sem
impor esses valores às outras abas/bibliotecas. Emprestados lembra busca e
Ativos/Histórico. Atalhos da Home conservam os filtros próprios da aba.

14 testes dirigidos, TypeScript, builds público/homologação/shell e tarefas
Kotlin/Java aprovados. Chrome sintético conferiu grade em 390/1024 px,
independência, recarga, busca/atalho e retorno da ficha em 500 px. Não é Android.
Após “instale o apk”, geração/auditoria e atualização da homologação
**32 / 2.0-32**, **16.805.005 bytes**, SHA-256
`f879716fa265de0d91e023794287f780ddfff00e860c373080741fb11d6dffb1`.
Success, APK relido idêntico, abertura COLD, versão/certificado/instalação original
preservados; principal com APK/metadados inalterados. Observação somente de leitura
confirmou a sequência de abas na árvore de acessibilidade, contador Lendo sem
parênteses e capas em duas colunas. O agente não alterou preferências nem executou
integralmente os cenários físicos A–E; o aceite do usuário não discrimina esses
cenários. Sem SQL/DDL, mudança de leitor/player/backup/Home dinâmica, cap sync,
AAB, versão/assinatura nova, limpeza, commit ou push. Nenhuma nova fase iniciada.
O briefing atual informa o gerenciamento de bibliotecas como homologado;
não reabrir sua campanha com base em pendências históricas de documentos antigos.
Detalhes e respostas A–M em [5.5.2 — Estante e filtros](MINHAESTANTE_5_5_2_ESTANTE_FILTROS.md).

## Fase 5.5.1 — Home dinâmica — 16/12/2026

**APK gerado/auditado e instalado na homologação em 16/12, por solicitações
explícitas.** Success, hash relido idêntico, abertura Status: ok / COLD e processo
ativo. Cenários funcionais específicos da Home ainda pendentes.
Homologação 32 / 2.0-32, certificado preservado,
16.803.969 bytes, SHA-256
`6b164c8a6efa5a124e2f4fd57e5b0fedafd6519a8806abb78f65f0871c138ddd`.
Os 54 assets Web e quatro do shell conferem com a preparação aprovada. Data
original/diretório de dados preservados; principal 31 / 2.0-31 e seu APK/metadados
inalterados. Sem consulta a banco privado ou cenário funcional novo da Home.
Não apresentar a instalação anterior 5.4 como teste da 5.5.1.
Escopo: alimentação de Em alta entre leitores,
Recomendados para você e Porque você gosta de…; JSX/estilos/cards/ordem preservados.

Repetição diagnosticada: primeira página fixa, perfil limitado a um gênero,
seleção quase constante, padrões inventados e falta de deduplicação entre blocos;
o cache anterior já expirava. Open Library diário/semanal fornece tendências
internacionais com ranks originais; Subjects/Search paginados fornecem candidatos
personalizados. Google existente é complemento/fallback bibliográfico opcional,
sem ranking, backend ou IA nesse fluxo. Perfil distingue avaliação, Lido, Quero Ler
e vínculo explícito Lendo; posse não conta. Temas vêm dos gêneros reais, sem criar
interesses para preencher a Home.

`DailyDiscoveryFeed` coordena os três feeds existentes, seleção diária estável por
catálogo/perfil, deduplicação e histórico limitado. Pools 24 h; último válido até
sete dias; 32 registros no novo namespace do cache. Transporte compartilhado com
Lançamentos limita chamadas por origem, corpo/tempo e cooldowns. Locais/cache
aparecem antes da rede; resultado recebido durante rolagem aguarda retorno ao topo.
Revalidação de fonte, troca dos bytes externos e rotação local são fatos distintos.

55 testes JS dirigidos, TypeScript, bundles público/homologação/shell e compilação
Kotlin/Java sem APK aprovados; Chrome isolado sintético verificou os três blocos,
deduplicação, estabilidade, rolagem e cache offline. Isso não é Android nem prova
de que a fonte mudou entre dias. Sem nova campanha de leitores/áudio/backup,
SQL/DDL, versão/assinatura, commit ou push. Regras, fontes, respostas
A–O e limites em [5.5.1 — Home dinâmica](MINHAESTANTE_5_5_1_HOME_DINAMICA.md).

## Fase 5.4 — revisão de estabilidade — 14/12/2026

**Instalação autorizada em 16/12/2026:** `instalar o .apk` autorizou gerar/auditar e
atualizar somente a homologação 32 / 2.0-32. Success, hash relido idêntico, abertura
COLD e processo ativo; certificado, versão, instalação original e dados preservados.
APK `d2554968f618aa7c9c5a6d1b9bcbdbb49a66e84df19212adb886bf086eab017e`,
16.797.897 bytes, já idêntico ao instalado antes da reaplicação. A conferência
supera a suposição anterior de correção ainda não instalada; não se atribui a
presença prévia a uma ação específica. Principal 31 / 2.0-31 com APK/metadados
inalterados. Sem teste funcional novo ou encerramento físico da 5.2.

Retomada em **16/12/2026**: código local preservado; 24 testes JS de bibliotecas,
16 JVM de temporários/ativação/exclusão, TypeScript e build/compilação da
homologação sem APK aprovados. Arquitetura atualizada. ADB sem dispositivos;
o usuário avisará quando conectar. Sem instalação ou cenário físico novo, sem
encerrar a 5.2 ou atribuir a correção ao APK do aparelho. Detalhes no adendo da 5.4.

O usuário relata uso muito satisfatório do audiolivro no smartphone. Preservar
essa aceitação; as pendências físicas específicas abaixo não negam esse relato.
A revisão confirmou os fluxos existentes da 5.2, sem refazê-los. A fase ainda
não está encerrada como homologada: faltam criação vazia/cadastro/reabertura e
exclusão sintética no Android. Não havia aparelho conectado nesta tarefa.

Corrigida localmente a lacuna dos novos temporários EPUB: prova durável antes da
cópia, identidade por catálogo, proteção de leitores vivos, recuperação de cópias
abandonadas na próxima abertura e inventário no executor de exclusão existente.
Temporários legados sem prova continuam preservados e podem consumir a quota;
não foi verificado se existem no aparelho. APK atual conferido na homologação em
16/12; validação funcional da correção ainda pendente.
Sem alteração do player, SQL/backup/visual, APK, versão ou instalação principal.
Diagnóstico, verificações e limites em [5.4 — estabilização](MINHAESTANTE_5_4_ESTABILIZACAO.md).

## Fase 5.3 — áudio preparado para homologação — 14/12/2026

Implementados ExoPlayer/MediaSessionService (Media3 1.11.1), UI de audiolivro,
play/pause/seek/saltos/velocidade, temporizador e capítulos reconhecidos pelo motor.
O serviço grava posições `audio_seconds` e somente vínculos de áudio já acompanhados,
com checkpoints nativos serializados e transação no esquema existente, sem criar
sessões por abertura/reprodução ou mudar status. A identidade/revisão e seleção são
revalidadas; barreira de troca encerra o áudio após drenar o checkpoint. Descritores
duplicados evitam cópia integral e preservam a origem nos seeks.

**Somente DEV/homologação:** o novo gate `AUDIOBOOK_ENABLED` e os source sets/
dependências/manifestos de áudio excluem o player do principal e da Web/PWA. O
principal instalado abaixo não foi atualizado nesta fase. Fase 5.2 preservada.
17 testes JS dirigidos e 13 JVM aprovados; TypeScript, builds/compilações e auditorias
de gates aprovados. Após autorização explícita, a homologação 32 / 2.0-32 e seu
pacote de testes foram gerados e instalados no smartphone. Os dois testes
instrumentados de SQLite/descritores passaram com fixtures exclusivas sintéticas;
abertura COLD aprovada. Principal 31 / 2.0-31 preservado, com metadados e hash do APK
inalterados. Sem campanha de backup/leitores, limpeza ou importação de dados.

Falta validação física do player com áudios/livros sintéticos:
reprodução/codecs, background/tela bloqueada, controles/
foco, checkpoints/kill, Lendo, troca e capítulos. Gravações concorrentes com o plugin
SQLite ainda precisam de prova Android. Não declarar conclusão funcional física.
Detalhes, arquivos e respostas A–M em [5.3 — audiolivros](MINHAESTANTE_5_3_AUDIOBOOK.md).

## Atualização do aplicativo principal — 14/12/2026

Por solicitação explícita, esta versão foi promovida e instalada sobre
`com.booknookapp`, preservando seus dados e a biblioteca selecionada, sem importação
da homologação. Mesmos pacote, certificado, versão 31 / 2.0-31, data original de
instalação e diretório de dados. APK relido igual ao auditado, SHA-256
`fa6d2a019c12cddbb138ef9499585a9409a3a553a35fbe70fc924dc270c81c5d`.
Abertura COLD aprovada; cadastros/capas existentes conferidos na Home.

Os serviços funcionais agora admitem o principal com capability explícita, marker
e sandbox próprios. A geração usa `build_android_primary.sh` / `backupPrimaryAssets`;
`build_android_apk.sh` reutiliza esse caminho. Build Web/PWA padrão e diagnósticos
continuam separados. Sem cap sync, versão nova, troca de biblioteca ou limpeza.
30 testes JavaScript e 33 JVM dirigidos, builds/compilações e auditorias aprovados;
não são testes físicos de criação vazia/exclusão. Essas funções já existiam no código;
o erro de compilação `O_DIRECTORY` foi corrigido e a reabertura automatizada ampliada.
Pendentes os cenários físicos 5.2 e temporários EPUB sem identidade de catálogo.
Detalhes e limites no [relatório 5.2](MINHAESTANTE_5_2_GERENCIAMENTO_BIBLIOTECAS.md).
As restrições históricas abaixo a DEV/homologação descrevem o escopo anterior.

## Consolidação do Backup Híbrido v3 — 10/12/2026

Consolidação funcional concluída no ciclo sintético da homologação: exportação
v3 com CRC/SHA independentes, restauração isolada na Biblioteca restaurada 4,
ativação e persistência após abertura COLD; retorno à biblioteca sintética 2,
preservada. Três acompanhamentos, duas posições, sete sessões e seis progressos
restaurados. Home cancelou uma tentativa incompleta; pasta exclusiva removida
automaticamente, backup concluído relido idêntico e nova operação SAF liberada.
Cancelamento físico ocorreu na preparação, sem interromper commit/cópia grande;
essas bordas permanecem nos testes controlados, sem alegar prova multigiB SAF.

Corrigidos: métricas completas (preparação JS+nativa, total/seleção/processamento),
registro de streams da inspeção no cancelamento e limpeza exclusiva de staging
terminal na recuperação. 19 Vitest e 18 JVM aprovados (dois JVM ignorados),
TypeScript, builds público/homologação/shell, Kotlin/Java e auditoria aprovados.
Após autorização específica, atualização instalada: versão 31 / 2.0-31, certificado
preservado, SHA-256 `76f35724e825f87fadc7c79f8ef9dff80361be660a0774d7a714b917fb1a0ce3`.
Proteção final de close repetido após erro acrescentada por regressão JVM e
instalada sob a mesma autorização; ciclo completo anterior não repetido. Abertura
COLD e biblioteca anterior 2 ativa conferidas na revisão final. Pacote principal
preservado. Sem sync, AAB, commit/push ou limpeza de dados.

Exportação de 51.330 bytes de payload: preparação 2.436 ms, ZIP 86 ms, cópia
752 ms, integridade 1.125 ms; processamento 5.068 ms e total 80.062 ms incluindo
74.994 ms de navegação/criação da pasta no SAF. Não comparar com vazão sustentada
ou com a métrica incompleta anterior. Limites externos: 8 GiB/arquivo e 64 GiB no
código; somente 102 MiB em stream JVM, pequeno conjunto físico nesta validação.

Não repetir campanhas de leitores ou v1/v2. A decisão atual substitui a regra
histórica de ZIP legado como padrão da interface: fluxo normal somente v3,
`dados.zip` com dados/capas e mídias opcionais externas; codecs antigos internos
preservados. Sem conversor legado nesta fase. Contrato, evidências e pendências em
[Backup Híbrido v3](MINHAESTANTE_BACKUP_V3.md).

## Encerramento funcional 5.1B — 10/12/2026

O usuário aceitou o encerramento funcional da fase com as evidências físicas
existentes. Os limites abaixo são de cobertura; não exigem reabrir a fase sem
defeito concreto. O trabalho atual está concentrado no backup v3.

Validação física parcial na homologação existente: físico 40/200 persiste após
abertura COLD; parada preserva livro/posse/status/histórico e nova inclusão funciona.
PDF aberto sem acompanhamento salva somente posição; após inclusão explícita,
posição/card persistem e Continuar leitura retoma a página salva. No complemento,
encerrar o processo com o PDF aberto conservou 8/12. EPUB sintético navega pelo
sumário, altera aparência e conserva a CFI exata exibida na ficha após mudar fonte.
Abertura independente não inicia acompanhamento; inclusão explícita EPUB aprovada.
Integridade nativa SHA/tamanho confirmada antes/depois. Encerramento com EPUB aberto
após checkpoint conservou capítulo 2 e retomada. Três registros sintéticos preservados.
Bundles atuais de homologação e shell reconstruídos em `/tmp`: 55/55 arquivos
idênticos aos do APK instalado. O hash confere com a instalação registrada no
relatório v3 de 09/12; a comparação anterior considerava outro registro 5.1B
da mesma data. Bytecode nativo não comparado. Sem geração/instalação ou código novo.
Cobertura ainda não exercitada: extensão DDL em catálogo Android antigo sem tracking,
concorrência/interrupção durante commit e isolamento na troca de catálogo. Hash externo
independente não medido. Gravação de zoom/navegação PDF analisada em 136 quadros:
sem ciclo persistente observado, com transição branca breve ao carregar página nova;
não é prova exaustiva de ausência de flicker. Não repetir os ensaios
aprovados como se estivessem todos pendentes. Evidências, estado final e limites na
[continuação de 10/12 da 5.1B](MINHAESTANTE_5_1B_LENDO_EPUB.md#continuação-no-aparelho--10122026).
O [complemento físico](MINHAESTANTE_5_1B_LENDO_EPUB.md#complemento-físico-após-retorno-do-usuário--10122026)
registra as verificações posteriores ao retorno “não encontrei [problemas]; continuar”.

## Atualização 5.0C — 01/12/2026

Retomada autorizada: restauração v1 em nova biblioteca Android isolada com ciclo
de vida seguro. O normalizador v1 alimenta o planner/executor/journal/lease/recibo
SQL já existentes, mantendo `format=legacy` e `sourceVersion=1`, sem manifesto v2
fabricado. Início durável precede cópias; commit de livros e recibo é atômico;
recuperação não repete INSERTs. Cancelamento exige ausência de commit, domínio
vazio e escritor encerrado; faltando prova, mantém revisão bloqueante e arquivos.
O callback antigo sem journal foi removido. `legacyLifecycle=true` passa a habilitar
o novo fluxo de verificação e confirmação na homologação. Ativação/exportação
distinguem v1 novo com recibo de v1 histórico, que preserva sua política anterior.
Sem alteração de SQL/DDL/migração, versão, assinatura ou habilitação em produção.

Testes finais, arquivos e limites em
[5.0C — restauração v1](MINHAESTANTE_5_0C_LEGACY_RESTORE_LIFECYCLE.md).
Suíte completa final: **1.174 testes em 57 arquivos**, zero falhas; 146 testes JVM
aprovados e quatro ignorados. Lint, build Web/PWA, sync Android, bundle da homologação
e compilação Kotlin/Java passaram. Testes v1 dirigidos finais: 23 aprovados.
**Pendente:** comprovação física SAF/SQLite Android das datas v1 e das interrupções,
cancelamento concorrente, ativação/reabertura/retorno. Testes desktop, bridge doubles,
JVM e compilação não substituem o aparelho. Nenhum APK/AAB foi gerado ou instalado
nesta tarefa; sem commit/push, reset ou exclusão de dados. O bloqueio v1 descrito
em 5.0B abaixo é histórico, superado no código, ainda sem validação física nova.

**Instalação posterior autorizada (01/12):** o usuário pediu instalar no smartphone.
APK de homologação gerado/auditado e instalado com `Success`, versão 31 / 2.0-31,
assinatura existente. O aparelho conectado não tinha a homologação: instalação nova
separada, sem substituir `com.booknookapp`. Abertura da MainActivity com `Status: ok`;
processo ativo. Sem importação/restauração, teste físico v1 ou troca de biblioteca.
Detalhes e SHA-256 na seção de instalação de 5.0C. Sem limpeza, commit ou push.

**Compatibilidade v1 posterior (01/12):** um ZIP privado autorizado reproduziu
`NON_PORTABLE_FIELD / books.capaUrl`: o exportador antigo repetia o caminho local
da capa na URL de exibição. O normalizador v1 agora limpa apenas essa repetição
exata; capa segura/presente no ZIP, CRC/SHA e demais gates continuam obrigatórios,
sem mudar a validação v2. Regressões sintéticas cobrem restauração/auditoria e
recusa de URL diferente, capa ausente e caminho inseguro. Foi entregue uma cópia
ZIP v1 compatível com o app já instalado, alterando só URLs redundantes; dados e
bytes das outras entradas foram comparados, original preservado fora do repositório.
O próprio original passa com o código corrigido; a cópia passou no validador
anterior e no inspetor Kotlin em JVM. Sem novo APK ou importação pessoal no aparelho;
teste físico dessa restauração permanece pendente. Detalhes na seção final de 5.0C.
Suíte completa após a correção: **1.178 testes aprovados em 57 arquivos**, zero
falhas; lint, build e sync Capacitor também aprovados. Sem commit ou push.

## Atualização 5.0B — 29/11/2026

Variante funcional `homologation` / `com.booknookapp.homolog`, isolada de produção e
DEV. Serviços compartilhados em `src/backup`, com capability, identidade/sandbox,
ownership, SAF, seleção, journals e leases. Tetos 101 MiB conteúdo / 104 MiB ZIP /
1.024 entradas. Produção permanece sem os serviços novos. Exportação v2 física SAF
já aprovada com CRC/SHA independentes; não foi repetida nesta continuação.

O complemento de 29/11 autorizou o ciclo de vida e a aposentadoria lógica do cache
`OWNER_MISSING`. O procedimento exige inatividade provada pelos serviços existentes,
registra evidência no registro privado de seleção e conserva os arquivos sem refazer
ownership. A entrada aposentada não é reutilizada e continua no orçamento de cache;
qualquer alteração inesperada volta a bloquear. A origem da ausência segue desconhecida.
O executor v2 descobre pendências entre todos os catálogos, usa o mesmo lease global
e confirma cancelamento somente com I/O drenado, sem commit e domínio vazio. O mesmo
journal guarda a confirmação terminal. Sem replay pré-commit ou conclusão fictícia.

**Ciclo físico v2 concluído:** ZIP sintético ~24,1 MiB/20 entradas → nova Biblioteca
restaurada 6 (C), nove livros, sete capas, dez mídias e histórico 0/1/1 → RECONCILED /
verified → ativação → fechamento/reabertura com C persistida → retorno à Biblioteca
restaurada 3, ativa com nove livros e visualização novamente verificada. A evidência
é funcional/native SAF/SQLite; não é hash externo do SQLite ou comparação completa
de todas as colunas. Nenhum catálogo antigo foi usado como destino ou excluído.

**Limitação v1:** a correção de datas permanece aprovada em testes automatizados.
O importador v1 isolado não registra início no journal v2 e não oferece seu recovery;
`legacyLifecycle=false` na homologação impede nova execução v1 com uma promessa falsa
de encerramento seguro. Inspeção, bibliotecas v1 existentes, exportação padrão e
fluxos públicos legados permanecem. Validação física de datas v1 pendente por esse
contrato; não foi iniciado outro catálogo v1. Sete Vitest e três JVM dirigidos,
compilações e APK homologação verificados; não houve suíte completa/campanha nova.
Autorização de geração/instalação da homologação permanece válida para este escopo;
versão 31 / 2.0-31 e assinatura preservadas. Sem publicação, commit, push ou limpeza.
Detalhes e limitações em [Fase 5.0B, seção J](MINHAESTANTE_5_0B_DISTRIBUTABLE_BACKUP.md#j-ciclo-de-vida-e-conclusão-física-v2--29112026).
Os registros abaixo são históricos.

Atualização de contexto: outubro de 2026. Este documento registra decisões do projeto tomadas ao longo do desenvolvimento. O repositório local e os testes representam o estado real do código. Quando o documento descrever uma funcionalidade como planejada, **não** a presuma implementada.

## Objetivo do produto
O MinhaEstante surgiu como catálogo pessoal para registrar obras, posse, status de leitura e avaliações. Na versão 2.0 passará também a ser repositório de arquivos EPUB/PDF e audiolivros e ferramenta de acompanhamento de leitura. **Não** se pretende construir um concorrente direto do Kindle/Audible; o leitor e o player são recursos opcionais. Web/PWA e Android devem continuar utilizáveis.

## Stack e pontos de atenção
- React + TypeScript + Vite + Tailwind; Android via Capacitor e SQLite nativo (`@capacitor-community/sqlite`).
- Serviços de descoberta incluem Google Books, Open Library e outras integrações; não refatorá-los em tarefas não relacionadas.
- Há landing page de descoberta, Estante, Explorar, Estatísticas, Configurações, cadastro, edição, detalhes, filtros, empréstimos e ZIP de backup.
- O README público pode estar desatualizado; confirme o código e `docs/MINHAESTANTE_2_0_ARCHITECTURE.md`.
- Scripts conhecidos no `package.json`: `npm test`, `npm run lint` (TypeScript), `npm run build`; o build pode mascarar falha de sincronização Android, devido a `cap sync android || true`.

## Estado do desenvolvimento reportado pelo usuário
1. Melhorias de usabilidade da versão 1.1 concluídas.
2. MinhaEstante 2.0, Fase 1, reportada concluída: `BookAttachment`, `ReaderPosition`, `ReadingSession`, `ReadingProgress`; quatro tabelas novas e repositórios; migração SQLite v1→v2; campo `Book.uuid`.
3. Após a Fase 1, foram encontradas falhas graves no ZIP: deslocamento de 27 parâmetros para 25 colunas em `bulkInsert`, coerção indevida de `tenho_fisico`, criação do índice `uuid` antes da migração, deduplicação agressiva e capas corrompidas. A IA reportou correções; o usuário validou a recuperação do backup.
4. Depois apareceu no Android o erro `Execute: Failed in beginTransaction Already in transaction`, afetando todas as gravações. Foi enviado um prompt de correção de transações nativas e **o usuário confirmou que a correção funcionou**. Preserve essa estabilidade.
5. A Fase 2 foi subdividida: **2.1 — contratos e arquitetura**, **2.2A — seleção e permissões Android SAF**, **2.2B — cópia, integridade e recuperação**, **2.2C — integração de anexos e decisões restantes**, **2.3 — armazenamento Web/PWA**. A 2.1 e a 2.2A forneceram os contratos e seletores. A **2.2B implementa cópia gerenciada, SHA-256, journal, recuperação e associação SQLite**, validados no Android DEV. A interface definitiva e o armazenamento Web continuam pendentes. As seções de resultados anteriores são registros históricos; a seção Fase 2.4 ao final e a seção 28 da arquitetura descrevem o estado atual e os limites dos testes.
6. **Posse independente de formatos implementada antes da Fase 2.1.** O campo persistido `tenho_fisico` foi preservado como única fonte de posse, consultado por `isBookOwned`; não foi criada coluna nova. O controle “Possuo este exemplar” funciona para qualquer modalidade. Os identificadores `todos` e `meus_livros` usam somente posse para a aba visual Meus Livros. Formatos e leitura permanecem independentes; registros sem posse/status são preservados. A suíte anterior à 2.1 possui 308 testes aprovados; a compilação Java Android passou na entrega anterior, mas a validação funcional dessas mudanças em dispositivo permanece separada.

## Modelo funcional — decisões consolidadas
### Modalidades
- Um livro pode ter 1, 2 ou 3 modalidades simultaneamente: `fisico`, `ebook`, `audiolivro`.
- Os seletores são toggle; um clique marca, outro desmarca; nunca deixar zero formatos.
- O mesmo comportamento é obrigatório no cadastro, edição, detalhes e fluxo de inclusão a partir de Explorar.

### Posse
- **Modalidade não significa posse.** Livros podem ter sido lidos sem serem possuídos.
- **Posse não deve ser inferida da inclusão de `fisico`, `ebook` ou `audiolivro`.** A caixa “Possuo este exemplar” é independente e controla a participação na aba Meus Livros.
- Preservar `tenho_fisico` como única propriedade persistida de posse, com abstração `isBookOwned`. Não introduzir `possuo_exemplar` nem migração de renomeação nesta evolução contratual.
- `status_leitura` é independente da posse: a pessoa pode marcar Lido, Quero Ler, Lendo ou Abandonado sem possuir o livro.
- Um registro sem posse e sem status não deve ser excluído automaticamente.

### Arquivos digitais
- Até **um** arquivo de e-book (`epub` ou `pdf`) por livro e até **um** arquivo de audiolivro (`mp3`, `m4a` ou `m4b`) por livro. Os dois podem coexistir.
- Anexo digital independe tanto da modalidade quanto da posse.
- Binários fora do SQLite; nele somente metadados, referências opacas e checksums.
- Android: usar SAF (seleção de pasta pelo usuário, permissões persistíveis quando concedidas, tratamento de revogação); evitar `MANAGE_EXTERNAL_STORAGE`; não usar Base64 para arquivos grandes.
- Web/PWA: adaptador próprio, OPFS/IndexedDB conforme suporte e limites.
- A importação, troca e remoção de anexos devem ser seguras ante falhas e interrupções.

### Leitura e audição
- Leitor EPUB/PDF e player de áudio opcionais, offline para arquivos localmente disponíveis.
- Guardar automaticamente última posição visitada por anexo (CFI para EPUB, página para PDF, segundos para áudio).
- **Abrir um arquivo não inicia automaticamente o estado Lendo nem mede leitura efetiva.**
- Acompanhamento é deliberado, incluindo livros físicos sem anexo; pode registrar páginas, percentual ou tempo acompanhado conforme modalidade.
- Releituras devem criar novas sessões sem apagar histórico anterior.
- A futura Home mostrará “Continue lendo” e a Estante terá filtro por anexos.

### Backup
- Backup atual (ZIP de registros/capas) permanece padrão, leve, sem binários EPUB/PDF/áudio.
- Quando a função futura chegar, oferecer dois checkboxes opcionais **desmarcados**: “Incluir arquivos de e-books” e “Incluir arquivos de audiolivros”.
- Metadados de vínculo e progresso devem ser preservados na evolução do esquema, com tratamento explícito para mídia não incluída/restauração em outro aparelho.
- Backup com áudios grandes necessita mecanismo incremental que não faça múltiplas cópias inteiras na memória.
- Compatibilidade do ZIP legado é obrigatória; manifesto do backup tem versionamento independente do esquema SQLite.

## Regressões históricas que não podem voltar
O usuário testou restauração com um ZIP histórico contendo 215 livros, 207 capas, 141 livros possuídos e 74 não possuídos, 97 lidos, 3 Quero Ler e 115 status nenhum. Os formatos do arquivo eram legados, com `formato` e `tenho_fisico`, sem exigir `formatos` nem `uuid`.

- Não forçar `tenho_fisico = true` porque o formato contém `fisico`.
- Não presumir posse de e-book/audiolivro porque o formato está selecionado.
- Verificar alinhamento de colunas e placeholders em INSERT/UPDATE/bulkInsert.
- Não mesclar registros distintos automaticamente por igualdade aproximada de título/autor durante restore de substituição.
- Preservar capas realmente extraídas do ZIP.
- Testar restauração → reexportação → restauração, inclusive UUIDs, status, notas e posse.
- Em Android, não abrir transações automáticas dentro de transações explícitas; serializar operações concorrentes e não executar dentro da transação pertencente a outra operação.
- Não limpar banco ou reinstalar o app para solucionar corrupção; proteger os dados.
- Evitar adicionar o backup pessoal original a um repositório público; usar fixtures sintéticas nos testes distribuídos.

## Fases de desenvolvimento restantes (planejadas)
- **Fase 2.1 (camada contratual criada):** contratos de armazenamento, seleção/configuração explícitas, capacidades, referências opacas, erros, serviço por injeção e plano puro de associação/substituição. Sem I/O real ou integração à interface.
- **Fase 2.2A (implementação criada, validação funcional parcial no aparelho):** plugin Kotlin, seletores SAF, permissões persistíveis, metadados, configuração privada, provedor TypeScript e diagnóstico debug isolado; evidências e cenários pendentes abaixo.
- **Fase 2.2B implementada e testada no Android DEV:** cópia incremental, SHA-256, journal privado durável, recuperação, cancelamento, associação e substituição SQLite; detalhes e pendências abaixo.
- **Fase 2.2C:** interface de anexos, confirmação de substituição/remoção com posições existentes, reconciliação de arquivos já desassociados, limpeza conservadora de journal e testes em outros provedores SAF.
- **Fase 2.3:** provedor Web/PWA, OPFS ou alternativa compatível, quotas, persistência e seleção de origem com ativação do usuário.
- **Fase 3:** associar um e-book e um audiolivro na UI por livro, indicadores e filtros.
- **Fase 4:** backup com inclusão opcional de cada categoria de mídia, restauração de arquivos grandes.
- **Fase 5:** leitor EPUB e visualizador PDF com retomada.
- **Fase 6:** player de áudio, controles e retomada; no Android, avaliar Media3 para segundo plano.
- **Fase 7:** acompanhamento deliberado de leitura, status Lendo, progresso manual/digital, histórico e releituras.
- **Fase 8:** Home/Estatísticas/Continue lendo e refinamentos.
- **Fase 9:** integração, regressão e publicação.

## Resultado da Fase 2.1 — contratos de armazenamento

- Entrada pública: `src/services/storage/digital/index.ts`. Tipos canônicos de anexo/formato permanecem em `src/types/digitalMedia.ts`; `BookAttachment` e seus repositórios não foram duplicados ou alterados.
- `IDigitalStorageProvider` separa armazenamento de `IDigitalStorageInteraction` (seletores explícitos) e da extensão futura `IDigitalStorageRecovery` (pendências, provisórios e confirmação de resolução do journal).
- `DigitalFileStorageService` valida e normaliza metadados/erros, faz preflight de importação e despacha para provedores injetados. A fábrica recebe a plataforma uma vez; nenhum SDK ou provedor real é inicializado. Sem provedor concreto, retorna `PROVIDER_UNAVAILABLE`.
- `SourceFileReference`, `ManagedFileReference` e `LibraryLocationReference` são distintos e serializáveis; tokens efêmeros de leitura não substituem referências persistidas. URIs são opacas e não são convertidas em caminhos. A localização padrão não é identidade do arquivo.
- `StorageCapabilities` diferencia recurso implementado, disponível no ambiente e disponibilidade do provedor; configuração/permissão e acessibilidade de cada arquivo são consultadas separadamente.
- `SelectedDigitalFile` não contém binários nem significa importação concluída. `StoredDigitalFile` representa o contrato de confirmação recuperável pelo provedor, com tamanho e SHA-256. A validação atual é estrutural; nenhum byte é lido ou copiado por essa camada.
- `StorageResult` distingue sucesso, cancelamento e erro tipado, sem propagar mensagens/caminhos privados da bridge. Contratos permitem cópia nativa ou streams, `AbortSignal` e progresso, sem exigir arquivo inteiro em memória JavaScript.
- `planAttachmentChange` produz apenas um plano e reutiliza o argumento de `IBookAttachmentRepository.create`. Um slot ocupado exige substituição explícita com ID esperado. `IDigitalAttachmentCoordinator` é somente interface futura: não existe associação automática, saga, recuperação executável ou gravação em banco nessa camada.
- Posição visitada não é transferida na substituição. A política permanece marcada para decisão na integração. Exclusão física exige intenção e pertencimento ao registro gerenciado; desassociar/excluir livro não chama automaticamente armazenamento.
- Nenhuma tela, SQLite, migração, mutex, transação, backup ZIP ou capa foi alterada. Os novos testes usam fakes exclusivos de metadados e banco em memória; não comprovam SAF/OPFS.
- Validação da entrega 2.1: **378 testes aprovados em 26 arquivos, zero falhas**, sendo **70 novos** de contrato/arquitetura. A suíte anterior de 308 testes permaneceu aprovada, incluindo restauração/reexportação do backup histórico e persistência SQLite desktop isolada. `npm run lint` passou. Build Web/PWA via Vite passou, com aviso de bundle acima de 500 kB; saída em `/tmp`, sem `cap sync`. Não houve teste SAF/OPFS, dispositivo Android ou importação de mídia real nesta fase.
- Orientações e decisões pendentes estão nas seções 14–22 de `docs/MINHAESTANTE_2_0_ARCHITECTURE.md`: bridge Kotlin, registro/journal durável, confirmação sem pressupor rename atômico, recuperação, validação de conteúdo, concorrência na associação e política de posições.

## Fase 2.2A — implementação e limites de validação

- Plugin local `android/app/src/main/java/com/booknookapp/DigitalLibraryStoragePlugin.kt`,
  política pura `SafPolicy.kt`, registro em `MainActivity`, Kotlin 2.2.20 já presente no
  cache do ambiente e JVM 21. A bridge anterior de backup foi preservada.
- Entrada específica `src/services/storage/digital/android/`: `AndroidSafStorageProvider`
  implementa os contratos da 2.1 e usa bridge Capacitor tipada. Núcleo/serviço continuam
  sem dependência do SDK. Nenhuma composição de produção/tela de livro foi modificada.
- Implementados: seleção explícita de pasta/documento, cancelamento, metadados sem bytes,
  consulta de configuração/concessões, distinção de leitura somente, falta/revogação de
  permissão, pasta ausente e provedor indisponível, além de teste explícito de acesso.
- SharedPreferences privado `digital_library_saf_v1`: registro versionado de tokens UUID
  para árvores/origens e pasta ativa. As URIs permanecem nativas. Troca de pasta preserva
  referências e concessões antigas. Origem somente de sessão não promete sobreviver ao
  encerramento; origem com concessão persistida fica no registro privado.
- Permissões SAF persistidas somente com flags de leitura/escrita realmente concedidas e
  flag persistível; toda consulta revalida concessão e acesso do provedor. Não abre seletor
  automaticamente. Flags/capacidades declaradas não equivalem a teste de escrita efetiva.
- Diagnóstico separado em `diagnostics/`, `src/dev/saf/` e config Vite própria. Plugin
  bloqueia escrita diagnóstica sem debug + applicationId `com.booknookapp.dev`. A operação
  cria/lê/exclui somente arquivo próprio de poucos bytes; falha de limpeza fica explícita.
- Build debug passou a usar sufixo `.dev` e nome MinhaEstante DEV; ID, versão e assinatura
  de produção foram preservados. Banco, preferências e dados privados são separados pelo
  sandbox Android. `scripts/build_android_saf_debug.sh` gera somente diagnóstico temporário,
  sem importar assets pessoais ou executar `cap sync`, e não instala automaticamente.
- Manifest original preservado, sem permissões amplas de armazenamento. Manifest mesclado
  também contém biometria e permissão interna AndroidX já provenientes das dependências.
- Importação, cópia definitiva, streaming, SHA-256, leitura em leitor e exclusão gerenciada
  retornam `UNSUPPORTED_OPERATION`; sem associação a `BookAttachment`, alteração de posse,
  formatos, status, posição ou sessões. Sem alterações em SQLite/transações/migrações,
  backup ZIP, capas ou navegação de produção.
- Ajuste compatível de seleção: tamanho zero pode ser informado como metadado; importação
  conhecida como vazia continua bloqueada. Tamanho desconhecido permanece opcional.
- Verificações locais: **413 testes Vitest aprovados em 27 arquivos** (35 novos de bridge
  simulada), quatro testes JVM (três novos SAF + exemplo), tipos, Web/PWA, diagnóstico e
  Gradle debug aprovados. A regressão do backup histórico permanece aprovada. Testes JVM
  e simulados não comprovam concessões SAF no Android.
- Aparelho físico modelo 22101316G/ruby, Android 14/API 34, ADB autorizado. Primeira instalação
  `.dev` recusada pelo Android; nova tentativa confirmada pelo usuário passou. UIDs separados
  e versão/datas da instalação principal preservados. Diagnóstico aberto, plugin registrado
  e bridge real verificada: configuração ausente, rejeição de URI arbitrária, interação
  implícita, formatos vazios e diagnóstico sem pasta, com os códigos esperados. Seleção,
  cancelamento de pasta/documento, troca de pasta e persistência após `force-stop` DEV
  foram confirmados. O teste explícito escreveu/leu/removeu seu temporário antes e depois
  da reabertura. Os cinco formatos foram selecionados e suas origens reconsultadas com
  descritores de leitura após nova abertura. Duas árvores e seis origens permaneceram
  no registro; nenhum anexo foi associado a livro. Os áudios sintéticos são vazios e só
  validam seleção/metadados/acesso, não conteúdo ou reprodução. Reinício do celular
  requer autorização adicional e não foi executado.
- A remoção controlada do PDF sintético revelou cursor nulo classificado incorretamente
  como provedor indisponível. Corrigido: origem sem metadados confere somente descritor,
  sem ler bytes, distinguindo ausência de arquivo de falha de metadados. A atualização
  DEV preservou as preferências; o teste repetido retornou `FILE_NOT_FOUND` real em
  metadados e acesso. O PDF sintético foi restaurado e as seis origens voltaram a passar.
- Pendências nativas: pasta somente leitura, revogação, provedor indisponível e recriação/
  perda do processo durante seletor pendente. Testes simulados/política JVM não substituem
  esses cenários. O encerramento/reabertura após configuração foi efetivamente testado.
- Detalhes, métodos e roteiro manual nas seções 23–24 de `MINHAESTANTE_2_0_ARCHITECTURE.md`.
  Próxima etapa 2.2B: journal, cópia incremental, SHA-256, integridade, progresso/cancelamento
  e recuperação. O registro inicial de seleção não substitui essas garantias.

## Fase 2.2B — implementação e validação Android DEV

- O plugin Kotlin da 2.2A foi ampliado. `DigitalStorageCore.kt` implementa cópia e
  recuperação; `BasicMediaValidation.kt` reconhece estrutura básica dos cinco
  formatos; `AndroidMetadataFiles.kt` usa `AtomicFile` para um journal técnico
  privado, versionado e limitado. Não há nova tabela nem migração SQLite.
- `ContentResolver` lê/escreve em workers com buffer de **64 KiB**, calculando
  SHA-256 incremental. A escrita fecha antes de reabrir e conferir o destino.
  Tamanho observado e hash precisam coincidir; não há Base64 ou binários na bridge,
  banco ou localStorage. Nome físico é UUID; nome original permanece nos metadados.
- Organização na árvore escolhida: `ebooks/` e `audiobooks/`. Cada operação mantém
  sua árvore original; trocar pasta padrão não move os arquivos nem troca sua identidade.
- Journal: `PREPARING`, `CREATING`, `COPYING`, `VERIFYING`, `FILE_READY`, `LINKING`,
  `COMPLETED`, `RECOVERY_REQUIRED`, `DELETING`, `DELETED`, `DISCARDED`.
  Não se presume rename atômico. Documento só é confirmado após hash do destino.
  Se o processo morrer entre criação SAF e gravação da URI privada, `CREATING` sem
  URI permanece pendente: não localizar/apagar por nome presumido.
- `operations.ts` acrescenta a porta de journal e recibos. O provedor TypeScript
  oferece importação, metadados/acesso gerenciado, hash, progresso, cancelamento,
  recuperação e exclusão conservadora pelos contratos existentes.
- `DigitalAttachmentCoordinator.ts` associa arquivos já verificados usando os
  repositórios existentes. O recibo `LINKING` inclui ID/UUID do livro, categoria,
  novo UUID de anexo e identidade esperada do anterior. A transação é curta e
  ocorre depois da cópia. Falha SQLite preserva arquivo novo íntegro, recibo e
  anexo anterior; recuperar reconsulta o banco e é idempotente. Arquivo sem recibo
  é recuperado sem inferir livro.
- O novo método opcional `runIsolatedInTransaction` reutiliza **o mesmo mutex e
  transação nativa existentes** para impedir que coordenadores independentes
  ingressem no contexto transacional de outra chamada. O mecanismo reentrante
  legado, comandos sem transação automática e caminho de rollback foram preservados.
  Não foi criado outro gerenciador de transação.
- Substituir exige intenção/ID esperado; novo anexo tem UUID novo. O antigo vínculo
  volta no rollback e seus bytes são mantidos mesmo após sucesso. Se houver
  `ReaderPosition`, substituir/desassociar é bloqueado com `POSITION_POLICY_REQUIRED`;
  decidir a política na 2.2C. Histórico de sessões não é apagado.
- Desassociar remove somente relação SQLite. Exclusão física exige intenção explícita,
  token próprio conhecido e autorização; nesta fase só permite arquivo que nunca
  recebeu recibo de vínculo. Limpeza de arquivos anteriormente associados fica para
  2.2C. Não apagar origem, documento desconhecido, livro, posse, modalidades ou status.
- Diagnóstico continua exclusivo de `com.booknookapp.dev`, com gate nativo, fontes
  sintéticas e livro isolado. A UI de produção não foi integrada. Não há leitor/player.

**Evidências físicas:** aparelho 22101316G, Android 14/API 34, ADB autorizado.
EPUB/PDF/MP3/M4A/M4B sintéticos não vazios foram copiados, reabertos e verificados;
tracks dos áudios foram reconhecidos nativamente, sem teste de reprodução. EPUB
inválido e extensão PDF com conteúdo EPUB foram rejeitados. E-book e áudio
coexistiram no SQLite DEV e persistiram após encerrar/reabrir; posse, modalidades e
status permaneceram iguais. Substituição com falha injetada no INSERT fez rollback;
recuperação repetida concluiu uma única associação. Concorrência de transações foi
verificada na conexão SQLite nativa: rollback de uma operação não desfez a outra.

PDF de **104.858.276 bytes** passou por cópia, hash de destino e nova verificação.
Cancelamento após cerca de 7 MiB preservou vínculos e permitiu descartar só o parcial
próprio. `force-stop` somente DEV durante cópia, com cerca de 14 MiB no journal,
foi seguido de recuperação dos 100 MiB com mesmo token/hash e sem associação
implícita. Outra chamada com mesmo ID durante cópia retornou `OPERATION_CONFLICT`.
Exclusão de arquivo nunca associado foi idempotente; token/URI desconhecidos,
arquivo já vinculado e ausência de intenção foram recusados. Desassociação removeu
somente o slot escolhido e nova associação restaurou a coexistência.

**Limites:** falhas de leitura/escrita, espaço insuficiente, corrupção transitória
de leitura, tamanho desconhecido, permissão revogada e provedor indisponível foram
exercitados por injeção DEV, com erro esperado, vínculos preservados e recuperação/hash
aprovados após retirar a injeção. Isso não comprova disco realmente cheio,
revogação real ou desconexão física. Pasta somente leitura, outros provedores SAF,
posição existente no Android, reboot e perda de energia permanecem pendentes.
Morte de processo foi real; recuperação com falha de vínculo usou SQLite nativo com
falha de INSERT injetada. Testes JVM/desktop não são descritos como instrumentação.
Os limites de inspeção EPUB/MP4 e a janela `CREATING` estão detalhados na seção 25
da arquitetura, junto à matriz completa de testes.

**Verificação local:** 444 testes Vitest/29 arquivos; 23 testes JVM; TypeScript,
build Vite Web/PWA e Gradle debug. Build Web apresenta aviso de chunk grande já
existente. Sem `cap sync`, release, alteração de versão/assinatura ou commit/push.
O APK DEV usa assets separados e foi auditado sem arquivos pessoais. Existe um
ZIP já rastreado em `public/`, risco preexistente para builds Web comuns: resolver
antes de publicar; não copiar conteúdo privado para relatórios ou novos artefatos.

**Continuidade:** 2.2C deve resolver posição/limpeza/reconciliação e UI de anexos;
Web/PWA precisa de provedor e journal duráveis próprios. Backup permanece ZIP
padrão de livros/capas; mídia futura deve usar duas opções desmarcadas, streaming,
manifesto versionado e restauração que não reutilize tokens SAF de outro aparelho.

## Regras para trabalhar com agentes
- Antes de qualquer tarefa: ler `AGENTS.md`, este documento e código atual. Verificar branch, `git status`, testes e riscos.
- Diferenciar claramente o que foi relatado como concluído, o que está implementado no código e o que foi testado no Android real.
- Aplicar somente o escopo solicitado, sem reescrever o aplicativo.
- Sempre executar testes relevantes e registrar limites de validação.
- Não gerar APK/AAB, não mudar assinatura/versionCode/versionName e não fazer commits/push sem pedido expresso.
- Atualizar este documento apenas quando o usuário confirmar uma mudança de escopo ou uma fase for concluída com evidências.

## Fase 2.2C — atualização de implementação em 26/10/2026

A seção 26 da arquitetura substitui as políticas provisórias de posição e janela
CREATING da 2.2B. O escopo desta entrega é estabilização/segurança, sem interface
definitiva de anexos, leitores, player ou OPFS.

- Substituição idêntica (SHA-256, formato, tamanho e destino verificado) preserva
  IDs do anexo/posição. Conteúdo diferente exige confirmação explícita para
  invalidar posição existente; cascata e novo anexo pertencem à mesma transação.
  Falhas preservam o anexo/posição anterior. Desassociação com posição também exige
  decisão explícita. Sessões, progresso, livro e demais regras não são alterados.
- Journal AtomicFile com mutex explícito; codec v2 compatível com v1. Fingerprint,
  identificador exclusivo e subpasta são persistidos antes da criação SAF. Busca
  conservadora apenas na subpasta registrada; candidato único com identidade,
  tamanho e hash corretos pode ser recuperado. Vazios/renomeados/ambíguos ficam
  pendentes e protegidos. A janela inerente ao SAF **não foi eliminada**.
- Recuperação com recibo reconsulta SQLite. Arquivos preparados sem vínculo também
  revalidam integridade/disponibilidade. Permissão ausente não apaga vínculos.
- Arquivos anteriormente vinculados sem referências atuais entram na fila de
  revisão após recibo COMPLETED. Exclusão física destes permanece protegida,
  aguardando protocolo seguro independente da declaração da WebView e autorização
  explícita. Não há poda automática de journal nem exclusão da origem.
- ZIP pessoal e quatro textos saíram de public após preservação externa privada;
  cópias derivadas foram retiradas. Fixtures padrão agora são sintéticas; a variável
  local `MINHAESTANTE_PRIVATE_BACKUP` permite regressão histórica opcional. Guards
  bloqueiam imports/segredos em publicação e download de pacotes antigos inseguros.
  Rota do keystore removida; injeção de segredo do servidor no bundle removida.
  Histórico Git e distribuições antigas ainda exigem tratamento coordenado.
- Diagnóstico exclusivo DEV permite testar posições, histórico, falhas de INSERT,
  transação/finalização, criação SAF e revogação real. Seletor direciona a pasta
  original quando solicitado por operação DEV; escolher outra árvore não remapeia
  anexos anteriores. A aplicação principal permanece fora dos testes.

Consultar `docs/MINHAESTANTE_2_2C_VALIDATION.md` para resultados atuais, limites reais
e roteiro manual. A próxima fase Web/OPFS pode reutilizar contratos e política de
posições, mas precisa de registro/journal duráveis próprios, quotas e testes reais
no navegador. A política definitiva de descarte e outros provedores SAF continuam
pendentes; não ampliar permissões Android ou pressupor que Web prova Android.

## Fase 2.3 — OPFS em 26/10/2026

Estado: **IMPLEMENTADA COM VALIDAÇÃO PENDENTE**. Ver seção 27 da arquitetura e
`docs/MINHAESTANTE_2_3_OPFS_VALIDATION.md` para evidências/limites atuais.

Web possui provider OPFS, journal IndexedDB e metadados de domínio duráveis.
`createWebDigitalLibrary` reutiliza serviço/coordenador/repositórios da 2.2C e oferece
recuperação inicial. App verifica em segundo plano apenas a biblioteca OPFS já
configurada, sem abrir seletor ou criar namespace implicitamente. O navegador usa snapshot versionado/CAS no IndexedDB;
Android continua no SQLite existente. Não há nova UI definitiva de anexos/leitura.

Intenção e fingerprint precedem mídia; staging/committed usam UUIDs internos, cópia e
SHA-256 incrementais. Confirmar metadados é separado de confirmar bytes. Recuperar
consulta o estado persistido, preserva parciais/divergências e não escolhe livro sem
recibo. Conteúdo idêntico pode reutilizar bytes e preserva identidade/posição; troca
diferente/desassociação seguem confirmação explícita e não apagam histórico deliberado.

Web Locks protege OPFS entre abas. CAS protege o snapshot, inclusive com fallback
seguro de metadados sem Web Locks; OPFS fica explicitamente indisponível nesse caso.
Quota/persistência têm diagnóstico e resultados explícitos; não há fallback de mídia
para memória/localStorage. Lote Web agora atualiza sem clearAll e sem excluir livros
não listados, protegendo anexos/posições. Remoções precisam de fluxo explícito.

Validação: **505 Vitest/31 arquivos**, **32 JVM**, TypeScript e Web/PWA aprovados.
Matrizes reais: Chromium 32 verificações, Chrome Android físico 32, Firefox 31.
Chromium também passou por reload em cópia de 40 MiB, reabertura de perfil, duas abas
e quota real reduzida. Persistência foi negada no Chromium/Chrome Android e tratada;
a solicitação interativa Firefox permanece pendente. Safari/PWA instalada ausentes.
Não chamar testes simulados de navegador real nem JVM de instrumentação Android.

Staging/recibos seguem retidos, sem exclusão física automática; descarte/compactação
segura e testes de evicção/perda de energia continuam pendentes. Validação de formato
é estrutural, sem leitor/player ou prova de reprodução. Não houve APK/AAB, alteração
Kotlin/assinatura/permissões, cap sync, commit ou push. Pendências de histórico e
pacotes antigos da 2.2C continuam separadas e suas proteções foram preservadas.

## Fase 2.4 — integração e conformidade multiplataforma (26/10/2026)

Estado atual: implementação integrada e apta a receber a interface da Fase 3 nos
ambientes ensaiados; publicação bloqueada por privacidade histórica. Relatório e
matriz vigentes: [MINHAESTANTE_2_4_CROSS_PLATFORM_VALIDATION.md](MINHAESTANTE_2_4_CROSS_PLATFORM_VALIDATION.md).
As seções anteriores preservam os resultados de cada entrega, sem presumir encerradas
pendências Android da 2.2C por causa da implementação Web posterior.

- `platform.ts` concentra a seleção lazy SAF Android / OPFS Web e injeção explícita;
  `composeDigitalLibrary.ts` reutiliza serviço/coordenador; `startup.ts` centraliza a
  recuperação. Sem provider duplicado na composição, registro nativo na importação
  do seletor ou fallback silencioso para memória. Acesso revogado não dispara cópia.
- Auditoria confirmou catálogo/anexos/posições/sessões Web duráveis em IndexedDB pelo
  adaptador da 2.3. Testes PWA optativos usam o mesmo banco/namespace da aplicação,
  apenas em origens/perfis de teste. SQLite nativo e esquema ficaram preservados.
- 531 Vitest/33 arquivos, 32 JVM, TypeScript e builds Web/PWA/debug aprovados.
  Backup privado externo: nove testes, 215 livros/207 capas/141 possuídos/97 lidos.
  Mesma suíte runtime: 48/48 em cada SAF Android físico, Chromium, Chrome Android
  físico e Firefox; doubles não foram contabilizados como evidência física.
- Nativo: encerramento/reabertura preservou UUID, EPUB+MP3, posições e histórico;
  SHA dos dois anexos aprovado. Morte durante cópia de 100 MiB e recuperação duas
  vezes, concorrência do mesmo anexo e regressão real SQLite também aprovadas.
- PWA desktop realmente instalada: 48 checks na revisão final, fechar/relançar a
  instalação, offline na mesma sessão e atualizações de SW preservaram dados/hash.
  PWA Android instalada/reaberta pelo usuário através do ícone: standalone real,
  EPUB+MP3/posições/UUID preservados, offline com shell e hashes aprovados; atualização
  do SW mobile em primeiro plano também preservou o snapshot e o hash.
- Firefox: 48 checks, reload/hash/quota aprovados; pedido persist pendente em headless,
  sem simular concessão. Safari real ausente; roteiro/capability checks no relatório.
- Quota real reduzida e duas abas novamente ensaiadas no Chromium: domínio intacto,
  erro explícito/novo acesso após quota restaurada; conflito preservou posição vencedora.
- Retenção ganhou consulta somente de leitura. Staging/versões/recibos permanecem;
  nenhuma limpeza automática. Custo pode superar duas cópias por conteúdo.
- Pendências SAF: cancelamento efetivo do seletor, somente leitura, provedor removível,
  reboot e candidato completo sem URI continuam sem nova comprovação física.
  Evicção/perda de energia/documento definitivamente ausente não foram provocados.
- Há cinco commits com imports privados e 21 pacotes antigos afetados preservados;
  proteções HTTP/build continuam. Não reescrever histórico nem redistribuir pacotes.
  Plano de saneamento e investigação de eventual exposição de assinatura é externo.
- Fase 3 pode usar seleção/importação/progresso/associação/substituição/desassociação,
  consulta de acesso e erros tipados. `readAccess` nativo continua indisponível e exige
  capability gate. Nenhum leitor/player ou UI de anexos foi criado. Backup ZIP não
  inclui mídias; restauração de EPUB/PDF/áudio continua reservada à Fase 4.

APK debug DEV foi compilado/atualizado com autorização expressa desta tarefa;
produção preservou versão/data de atualização. Sem release, cap sync, alterações de
versão/assinatura, limpeza de dados, reboot, commit ou push.

## Interface inicial da Fase 3 — DEV (27/10/2026)

Registro da entrega 3.1; a evolução de gerenciamento está na seção 3.2 abaixo.

A interface em desenvolvimento nos detalhes de livro salvo permite adicionar um
e-book e um audiolivro usando a composição da Fase 2.4. Permanece restrita a DEV
local ou Android com gate nativo de debug; o build público exclui seu chunk.
Categorias ocupadas são somente consultadas. Não há substituição/desassociação,
filtros, leitor/player nem encerramento da Fase 3 nesta entrega.

Continuação validada com 570 testes, TypeScript e builds Web/PWA público e DEV.
Ensaio Chrome headless com OPFS/IndexedDB reais confirmou PDF+MP3 e persistência
após reload; conclusão do seletor injetada, sem comprovação gráfica/nativa.
Ensaio adicional no Android 14 físico confirmou o seletor SAF gráfico (seleções feitas
pelo usuário), cancelamento do seletor, EPUB+MP3 pela interface, dois recibos completos,
SHA-256 e preservação de UUID/metadados após encerrar/reabrir o processo DEV. Rollback
e concorrência SQLite nativos também passaram. Assets atuais foram carregados apenas
em runtime pelo cache DEV, sem atualizar pacote ou persistir configuração do servidor;
produção permaneceu com a mesma versão/data de atualização. A largura real de 392 px
CSS foi inspecionada sem overflow horizontal. Perda de acesso pela nova interface,
cancelamento durante cópia maior, outros navegadores e acessibilidade continuam pendentes.
Sem APK/AAB, cap sync, alteração SQL ou teste de backup pessoal nesta continuação.
Detalhes: [MINHAESTANTE_3_ATTACHMENTS_DEV_VALIDATION.md](MINHAESTANTE_3_ATTACHMENTS_DEV_VALIDATION.md).

## Fase 3.2 — gerenciamento DEV (27/10/2026)

Slots ocupados agora permitem substituir com confirmação, desassociar sem excluir
bytes e verificar acesso/SHA explicitamente. Conteúdo idêntico preserva ID/posição;
diferente exige confirmação da invalidação quando há posição. Sessões, progresso
deliberado, livro, posse, modalidades e status permanecem independentes. Cópias
preparadas canceladas ficam no journal, sem intenção de associação automática.

Serviço, coordenador, journal e provedores anteriores foram reutilizados. O contrato
do coordenador aceita expectativas opcionais de UUID/referência/provedor/timestamp
e categoria na desassociação para rejeitar confirmações desatualizadas. Não há SQL,
migração, backend ou mecanismo físico de limpeza novos. Não foi improvisada uma
reautorização por troca da pasta ativa: a interface orienta e permite nova verificação;
reautorização direcionada segura permanece uma decisão contratual futura.

612 Vitest/34 arquivos (42 novos, 81 de interface/gate), 32 JVM reexecutados,
TypeScript e builds público/DEV/Gradle debug aprovados. A mesma suíte de 22 checks
da seção real passou em SAF/SQLite Android físico, Chrome desktop, Chrome Android
e Firefox; conclusão do seletor foi injetada nesses cenários, mas I/O/transações
foram reais. SAF manual adicional confirmou troca idêntica de MP3 e preservou a
posição de áudio. Duas abas reais Chrome desktop/Android preservaram o vencedor.
PWA desktop instalada passou em standalone, offline, fechamento/reabertura de janela
e processo. Foco inicial, retorno, Tab/Escape e geometria foram ensaiados no WebView.

APK debug com interface efetivamente empacotada foi compilado e atualizado somente
em `com.booknookapp.dev`, conforme pedido explícito da fase, após conferir assinatura
debug idêntica. Snapshot sintético anterior preservado, sem limpeza de dados ou
alteração de versão/assinatura de produção. O build público continua sem o módulo.

Detalhes, matriz e limites: [MINHAESTANTE_3_2_ATTACHMENTS_MANAGEMENT.md](MINHAESTANTE_3_2_ATTACHMENTS_MANAGEMENT.md).
Apta a seguir para a Fase 3.3; Safari, leitores de tela, reautorização direcionada e
novos cenários SAF/PWA mobile permanecem pendentes. ZIP sem mídia, retenção conservadora
e bloqueio de publicação por privacidade histórica preservados. Sem release/commit/push.

## Fase 3.3 — validação da experiência (28/10/2026)

Relatório vigente: [MINHAESTANTE_3_3_UX_VALIDATION.md](MINHAESTANTE_3_3_UX_VALIDATION.md).
Validação funcional concluída no escopo ensaiado, com pendências explícitas;
publicação continua bloqueada. As seções anteriores são evidências históricas.

- 614 Vitest/35 arquivos, incluindo dois testes novos de capas acionáveis/decorativas;
  81 de interface/gate preservados. 32 JVM efetivamente reexecutados no baseline,
  TypeScript e builds público/DEV/Android debug aprovados, sem cap sync.
- Correções localizadas: reflow de textos/fontes ampliadas nos anexos/dialogs;
  Voltar cancela o diálogo antes dos detalhes; capas da Estante tornam-se acionáveis
  por teclado, sem mudar visual. Não há nova regra de domínio, SQL ou migração.
- 22 checks da seção real em Android SAF/SQLite empacotado, Chrome desktop/Android,
  Firefox e PWAs desktop/Android instaladas. Conclusão do seletor injetada, com I/O,
  SHA e transações reais, distinguida de interações manuais no relatório.
- 91 checks adicionais de integração/teclado no App Chrome/WebView; 432 combinações
  de idioma/largura/fonte/estado em cada Chrome, Firefox e WebView. Foco/aria/CDP
  não substituem leitor de tela. TalkBack/Orca e paisagem física permanecem manuais.
- APK somente DEV atualizado por `install -r`, assinatura debug idêntica e 31/2.0-31
  preservados. Snapshot anterior intacto; force-stop/reabertura preservou dois anexos,
  duas posições, obra e histórico, com SHA novamente aprovado e servidor `public`.
  Voltar físico usado pelo usuário cancelou só o diálogo, com snapshot idêntico.
- Revogação SAF real apenas da pasta de teste DEV mostrou permissão necessária,
  sem apagar metadados. O usuário reconcedeu acesso à mesma pasta pelo seletor
  oficial comum; snapshot e hashes preservados. Isso não cria recuperação dirigida:
  [proposta separada](MINHAESTANTE_3_3_REAUTHORIZATION_PROPOSAL.md), sem implementação.
- PWA Android instalada/fechada/reaberta pelo usuário confirmou standalone e dados.
  Offline emulado com sessão CDP contínua permitiu reload, SHA, troca e desassociação;
  rede restaurada. PWA desktop também passou por fechar/relançar e atualização de SW.
- Duas operações Web de 32 MiB comprovaram cancelamento durante cópia e navegação
  entre obras sem misturar progresso/vínculos; arquivos preparados continuam retidos.
- Safari, leitores de tela reais, outros provedores SAF, novos ensaios de cópia longa
  nativa/perda de energia e revisão linguística humana permanecem pendentes.
  ZIP padrão sem mídia; fase 4 não implementada. `readAccess` nativo ainda ausente
  exige decisão para exportação incremental futura.

Cinco commits de inclusão/alteração privada e 21 pacotes antigos afetados continuam
como bloqueios de publicação; a recontagem também distinguiu 12 árvores alcançáveis
que contêm o diretório. Não houve expurgo, release, limpeza de dados, commit ou push.

## Fase 4.1 — contratos do Backup v2 (29/10/2026)

Arquitetura e auditoria efetiva em
[MINHAESTANTE_4_1_BACKUP_V2_ARCHITECTURE.md](MINHAESTANTE_4_1_BACKUP_V2_ARCHITECTURE.md).
Implementação restrita a tipos, validadores e planejamento puros em
`src/services/storage/backupV2/`, sem integração à UI/ZIP, SQLite, SAF/OPFS ou journals.

- ZIP padrão **inalterado**: já possui manifest.json (version:1), books.json e covers/.
  Somente seleção explícita de pelo menos uma categoria usará o futuro v2; as duas
  opções recomeçam falsas a cada fluxo. Não inferir seleção por modalidade/posse.
- V2 identifica format/backupVersion:2, mantém nomes bibliográficos, acrescenta
  reading.json e media/ebooks|audiobooks/<attachment-id>.<ext>. Manifesto com hashes
  por payload, contagens, omissões e reconhecimento explícito de falhas selecionadas.
- Projeção de anexo exclui referências físicas. Restauração futura só planeja vínculo
  com novo StoredDigitalFile verificado no destino. Posição exige conteúdo/formato/hash
  correspondente; sessões/progresso são independentes de transportar mídia.
- Auditoria encontrou limites legados: merge ZIP substitui coincidências por UUID,
  ISBN13 ou origem+idExterno e reconstrói lista com clearAll; snapshot/compensação só
  de livros em replace, sem rollback integral de arquivos/histórico. Esses fluxos
  foram preservados, não promovidos a garantia segura de restore digital.
- Contratos validam versão, estrutura, FKs lógicas, paths, duplicatas, hashes, tamanhos,
  inventário bruto/limites e orçamento observado. Não leem ZIP/binários nem substituem
  verificação real, validação do parser ZIP e finalização do destino.
- Estratégia proposta: ZIP Kotlin nativo no Android; streaming Web com sink compatível
  e prova técnica de biblioteca (zip.js candidata, não instalada). ZIP64/múltiplos GiB
  não aprovados; tetos configuráveis de segurança não representam capacidade real.
- Journal coordenador composto, checkpoints e commit curto planejados, sem implementar
  journal novo. Merge/replace v2 e política de conflito/histórico exigem decisões antes
  da 4.3. Não reaproveitar tokens SAF/OPFS de outra instalação.

Validação: **722 Vitest / 36 arquivos, 108 testes novos**, preservando os 614 anteriores;
TypeScript e Web/PWA aprovados, com aviso conhecido de bundle >500 kB. Build por Vite
em `/tmp`, sem `npm run build` composto/cap sync. Nenhum JVM/Gradle ou teste físico
Android/SAF/OPFS novo nesta fase; evidências históricas permanecem separadas.
Backup privado não foi aberto. Fases 4.2/4.3 continuam sem exportação/restauração real
de mídias. Sem APK/AAB, migração, dependência nova, versão/assinatura, commit ou push.
Publicação continua bloqueada pelo histórico privado já documentado.


## Fase 4.2A — prova técnica ZIP incremental (29/10/2026)

Implementação exclusivamente experimental; detalhes, hashes, matriz e comandos em
[MINHAESTANTE_4_2A_ZIP_STREAMING_INTEROP.md](MINHAESTANTE_4_2A_ZIP_STREAMING_INTEROP.md).
Não há exportação pública v2 ou restauração de mídias. ZIP legado e domínio preservados.

- Kotlin debug: ZipOutputStream, 64 KiB, SHA/CRC incrementais, ContentResolver SAF;
  DEV atualizado por install -r com autorização explícita, ID/certificado/assets auditados.
- Web: zip.js 2.24.0 devDependency isolada, entradas sequenciais, Streams→OPFS ou sink
  externo detectado; provedores/journal existentes e namespace exclusivo sintético.
- Interoperabilidade ZipFile↔zip.js aprovada no JVM e Android físico; seis ZIPs dos
  browsers reais lidos no aparelho. ZipInputStream não aprovado no JDK21 ensaiado.
- Progressão 1/16/64/128 MiB em Chrome, Firefox e Chrome Android; SAF físico com PDF
  de cerca de 100 MiB. ZIP64 estrutural e 65.536 entradas comprovados, >4 GiB pendente.
- SAF externo e Chrome desktop pequeno aprovados. Firefox sem picker; externo Chrome
  Android parcial por ZIP_FORMAT na reabertura. OPFS não comprova entrega externa.
- Sem worker, houve pausas de segundos na thread principal: resolver antes da 4.2B.
  Definir também porta de fonte gerenciada, snapshot, destino/journal e política de parcial.
- 761 Vitest (39 novos), 47 JVM (15 novos), TypeScript, builds Web/PWA, experimental
  e APK debug DEV aprovados. Cancelamentos/falhas injetados não são provas físicas.
- Hash SQLite DEV preservado; app principal manteve versão/data. Sem SQL, migração,
  leitura de backup pessoal, release, versionamento/assinatura principal, commit/push.
  Safari, PWA instalada, perda de energia, outros provedores SAF e >4 GiB pendentes.

4.2B pode ser desenvolvida com essas restrições; ainda não foi implementada. Publicação
continua bloqueada pelo histórico privado, sem saneamento automático nesta fase.

## Fase 4.2B — exportação real exclusivamente DEV (30/10/2026)

O registro acima é histórico. Estado atual e matriz de destinos:
[MINHAESTANTE_4_2B_BACKUP_EXPORT.md](MINHAESTANTE_4_2B_BACKUP_EXPORT.md).

- Coordenador sobre catálogo/repositórios reais, snapshot curto coerente, projeção
  imutável e revalidação de livros, vínculos e leitura antes de confirmar. Sem SQL,
  esquema ou migração novos e sem transação aberta durante transferência de mídia.
- Dois checkboxes independentes/desmarcados; ambas falsas chamam o v1 existente.
  Manifesto/reading da 4.1, capas, EPUB/PDF/áudio selecionados, SHA/CRC e verificação
  obrigatória do destino antes de sucesso. Nenhuma alteração de posse/status/formatos.
- Kotlin/SAF nativo com buffers limitados e cópia privada informada para ZipFile;
  Web com zip.js 2.24.0 em Worker, handle/File, backpressure, ACKs, progresso e cancelamento.
  Journal próprio; identificar inconclusivas e reiniciar com novo ID, sem retomar/escrever
  automaticamente. Não há parcialidade silenciosa nem exclusão de documentos externos.
- Android DEV físico passou com PDF de 100 MiB, três seleções, cancelamento e falhas
  controladas de escrita/finalização/verificação; SQLite com hash idêntico e transação
  de snapshot concorrente realmente ensaiada. Corrigido CAS que não liberava ownership
  quando a bridge produzia outra instância String com o mesmo ID; três regressões JVM.
- Chrome/Firefox OPFS reais até 128 MiB, Workers responsivos; Chrome desktop externo
  e PWA desktop instalada com destino externo, reabertura e offline OPFS aprovados no
  escopo descrito. Firefox externo indisponível. Chrome Android externo reproduziu
  readback de zero bytes após close e continua bloqueado. Safari/PWA Android específicos
  e payload >4 GiB continuam pendentes; não afirmar compatibilidade universal.
- 821 Vitest, 58 JVM na validação completa, TypeScript e builds público/DEV/debug;
  15 ZIPs reais lidos por JVM e Python independentes, três SAF também pelo leitor Web.
  A constante foi movida ao ponto do import para impedir Worker órfão/precache no build
  público. DEV atualizado sem mudar 31/2.0-31/certificado; instalação principal intacta.

Restauração v2 continua reservada à 4.3. Publicação bloqueada; sem release/commit/push.

## Fase 4.3A — inspeção e planejamento de restauração (30/10/2026)

Estado/capacidades/provas atuais:
[MINHAESTANTE_4_3A_RESTORE_PLANNING.md](MINHAESTANTE_4_3A_RESTORE_PLANNING.md).
Existe planejador DEV somente leitura; **execução/restauração v2 ainda não existe**.
V1 identificado e separado, manifesto/inventário/bytes/domínio validados, mídia
omitida distinta de corrupção, ReaderPosition dependente de mídia verificada e
sessões/progresso independentes. ISBN/título não fundem livros.

Web usa zip.js existente em Worker; Android debug usa ContentResolver, cache próprio
limitado e ZipFile, não ZipInputStream para o backup. Snapshot/repositórios existentes
foram reutilizados, capturando revisão IndexedDB e digest do catálogo. A inspeção
não inicializa/migra uma biblioteca fechada pela porta normal de runtime; startup
continua responsável pela inicialização normal anterior à análise.

Plano congelado/serializável com origem/destino/digest, conflitos, operações lógicas,
recursos/bloqueios e detecção de obsolescência. executable/readyToCommit sempre false.
Elegibilidade futura exige biblioteca vazia, verificação integral e orçamento conhecido;
merge/substituição seguem bloqueados, inclusive quando os dados parecem iguais.
SAF externo sem espaço comprovável permanece UNKNOWN_SPACE, sem inventar capacidade.

Sem SQL de domínio, esquema/migração nova, importação física, merge, exclusão ou
mudança da restauração legada. A próxima 4.3B deve implementar staging/verificação,
journal/checkpoints duráveis, mapas de identidades, commit curto/revalidação e
recuperação idempotente, começando exclusivamente por biblioteca vazia validada.
Publicação/histórico privado continuam separados; sem commit/push/release.

### Retomada 4.3A — 01/11/2026

Árvore local existente preservada. Revalidação ganhou snapshot final de conteúdo/revisão;
cancelamento prevalece sobre erros do Worker no encerramento. Validação desta retomada:
**976 Vitest/43 arquivos**, **83 JVM sem falhas/skips**, TypeScript, builds público/DEV
e compilação Java/Kotlin DEV aprovados, sem APK/AAB ou `cap sync`. Chrome e Firefox
headless: 31/31 cada; PWA instalada: 31/31, reabertura/offline com snapshot preservado.
Oito ZIPs sintéticos novos verificados na Web, incluindo saídas Kotlin e exportador
4.2B; interoperabilidade e 12 ZIPs da regressão 4.2A também exercitados.
ADB sem aparelho conectado: SQLite/SAF físico e Chrome/PWA Android continuam pendentes
nesta retomada, assim como Safari. Referências históricas não contam como nova execução.
Limites, matriz de conflitos, evidências e pendências na seção 19 do relatório 4.3A.
Não há executor; orçamento externo SAF desconhecido segue bloqueando elegibilidade.

## Fase 4.3B — executor DEV isolado (01/11/2026)

O registro 4.3A acima permanece histórico. O [relatório 4.3B](MINHAESTANTE_4_3B_RESTORE_EXECUTION.md)
documenta executor real Web restrito a namespaces sintéticos vazios, autorização
de sessão, staging incremental, readback e commit IndexedDB/CAS único com recibo
atômico. O journal coordenador é separado dos journals de mídia; recovery consulta
o recibo, verifica domínio/arquivos e reconcilia sem repetir INSERTs. Planos 4.3A
mantêm executable/readyToCommit false; JSON não concede autorização de execução.

UUIDs, posse/modalidades/status e datas são preservados; IDs locais são remapeados.
Repositórios têm APIs de importação controladas por contexto transacional e gate DEV.
Não há download remoto de capas, limpeza física automática, merge ou replace.
Capas OPFS são resolvidas no harness; integração visual definitiva continua pendente.

Baseline executado: 976 Vitest e 83 JVM. Resultado: **1.019 Vitest/44 arquivos**,
**90 JVM sem falhas/skips**, TypeScript, builds público/DEV e compilação Java/Kotlin
DEV aprovados. Chrome, Firefox e PWA instalada: 34/34 verificações cada, incluindo
reabertura/offline, ZIP Kotlin recebido e concorrência entre Workers reais.
SQLite desktop real confirmou commit/rollback e recibo em banco sintético isolado.

Android não tem executor integrado/homologado: sete novos testes JVM exercitam
streams ZIP no motor nativo com backend filesystem simulado. ADB sem dispositivo;
recibo SQL, journal/bridge/capas e destino nativo isolado ainda precisam de composição
e testes físicos. O banco existente não foi migrado. UNKNOWN_SPACE SAF segue bloqueado,
sem exceção física. Sem APK/AAB, instalação, cap sync, alteração da biblioteca pessoal,
commit, push ou release. Prontidão 4.3C restrita ao caminho DEV Web comprovado.

## Fase 4.3B.1 — executor Android sintético isolado (02/11/2026)

O [relatório 4.3B.1](MINHAESTANTE_4_3B1_ANDROID_RESTORE_EXECUTION.md) registra a
composição em `com.booknookapp.restoretest`, com UID/dataDir/SQLite/SAF próprios. O
banco novo recebe `restore_commit_receipts`; nenhuma migração/DDL alcança o DEV
existente. Mídias percorrem cache, ZipFile e `DigitalStorageEngine`; capas usam o
diretório nativo existente.

Repositórios remapeiam identidades e confirmam domínio mais recibo na mesma transação.
Journal e recovery não repetem INSERT/cópia. UNKNOWN_SPACE continua visível; tentativa
explícita de até 8 MiB/16 arquivos existe somente no pacote sintético. Merge, replace,
UI pública, commit/push/release continuam ausentes.

Validação final: 1.034 Vitest, 96 JVM, 3/3 instrumentados no Android 14 e Chrome Web
34/34. A restauração física confirmou EPUB/PDF/MP3, capa, posição/sessão/progresso,
reabertura e recovery. Concorrência confirmou uma operação e rejeitou a segunda. A
instalação DEV existente permaneceu separada.

## Fase 4.3C — interface DEV e conferência (03/11/2026)

[Relatório e aceitação condicionada](MINHAESTANTE_4_3C_RESTORE_UI_RECOVERY.md).
Interface React compartilhada com controlador testável, inspeção preliminar separada,
verificação integral, autorização efêmera, consentimento UNKNOWN_SPACE Android separado,
progresso real por arquivo, cancelamento e consulta/recovery pelo executor existente.
Conferência somente leitura compara recibo atômico, catálogo e todos os arquivos;
journal RECONCILED sozinho não significa integridade atual. Capas gerenciadas são
resolvidas sem nova persistência. Identidades remapeadas e histórico são consultáveis.
Erro Android conserva identidade do destino, sem troca silenciosa de biblioteca.

1.075 Vitest/47 arquivos e 98 JVM sem falhas/skips com fixtures novas; TypeScript e
builds público/DEV aprovados. Chrome UI 24/24, Firefox UI 8/8 e executor 33/33;
PWA Chrome instalada preservou conferência/reabertura/offline. Android: compilação
isolada, ADB sem dispositivo; nova prova física da UI pendente. Zoom CSS 200% e foco
ensaiados; zoom nativo/leitor de tela pendentes. Não há restauração pública, limpeza,
merge, replace, migração pessoal, APK/AAB, instalação nativa ou commit/push/release.
A Fase 4.4 não foi implementada; homologação multiplataforma permanece condicionada.

### Atualização — Fase 4.4A, validação integrada parcial (03/11/2026)

[Relatório e matriz atual](MINHAESTANTE_4_4A_BACKUP_RESTORE_VALIDATION.md).
Coordenador real de exportação Web + Worker/OPFS produziu ZIPs sintéticos Chrome e
Firefox. Ciclos Web → Android físico, Chrome ↔ Firefox e Chrome → PWA instalada
terminaram RECONCILED/verified, com equivalência de três livros/capas/anexos/posições/
sessões/progressos, reabertura e recovery duas vezes sem mudar identidades.
Seleções apenas e-book/áudio também passaram no Chrome; nenhuma categoria manteve v1.
O segundo ciclo físico foi executado por toque; Voltar cancelou o SAF sem mudar dados.

1.090 Vitest/48 arquivos, 98 JVM sem skips, três instrumentados reais no aparelho,
TypeScript/builds e compilação nativa aprovados. APK gerado/auditado/instalado somente
restoretest, com autorização explícita; produção preservada e DEV permaneceu ausente.
Não houve SQL novo, migração pessoal, limpeza, commit/push/release ou cap sync.

**NO-GO para 4.4B:** exportador Android ainda restrito ao package DEV, sem composição
de origem isolada restoretest; Android → Web/PWA/Android não executados. Entrega Web
foi test-opfs + transferência com SHA, sem homologar seletor externo. Cancelamento
durante cópia/interrupções físicas e acessibilidade manual restante seguem pendentes.
Os artefatos de teste Kotlin não foram chamados de exportação Android real. A 4.4B
não foi implementada; publicação permanece bloqueada.

### Atualização — Fase 4.4A.1, composição Android sintética (06/11/2026)

[Relatório e matriz](MINHAESTANTE_4_4A1_ANDROID_SYNTHETIC_EXPORT.md). A composição
local iniciada foi preservada e complementada: subclasse nativa restoretest reutiliza
o exportador 4.2B, com UUID/owner/SQLite/SAF/journals/ownership do mesmo target,
snapshot curto revalidado e lease compartilhado com restauração. Gate original DEV
continua restrito. Sessão usa relógio monotônico; após expirar só permite cancel/
abandon autenticado da própria operação. Links de owner/journal e registros de
exportação de outro catálogo são recusados antes da leitura autorizada.

1.107 Vitest/49 arquivos, 112 JVM sem falhas/erros/skips, TypeScript, builds público/
ciclo/Android DEV e compilação nativa aprovados. Fontes instrumentadas compiladas,
zero executadas. ADB sem dispositivos; nenhum APK/AAB, instalação ou cap sync.
Chrome ↔ Firefox e Chrome → PWA instalada novamente equivalentes, com capas,
histórico, reabertura/recovery e offline. Seletores nativos externos Chrome/PWA
retornaram recibos verificados; interação final do diálogo não auditada independentemente.

**NO-GO para 4.4B:** não houve ZIP de origem Android real. Permanecem SAF físico,
isolamento A/B no aparelho, restauração → exportação nativa e os quatro ciclos
Android → Web/PWA/Android. Código/compilação não homologam bidirecionalidade física.
Firefox externo e Chrome Android externo conservam seus limites. Sem alterações
em dados pessoais, migrações, staging, versão/assinatura, commit, push ou release.

### Homologação física 4.4A.1 — 06/11/2026

[Relatório atualizado](MINHAESTANTE_4_4A1_ANDROID_SYNTHETIC_EXPORT.md).
**GO para a Fase 4.4B, sem autorização de publicação.** Três ZIPs reais do coordenador
Android passaram por SAF/close/readback/CRC/SHA. Android A → Chrome/Firefox/PWA/Android
C e Web → Android → Web preservaram livros, capas, EPUB/PDF/MP3, posse/modalidades,
histórico, reabertura e recovery idempotente. A/B independentes; C comprovado vazio;
D foi criado somente para cancelamento/journal de restauração pendente.

Foi demonstrado e corrigido o fechamento de C ao abrir A: registro SQLiteConnection
compartilhado e AsyncMutex de abertura/referências/fechamento, sem SQL/migração nova.
A janela restoretest ganhou KEEP_SCREEN_ON somente enquanto visível para evitar
suspensão dos testes, sem configuração global. APKs sintéticos explicitamente
autorizados; versão/assinatura/UIDs preservados. Produção não foi aberta ou atualizada.

Resultados finais: 1.109 Vitest/50 arquivos, 112 JVM sem falhas/erros/skips, quatro
instrumentados distintos repetidos, 27 probes físicos de isolamento, nove checks
de cancelamento SAF e doze de expiração real (302996 ms). TypeScript, builds e
compilação nativa aprovados. A origem A mantém SHA SQLite e equivalência após C.

A perda de contexto de um runner deixou um journal de exportação A em selecting.
O gate RECOVERY_REQUIRED impede nova exportação; não há lease preso. A permanece
legível, mas exige revisão explícita antes de reutilizar a exportação. D mantém
restauração CANCELLED sem COMMIT/recibos/replay. Registros e possíveis parciais foram
preservados. O GO permite os ensaios de robustez 4.4B, sem homologar revisão de
exportação abandonada, interrupção em bytes, ENOSPC/revogação ou novos providers.
Nenhuma funcionalidade 4.4B, limpeza, commit/push/release ou restauração pública foi
implementada. Resumo sintético: `docs/fixtures/backup-44a1-physical-final.json`.

### Fase 4.4B.1 — recuperação funcional DEV (08/11/2026)

O painel existente restoretest agora lista/revisa exportações pendentes, verifica
destinos com recibo e oferece decisões nativas autorizadas, com confirmação e
auditoria durável. Encerramento de seleção abandonada, recusa de operação ativa,
idempotência, persistência após reabrir e início de nova exportação independente
foram comprovados em catálogo sintético novo. A/D têm gate nativo somente leitura;
seus bancos e journals conservaram os hashes. Não há liberação por tempo ou limpeza.
Verificação/reconciliação de ZIP com recibo também foi comprovada fisicamente em C:
137.373 bytes, reabertura, auditoria única, duas repetições idempotentes e ZIP/banco
inalterados. Nova prévia independente preparada/descartada pela interface. Fase
concluída no escopo DEV/restoretest; E/B com destinos sem recibo permanecem bloqueados
para revisão, sem exclusão. Evidências, verificações e limites:
`docs/MINHAESTANTE_4_4B1_EXPORT_RECOVERY.md`. Próxima prioridade: integrar os serviços
de Backup v2 à experiência normal DEV; não iniciar outra grande fase de testes.

### Fase 4.5 — Backup nas Configurações DEV (08/11/2026)

Implementada composição na tela normal: dois checkboxes independentes/desmarcados,
sem mídia usa v1 existente; com mídia usa o coordenador v2 e destinos existentes.
Prévia, progresso real, cancelamento, resultado verificado versus entrega solicitada
e pendências bloqueantes integrados em seis idiomas. Build `vite.app-dev.config.ts`
usa a entrada normal; público preserva o legado. Autorização nativa DEV limitada a
20 minutos de seleção e 10 de transferência, sem renovar sessão expirada ou liberar
ownership por tempo. Runtime restoretest mantém sua política; esta fase não o atualiza.
Vitest 1.119; JVM aplicativo 119 aprovados/três condicionais ignorados; compilação
DEV/build público aprovados. Configurações Chrome executaram v1 real e v2/cancelamento
com destino OPFS sintético; snapshot preservado. APK DEV autorizado foi gerado e
auditado. Após recusa de instalação por streaming, `--no-streaming -r` passou e
abriu o DEV com biblioteca vazia. Configurações Android executaram v1, v2 com
EPUB/PDF/MP3 e cancelamento SAF reais. ZIPs externos/recibos/CRC/SHA conferidos;
banco, capa e snapshot sintéticos preservados. Segunda exportação só de e-books,
salva pelo usuário durante a tentativa de cancelamento, também válida e preservada.
Nova prévia de áudio permitida/descartada; reabertura sem pendências. Fluxo funcional
DEV concluído. O usuário confirmou remoção manual do restoretest durante os testes,
esclarecendo sua ausência na consulta final. O agente não o desinstalou/limpou nem
tentou reinstalá-lo; retenção dos dados após a remoção não verificada. Pendência de
esclarecimento encerrada. Produção inalterada.
Entrega, uso e limites: `docs/MINHAESTANTE_4_5_BACKUP_V2_SETTINGS.md`.


### Fase 4.6 — ciclo funcional nas Configurações Android DEV (08/11/2026)

[Entrega, causa e limites](MINHAESTANTE_4_6_BACKUP_RESTORE_SETTINGS.md). Reproduzido
na biblioteca DEV atual: exportação v2 bloqueada por journal nativo anterior
`failed/CONFLICT`, destino conhecido e sem recibo. Capacidades/identidade válidas;
o aviso de desenvolvimento não causava o disabled. Journal preservado, sem
liberação artificial. Inicialização agora explica requisitos e permite nova checagem.

Configurações normais compõem seleção SAF, detecção v1/v2, inspector/planner,
consentimento, executor existente e consulta em novos catálogos DEV isolados;
SQLite/mídias/ownership/journals próprios, sem trocar o banco ativo. Catálogo
restaurado verificado pode exportar com os serviços existentes. Importador v1
original aceita composição explícita em destino novo vazio, sem limpar dados;
fluxo legado ativo permanece disponível. Seis idiomas e aviso de preservar originais.

No Android físico, fixture nova → catálogo isolado → exportação v1/v2 real →
restaurações em outros dois catálogos: livros/capas, EPUB/PDF/MP3 e histórico
verificados e persistentes após atualizar/reabrir. Cancelamento SAF liberou nova
prévia sem saída. SHA do SQLite ativo e 238 arquivos preexistentes inalterados;
19 vínculos SAF conservados. Produção inalterada. Somente APK DEV autorizado,
mesma versão/assinatura. 1.124 Vitest/52 arquivos, 122 JVM/três condicionais ignorados,
TypeScript, builds público/DEV e compilação Android aprovados. Sem commit/push/release.

Concluída no escopo isolado Android DEV. **Ativação como biblioteca principal não
implementada**; não há substituição/merge/migração pessoal. Execução conserva
8 MiB/16 arquivos e confirmação de espaço desconhecido. Web/PWA normal e build
público não ganham restauração isolada. Pendência antiga da biblioteca ativa
continua exigindo revisão; não é erro de habilitação nem foi apagada para o teste.


### Fase 4.7 — revisão e encerramento de saídas não confirmadas DEV (08/11/2026)

[Entrega e estado real](MINHAESTANTE_4_7_ACTIVE_EXPORT_RECOVERY.md). Configurações
normais integram revisão nativa do journal ativo e dos catálogos isolados. Mesma
política/auditoria da 4.4B.1: encerramento administrativo explícito de tentativa
terminal `failed/cancelled` com destino e sem recibo, sob exclusão nativa, após
releitura do journal. Estado `closed-unconfirmed` exige auditoria válida; nunca
significa backup concluído. Documento, staging e journal anterior integral retidos.
Não há desbloqueio por tempo. Seleção/escrita ativa e estados ambíguos bloqueiam.

Prova Android em catálogo sintético novo: falha DEV de escrita existente gerou
parcial real de 1.043 bytes, inspecionado/encerrado pelos botões reais; uma auditoria,
idempotência antes/depois de reabrir, parcial inalterado e UUID antigo recusado antes
do seletor. Nova exportação independente EPUB/PDF/MP3 de 4.484 bytes conferida por
CRC/SHA/manifesto/recibo; mesma revisão de origem. Sem novos harnesses/exportadores.
1.126 Vitest/52 arquivos, 125 JVM/três condicionais ignorados, TypeScript, builds
público/DEV e compilação Android aprovados. Banco ativo, 255 arquivos preexistentes
e 31 vínculos SAF preservados antes de qualquer decisão real.

Journal histórico real: revisão somente leitura encontrou ausência de permissão
persistida; conteúdo externo não validado. Decisão administrativa manual comprovada
em `closed-unconfirmed`, uma auditoria; saída antiga preservada e não confirmada.
Nenhuma ativação, migração pessoal, limpeza, exclusão SAF, commit/push/release ou
alteração de produção. Recibo do journal ativo sem prova nativa da revisão de origem
permite conferência de saída, mas não reconciliação artificial como `completed`.


Atualização da 4.7: a confirmação **manual** histórica foi gravada como
`closed-unconfirmed`, com uma auditoria, journal anterior integral e mesmo destino,
sem recibo. Não pedir nova confirmação dessa decisão. O usuário relatou Recuperação
de Tela; a gravação nativa foi comprovada apesar da falha de apresentação. Ajustado
o painel para não reinicializar diálogo/serviço ao atualizar pendências e não apagar
decisão persistida quando o refresh posterior falha; botões de 44 px/foco. Regressão
de navegador com bridge sintética e 1.126 Vitest aprovados. APK final atualizado
somente no DEV após reconexão, preservando dados/versão/certificado. Tela reaberta
sem erro. Novo backup da biblioteca ativa exportado pelo fluxo normal: 231 livros,
228 capas, zero anexos registrados, 4.667.720 bytes, CRC/SHA conferidos pelo readback
nativo; operação `backup-950908dd-babd-43d8-ab47-c368f2a01018` permanece `completed`
após reabrir. Revisão `READY`, nova exportação permitida; não houve nova confirmação
do journal histórico. SQLite ativo, 254 outros arquivos preexistentes e 31 vínculos
SAF inalterados; somente o journal autorizado mudou. Produção inalterada. Fase 4.7
concluída no DEV. [Estado detalhado](MINHAESTANTE_4_7_ACTIVE_EXPORT_RECOVERY.md).

## Fase 4.8 — ativação de bibliotecas DEV (09/11/2026, validada no aparelho)

Implementada seleção nativa durável de catálogo com prévia, confirmação e retorno nas
Configurações DEV. O DatabaseService resolve a origem no bootstrap; a troca drena as
mutações, grava seleção/anterior por AtomicFile e recarrega a aplicação. Repositórios,
capas, posições, sessões e progresso seguem o catálogo selecionado. Nenhum banco é
copiado/substituído. Origem e arquivos permanecem preservados.

Anexos restaurados são consultáveis/verificáveis; mutações/recovery global de mídia
ficam bloqueados por falta de ownership por catálogo no fluxo legado. V1 usa a origem
selecionada; v2 reutiliza a origem nativa owned e pode recusar novos UUIDs/capas ou
exclusões com mídia que violem a política existente. Sem fallback para a original.
Após autorização, a sequência A original → B sintética → C sintética → B → A passou
pelas telas normais do Android DEV físico. B reteve seleção/edição após reabrir; cadastro,
capas existentes, anexos e histórico foram conferidos. V1/v2 exportaram somente B; novo
UUID provocou a recusa v2 esperada. O banco original e os dados/referências preexistentes
permaneceram idênticos por hashes (exceto marcador técnico de instalação). A original
ficou ativa ao terminar. Falhas dirigidas e limites da aceitação constam no relatório.
[Arquitetura, uso, verificações e limitações](MINHAESTANTE_4_8_LIBRARY_ACTIVATION.md).

## Fase 4.9 — retomada física parcial (10/11/2026)

[Estado atual e próximos passos](MINHAESTANTE_4_9_MUTABLE_LIBRARY_BACKUP.md).
O DEV já instalado restaurou uma fixture nova em B, confirmou sua integridade,
ativou B e persistiu dois cadastros adicionais. A interface bloqueou anexos novos
porque recibos históricos completos eram normalizados como intenções de importação.
A correção nativa distingue esses contratos sem modificar journals; também elimina
a exigência de `format` na intenção atual, mantendo a prova no registro nativo/SQLite.
1.143 Vitest, 136 JVM aprovados/três ignorados, lint, builds e compilação DEV passaram.
Nenhum APK foi gerado/instalado nesta retomada. A correção aguarda autorização para
atualização DEV e prova física. A original terminou ativa e preservada; B sintético
com quatro livros foi retido. Inclusão de novos anexos e ciclo B → backup → D ainda
pendentes; não declarar a Fase 4.9 concluída no aparelho.

## Fase 5.1A — leitor PDF na homologação (01/12/2026)

Implementação do botão **Ler PDF**, visualização integrada Android por PdfRenderer,
posição por anexo e acompanhamento explícito nos repositórios existentes. Usa o
provider SAF, identidade do catálogo e fences atuais; não cria tabelas, cópias de
PDF ou dependências. Abertura não inicia sessão nem altera o status do livro.
Checkpoints a cada janela de dois segundos e reconciliação no bootstrap preservam
o último estado confirmado após interrupção. Público/Web continuam sob seus gates.
Compilação e testes desktop não comprovam uso físico. Em **07/12/2026**, após pedido
explícito, APK de homologação com leitor PDF foi gerado, auditado e instalado como
atualização (`Success`), mantendo versão 31 / 2.0-31 e certificado. Abertura com
`Status: ok`, processo ativo e hash do APK instalado conferidos; pacote principal
sem atualização. PDF sintético de 12 páginas disponível em pasta nova de Downloads,
com hash conferido, sem associação a livro. **Validação funcional física PDF ainda
pendente**; sem limpeza, restauração, troca de biblioteca, publicação ou commit/push.
[Estado, evidências e limites](MINHAESTANTE_5_1A_PDF_READER.md).

**Retorno físico e flicker (07/12):** o usuário confirmou atribuição, abertura e
acompanhamento, mas relatou texto piscando em vários PDFs. A renderização podia
expulsar alternadamente duas páginas visíveis do cache de 12 MiB, provocando novas
renderizações em ciclo. O orçamento agora considera o conjunto visível, conserva
a imagem da página durante zoom e descarta resultados desatualizados. Cinco testes
puros JVM/modelo de cache cobrem a correção; suíte completa com 1.183 testes em 58
arquivos, lint, build/sync e compilação passaram. JVM: 151 aprovados e quatro
ignorados. APK corrigido gerado/auditado e instalado como atualização da mesma
homologação, sob o pedido de geração/instalação já dado: `Success`, abertura
`Status: ok` e hash instalado conferidos. Versão/certificado preservados, sem
limpeza ou atualização do pacote principal. Confirmação visual da correção,
retomada e interrupções seguem pendentes.

## Fase 5.1B — Lendo e EPUB (07/12/2026, aceitação Android pendente)

O briefing desta etapa confirma o PDF 5.1A funcional e o flicker corrigido pelo
usuário. A implementação nova distingue posição visitada, acompanhamento durável
e eventos históricos. Lendo e Continue lendo usam o mesmo serviço, com uma entrada
por obra, formato escolhido, atualização manual de físico/áudio e confirmação para
parar. Não muda status, posse ou modalidades. O botão de acompanhamento saiu do
diálogo PDF para a ficha; os checkpoints alimentam somente o vínculo correspondente.

EPUB usa epub.js em WebView separada, sem bridge Capacitor, scripts do livro ou
rede, com acesso SAF validado e cópia temporária privada limitada. Há capítulos,
fonte, entrelinha, temas e retomada CFI; mostra capítulo sem percentual inventado.
A extensão aditiva opcional reading_tracking é criada na primeira inclusão explícita,
na transação existente; não há migração automática da biblioteca pessoal. Backup v2
transporta o vínculo opcional e continua lendo v2 antigos; v1 segue inalterado.

Testes dirigidos desktop/JVM, compilação e ensaio do motor real no Chrome isolado
não comprovam SAF/WebView/SQLite no Android. Público/Web/PWA mantêm gates. Após
pedido explícito, APK 5.1B gerado/auditado e instalado como atualização da homologação:
`Success`, abertura `Status: ok`, processo ativo e hash instalado conferidos.
Versão 31 / 2.0-31, certificado e data original de instalação preservados; pacote
principal inalterado. EPUB sintético disponível em pasta nova de Downloads, sem
associação a livro. Os cenários funcionais A–C continuam pendentes, sem migração
ou consulta da biblioteca pessoal pelo agente.
[Respostas A–L, arquivos e evidências](MINHAESTANTE_5_1B_LENDO_EPUB.md).

**Atualização solicitada em 09/12:** após a preparação com 1.196 testes desktop e
156 JVM aprovados/quatro ignorados, APK atualizado gerado/auditado e instalado com
`Success` na homologação, versão 31 / 2.0-31 e certificado preservados. Abertura
`Status: ok`, processo ativo e SHA-256 do APK relido igual ao auditado. Data original
da homologação e metadados do pacote principal preservados; sem limpeza ou consulta
a dados pessoais. Não houve nova execução dos cenários funcionais A–C; aceitação
Android continua pendente. Detalhes e hash na seção de instalação de 09/12 da 5.1B.
