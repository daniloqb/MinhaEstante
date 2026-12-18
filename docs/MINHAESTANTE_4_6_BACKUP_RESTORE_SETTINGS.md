# Fase 4.6 — backup e restauração nas Configurações DEV

## Causa reproduzida

O aviso de restauração em desenvolvimento vem da chave `warning` em
`src/services/storage/backupV2/i18n/messages.ts`, apresentada por
`BackupExportSection`. Ele não participa da condição de habilitação:
`selected && (!runtime?.supported || pending.length > 0)`.

No Android DEV atual, capacidades nativas e identidade estavam válidas. O bloqueio
concreto era o journal `backup-5e1ff0c8-531a-4d0d-86ee-e689f9c8cd30`:
`failed/CONFLICT`, destino conhecido, nenhum recibo. Sua causa inicial não foi
inferida a partir desse código genérico. O bloqueio é intencional: não há prova de
saída confirmada. O journal e qualquer documento externo continuam preservados.
A biblioteca ativa contém dados reais e não foi usada como fixture.

A inicialização também descartava erros tipados. Agora conserva a causa, explica
pendência/requisito indisponível e permite verificar novamente a infraestrutura.
O botão continua sujeito aos gates; não foi habilitado artificialmente.

## Composição funcional

- A tela normal de Configurações integra seleção SAF, identificação v1/v2,
  inspeção preliminar, plano completo, consentimento, execução, recovery e consulta
  da biblioteca restaurada. Selecionar não autoriza executar.
- V2 reutiliza inspector, planner, executor, staging, journals, recibos e verificação
  de domínio já existentes. Novo perfil nativo exige debug, package exato
  `com.booknookapp.dev`, marker de assets e dataDir correspondentes. Nenhum serviço
  abre o package ou banco restoretest como origem alternativa.
- Cada destino novo tem UUID, SQLite `restore_dev_46_*`, raiz `restore-dev-v1`,
  ownership e subpasta SAF próprios. Só aceita destino vazio comprovado. O registro
  SDK SQLite é compartilhado com a biblioteca ativa para evitar que a checagem de
  conexões encerre outra conexão legítima; os repositórios permanecem separados.
- O catálogo isolado verificado oferece a mesma seção de exportação. Sem categorias
  usa o serializer/delivery v1 original com repositório explícito; alguma categoria
  usa `BackupV2ExportCoordinator`, snapshot e pipeline nativo 4.2B existentes,
  com journal, recibo, CRC/SHA e readback. Não há outro exportador.
- V1 selecionado segue para a prévia do importador legado. O usuário pode confirmar
  restauração em **novo** catálogo isolado; a composição exige repositório vazio,
  não chama `clearAll` e usa namespace de capas próprio. O fluxo legado original
  da biblioteca ativa permanece disponível por ação separada e confirmação antiga.
  Não foi executado replace/merge da biblioteca ativa durante estes testes.
- Livros, capas, disponibilidade verificada dos anexos e tabelas de posição, sessões
  e progresso ficam consultáveis nas Configurações. A consulta não inicia leitura
  nem reprodução. V1 não possui histórico digital nem recibo v2; sua consulta não
  anuncia integridade v2.
- Mensagens novas nos seis idiomas, progresso real, instrução de cancelar no seletor
  do sistema, retorno dos controles após cancelamento e CSS restrito ao componente.
  O aviso só muda quando a capacidade nativa de restauração isolada é comprovada;
  permanece a orientação de conservar originais e backups atuais.
- Seleção DEV limitada a 20 minutos e transferência a 10; sessão expirada não revive.
  Leases, ownership, origem, journal e permissões continuam sendo revalidados.
  Nenhum gate público foi ampliado.

## Prova física pelas Configurações

Android 14 físico; APK debug DEV atualizado com `install --no-streaming -r` dentro
da autorização já dada. Mesmo applicationId, versão 31/2.0-31 e certificado.
Sem cap sync dos assets normais, atualização de produção ou reinstalação restoretest.

Fixture nova inteiramente sintética: dois livros, uma capa, EPUB/PDF/MP3, uma
posição, uma sessão e um registro de progresso. O usuário escolheu os arquivos e
os destinos nos seletores SAF; ADB não injeta toques no aparelho.

1. Fixture restaurada em `86179b45-6258-46f3-8673-c9afe6b3d84a`. Plano, duas
   confirmações e execução pelos botões da tela normal; integridade confirmada.
2. Esse catálogo exportou v2 real, operação
   `backup-f469b924-1acb-4ce8-bba0-17ab3f562e2f`: **4.489 bytes**, SHA-256
   `5a8707470f5bf6d76c1b598c83dac82ce93ae626839e4b2c25b1f561e9876f0e`.
   Leitura independente do documento externo igual ao recibo nativo; sete entradas,
   seis payloads com tamanho/SHA e CRC corretos, manifesto e histórico conferidos.
3. Exportação v1 real pelo mesmo catálogo: **1.106 bytes**, SHA-256
   `729b40229c2d1b63191de29f79060b3b02afea01aa177dc013398893d2c4b408`.
   Documento externo conferido: manifesto v1, dois livros e uma capa, CRC válido.
   Seleção e restauração pelo importador legado no catálogo novo
   `a3d2d873-d291-4ed1-bfcd-b4fd0d64441c`: dois livros e capa carregada na consulta.
4. O ZIP v2 gerado no passo 2 foi selecionado, inspecionado e restaurado no catálogo
   novo `10845f43-e520-4121-8fcb-0f8fbaf0498b`. Interface: `complete`, integridade
   confirmada, capa carregada, EPUB/PDF/MP3 verificados, posição, sessão e progresso
   visíveis. Os catálogos anteriores continuam existentes.
5. Uma tentativa destinada a cancelamento acabou salva pelo usuário: outro ZIP
   só de e-books, **3.937 bytes**, recibo e documento externo conferidos; preservado.
   A tentativa seguinte `backup-456823d7-277f-488c-bbeb-7cea456d9ec2` foi cancelada
   manualmente pelo SAF: `cancelled/CANCELLED`, sem destino/recibo, controles
   habilitados e nenhuma pendência bloqueante. Outra prévia só de áudio foi
   preparada e descartada sem abrir seletor ou criar arquivo.
6. Atualização final DEV e novo processo: os três catálogos continuaram disponíveis.
   Consulta v2: integridade confirmada, capa decodificada, EPUB/PDF/MP3 e histórico
   persistentes. Consulta v1: dois livros e capa decodificada, sem anunciar recibo v2.
   Origem isolada inicial novamente verificada.

Conferência final: SHA do SQLite ativo idêntico ao anterior aos testes; os 238
arquivos preexistentes conferidos (incluindo capas, armazenamento e journals de
exportação) conservaram seus bytes. Os 19 vínculos SAF preexistentes conservaram
seus valores. A comparação desconsidera apenas a indentação XML entre elementos,
que muda ao inserir novos vínculos isolados. Nenhum conteúdo pessoal foi copiado.
Produção manteve versão e data de atualização; não foi aberta nem atualizada.

Evidências sanitizadas e ZIPs sintéticos somente em
`/tmp/minhaestante-46-evidence/`, fora do Git. Principais arquivos:
`existing-blocker.json`, `bootstrap-restored.json`, `isolated-v2-external.json`,
`isolated-v1-external.json`, `v1-restored-isolated.json`,
`exported-v2-restore-preview.json`, `exported-v2-restored.json`,
`reopened-v2-library.json`, `reopened-v1-library.json`, `saf-cancelled.json`,
`after-cancel-preview.json`, `final-synthetic-export-journals.json`,
`final-settings-ui.json` e `final-preservation.json`.

## Verificações e limites

Vitest completo: **1.124 aprovados em 52 arquivos**. JVM: **122 aprovados e três
condicionais ignorados**, sem falhas/erros. TypeScript, build público Vite/PWA e
compilação Kotlin/Java DEV aprovados. Testes simulados não substituem a prova SAF
física descrita acima. Uma execução Gradle concorrente inicial falhou no cache;
a repetição sequencial passou. Não se atribui esse erro ao aplicativo.

A integração isolada normal é Android DEV. O build público conserva o legado e
não inclui os componentes/markers da restauração DEV. Web/PWA não ganhou execução
isolada normal nesta fase. O executor conserva o teto de 8 MiB/16 arquivos e exige
consentimento explícito quando o SAF não informa espaço. Outros providers e falhas
físicas de espaço/permissão não receberam nova campanha de homologação.

**Não existe ativação do catálogo restaurado como biblioteca principal.** Não houve
troca improvisada do catálogo ativo, migração pessoal, limpeza automática de staging,
exclusão de originais/backups, commit, push ou release. A pendência histórica da
biblioteca ativa permanece bloqueante; esta fase não inventa recibo para liberá-la.
O restoretest já havia sido removido manualmente pelo usuário na fase anterior;
não se afirma preservação de instalação/dados após aquela remoção.


**Concluída no escopo Android DEV isolado:** exportação/restauração v1 e v2,
consulta e persistência foram demonstradas pelas Configurações normais. A biblioteca
ativa original foi preservada; sua exportação digital continua bloqueada pelo
journal anterior inconclusivo. Isso não autoriza publicação nem ativação de catálogo.
