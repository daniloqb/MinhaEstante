# Booknook / MinhaEstante 2.1 — Minha Jornada Literária

**Atualização 2.1.1A — 16/12/2026:** nova exportação em formato de pasta v4,
com Jornada obrigatória em JSONL particionado sob `jornada/`, independente de
`reading.json`. Leitura dos dois formatos v3 anteriores preservada. SQLite continua
na versão 3; os parágrafos sobre Jornada embutida abaixo registram a entrega 2.1.1.
[Contrato, testes e pendências da correção](MINHAESTANTE_2_1_1A_BACKUP_ESCALAVEL.md).

Plano recebido em 16/12/2026. Implementar por fases; a entrega atual limita-se à
2.1.1, sem antecipar interfaces. Base: `feature/posse-independente`, com Fase 5.6
já presente. A versão 2.0-33 enviada à Google Play e seus artefatos são preservados.

## Decisões

- Minha Jornada substituirá o acesso Estatísticas; os indicadores existentes ficam
  em Minha Trajetória, sem perda. Meu Diário reúne os quatro tipos; Minhas Citações
  e Minhas Reflexões oferecem consultas específicas.
- Tipos: Anotação (`note`), Citação (`quote`), Reflexão (`reflection`) e Registro
  livre (`free`). Pergunta em aberto é atributo exclusivo de reflexão.
- Conteúdo obrigatório, UUID independente do ID SQLite, datas, favorito, etiquetas,
  atribuição opcional de autor/obra para citações e localização opcional. Preservar
  Unicode, quebras de linha e textos longos. Não guardar binários nesses campos.
- Localizações: página física/PDF, CFI EPUB, segundos de áudio ou capítulo. São
  referências, sem promessa de estabilidade entre diferentes arquivos.
- Zero, um ou vários livros por registro. Identidade pública da obra por UUID;
  apagar livro remove só o vínculo, preservando o pensamento. Um vínculo principal
  é opcional. Não usar título como chave.
- Conexões direcionais `inspired_by` e `related`, sem reciprocidade implícita.
  `source inspired_by target` significa que a origem foi inspirada pelo destino.
  Impedir autoassociação, duplicatas e ciclos de inspiração; ideias relacionadas
  podem formar ciclos. Remover relação não apaga seus registros.
- Propriedade segue o catálogo físico já existente: SQLite por biblioteca; domínio
  IndexedDB do catálogo Web. Troca Android conserva o fence e recarrega o processo.
  Não criar armazenamento global de registros nem permitir vínculos cruzados.
- Sem importação de anotações antigas, IA, login, sincronização, rede, indexação
  externa ou telemetria de textos. Somente fixtures sintéticas públicas.
- Home futura: somente citações com permissão explícita da biblioteca ativa.
  `homeEligible` começa **false**, inclusive em citações. A escolha precisa ser
  apresentada na fase de UI. Seleção estável por dia, rotação sem repetição precoce,
  fallback discreto, sem enviar conteúdo aos serviços de descoberta.
- Manter regras 2.0 de posse, formatos, status e acompanhamento deliberado.
  Criar registro, abrir leitor ou reproduzir áudio não altera estado de leitura.
- Preservar identidade visual nogueira/carvalho e cards homologados.

## Fases e aceites

| Fase | Entrega | Aceite |
| --- | --- | --- |
| 2.1.1 — Fundação | Migração SQLite, repositórios, serviço, vínculos, persistência Web e backup v3 | CRUD/reabertura, integridade/isolamento, migração aditiva e ciclo sintético íntegro, sem UI nova |
| 2.1.2 — Minha Jornada | Navegação, diário, citações, reflexões e trajetória | Criar/editar/excluir sem SQL; estatísticas intactas |
| 2.1.3 — Obras e leitores | Card Meus Registros e captura explícita de página/CFI/tempo | Vários livros e referência contextual sem alterar leitura |
| 2.1.4 — Citação do Dia | Home, elegibilidade e seleção diária | Só citações autorizadas, estabilidade no dia e rotação |
| 2.1.5 — Conexões | Navegação por ideias, perguntas e filtros avançados | Percorrer citação, reflexão e obras relacionadas |
| 2.1.6 — Estabilização | Homologação Android sintética, regressões e preparação | Fluxos pessoais críticos validados; release anterior preservado |

## Fundação e proteção de dados

Evoluir a versão SQLite 2 para 3 com DDL aditivo, transacional e idempotente.
Não recriar tabelas existentes nem reescrever UUIDs legados. Usar os adaptadores,
mutexes, transações, CAS IndexedDB e motor de restauração atuais.

Backup Híbrido v3 conserva `dados.zip`, manifestos, recibos e mídias opcionais.
`reading.json` recebe a extensão opcional `journey` com registros e relações; seus
bytes participam dos hashes/CRC existentes. Sem extensão significa coleção vazia.
Restaurar em biblioteca isolada, preservando UUIDs pessoais e remapeando IDs locais
pelos UUIDs das obras, na mesma transação do recibo. Não reabrir v1/v2 no fluxo comum.
Codecs antigos não podem anunciar backup completo de conteúdo 2.1 omitindo-o.

Não fazer merge, commit/push, release, mudança de versão/assinatura, APK/AAB ou
instalação Android sem pedido específico. Não restaurar sobre biblioteca pessoal,
limpar banco, usar `pm clear`/uninstall ou publicar fixtures privadas. Testes nativos
em aparelho e dados sintéticos exigem autorização; testes desktop não os substituem.

Relatório da entrega: [Fundação de registros](MINHAESTANTE_2_1_1_FUNDACAO_REGISTROS.md).
