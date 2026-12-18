# Booknook / MinhaEstante 2.1.4 — Citação do Dia

Implementação local de 17/12/2026 na branch `feature/posse-independente`.
O workspace já continha as alterações não commitadas da Fase 2.1.3; elas foram
preservadas. Esta entrega está pronta para homologação Android, sem teste físico.

Sem commit/push/merge, release, APK/AAB, instalação, mudança de versão/assinatura,
limpeza de dados, exclusão/restauração de bibliotecas ou acesso a dados pessoais.
Não foram alterados leitores, arquivos digitais, SQL/esquema v3 ou backup v4 nesta
fase. A Fase 2.1.5 não foi iniciada.

## A. Localização do card

A Home efetiva é `LandingHomeScreen`, montada por `App` na aba `INICIO`.
**Citação do Dia** aparece depois dos quatro atalhos e antes do convite de
preferências/carrosséis. Usa `PaperCard`, a tipografia serifada e as paletas
Nogueira escura/Carvalho claro existentes. As outras seções não foram reordenadas.

A prévia tem até 420 unidades UTF-16, sem deixar um par substituto Unicode cortado
no final, e limite visual de cinco linhas. Autor e título associado têm até duas
linhas. O corpo original permanece integral no banco. Toda a área de texto e a
ação **Ver citação** abrem a consulta.

## B. Elegibilidade e atribuição

A origem é exclusivamente `PersonalEntryService.eligibleQuotes()`, no adaptador
da biblioteca ativa. Antes de selecionar/exibir, a regra do domínio é validada:
`type === 'quote'`, `homeEligible === true` e registro válido, incluindo corpo não
vazio. Reflexões, anotações, registros livres e citações não autorizadas não entram.
A abertura completa consulta novamente UUID e elegibilidadea no banco atual.

A autoria explícita tem prioridade; na ausência dela, usa-se a autoria da obra
principal ou da primeira obra associada disponível, seguindo a apresentação já
usada pela Jornada. O título vem do catálogo carregado. Campos ausentes são omitidos,
sem atribuições ou obras inventadas. Todos os livros aparecem no detalhe completo.

`homeEligible` continua desmarcado por padrão e exclusivo de citações. Apenas o
texto explicativo do formulário foi atualizado para refletir a Home agora ativa.
Não há envio de citações à rede, APIs, Gemini, Firebase, geração ou resumo por IA.
Os feeds bibliográficos anteriores da Home continuam independentes deste recurso.

## C. Seleção diária

`QuoteOfDayRotation` usa `getFullYear`, `getMonth` e `getDate` do dispositivo,
formando sua data civil local. Não usa a data UTC de `toISOString` para selecionar.
Se a escolha guardada pertence ao mesmo dia e continua elegível, mantém seu UUID,
mesmo que texto, atribuição ou vínculos tenham sido editados ou novas citações entrem.

A consulta acontece na abertura da Home, em mudanças relevantes, atualização manual
e retorno/foco. O retorno nativo/visibilidade reutiliza o mecanismo de retomada da
Home. Enquanto montado, há também um único temporizador para a próxima meia-noite
local, recalculado depois de disparar; não há polling periódico do banco, tarefa
agendada do sistema, notificação ou dependência de rede.

## D. Rotação sem repetição precoce

O estado registra os UUIDs já apresentados no ciclo. Ao mudar o dia ou invalidar
a escolha atual, seleciona um UUID elegível ainda não visto. A ordem tem aparência
aleatória, calculada por hash estável da biblioteca, rodada e UUID; o início é
semeado pela data local. Não há sorteio a cada render ou abertura.

Quando todas as citações disponíveis já foram vistas, inicia outro ciclo. Havendo
alternativas, evita repetir imediatamente a última na fronteira entre ciclos.
Com cinco citações estáveis, as cinco são percorridas antes de repetir.

Adições não trocam uma escolha válida do mesmo dia; passam a participar das opções
não vistas. Exclusão/revogação da selecionada força substituição por outra elegível,
inclusive no mesmo dia. UUIDs vistos mas temporariamente inelegíveis permanecem no
histórico até o ciclo terminar, evitando reapresentação precoce se forem reautorizados.
Com uma citação, ela pode se repetir; com nenhuma, apresenta o convite.
Dias sem abertura não consomem artificialmente citações do ciclo.

## E. Reabertura e persistência mínima

O mesmo armazenamento local de preferências de apresentação já utilizado pelo app
é usado para metadados, em chave isolada:

```text
minha_estante_quote_day_v1:<catalogId codificado>
{ version, day, selectedUuid, seen: UUID[], round }
```

Não são armazenados corpo, autoria, título, localização ou cópias dos registros
nessa preferência. O texto é sempre consultado no catálogo. Não há migração de banco.
A preferência não integra o backup v4 e é específica da instalação/biblioteca.

Metadados inválidos são descartados com segurança. Falha de armazenamento mantém
o recurso utilizável com metadados em memória; não se usa outra citação privada
como fallback. Com persistência negada/apagada, a conservação do ciclo após encerrar
o processo não é garantida. A escolha inicial é determinística para biblioteca,
data e conjunto elegível, mas a memória de ciclos depende da preferência salva.

## F. Ausência de citações

Um card compacto convida a guardar citações em Minha Jornada e escolher quais
aparecem na Home. **Minhas Citações** abre diretamente essa área da Jornada pela
navegação existente, sem dados fictícios. A Home permanece funcional.
Durante a consulta há um carregamento compacto; falha do banco oculta somente esse
card, sem expor conteúdo cuja autorização não pôde ser conferida.

## G. Registro completo compartilhado

O trecho de visualização completa anteriormente embutido em `JourneyScreen` foi
extraído para `PersonalEntryDetail`, com o mesmo `JourneyDialog`, texto integral,
datas, autoria, obras, localização, etiquetas e indicadores. Jornada e consulta
por obra continuam usando esse componente com edição/exclusão existentes.

A Home usa a mesma visualização em modo de consulta, com Voltar e acesso às obras.
Não há outro editor. Fechar o diálogo retorna à Home sem mudar a seleção nem a
rolagem da página. Abrir a citação só chama consultas de registros e vínculos;
não inicia leitura/player, não escreve posições, sessões, progresso, status,
posse ou empréstimos.

## H. Atualização e isolamento

`personal-entries-changed` invalida imediatamente a exibição e o detalhe enquanto
os dados são reconsultados. Texto/vínculos atuais aparecem sem mudar o UUID se
continuar elegível; exclusão/revogação escolhe um substituto. Mudanças do catálogo
de livros também atualizam as atribuições. Não há consulta contínua.

Cada biblioteca tem chave própria de rotação. O card possui chave React por catálogo;
uma mudança desmonta o conteúdo anterior antes de apresentar o próximo. As consultas
capturam identidade e revisão da solicitação, verificadas antes de selecionar,
gravar metadados ou publicar resultados. Respostas atrasadas não reapresentam
texto de outra biblioteca. Os serviços permanecem ligados ao adaptador imutável
do processo e ao fence existente; não foi criado um catálogo global de citações.

## I. Arquivos desta fase

- `src/services/journey/quoteOfDay.ts`: elegibilidade defensiva e rotação/metadados.
- `src/components/home/QuoteOfDayCard.tsx`: card, atualização e abertura segura.
- `src/components/journey/PersonalEntryDetail.tsx`: visualização compartilhada,
  indicadores e helpers de autoria/obras extraídos da Jornada.
- `src/screens/JourneyScreen.tsx`: uso do detalhe compartilhado e área inicial opcional.
- `src/screens/LandingHomeScreen.tsx`: card e revalidação no ciclo de vida existente.
- `src/App.tsx`: convite encaminhado diretamente a Minhas Citações.
- `src/i18n/journey.ts`: título, ação, convite e descrição da autorização nos seis
  idiomas existentes, sem frases fixas nos componentes novos.
- `src/__tests__/quote_of_day.test.tsx` e este relatório.

Outras diferenças locais pertenciam à Fase 2.1.3 já presente no início e não foram
tratadas como alterações novas desta entrega.

## J. Verificações executadas

Somente fixtures sintéticas; sem campanha completa da suíte.

| Verificação | Resultado |
| --- | --- |
| Vitest dirigido, quatro arquivos | **37 aprovados**, incluindo dez testes novos |
| `npm run lint` (`tsc --noEmit`) | Aprovado |
| Build Web/PWA, diretório temporário limpo | Aprovado |
| Build de homologação, diretório temporário limpo | Aprovado |
| Chrome desktop isolado, IndexedDB real | **12 verificações aprovadas** |
| `git diff --check` | Aprovado |

Comandos:

```sh
npx vitest run src/__tests__/quote_of_day.test.tsx \
  src/__tests__/journey_interface.test.tsx \
  src/__tests__/journey_reader_integration.test.tsx \
  src/__tests__/landing_home_navigation.test.ts \
  --maxWorkers=1 --no-file-parallelism
npm run lint
npx vite build --outDir /tmp/minhaestante-2-1-4-web --emptyOutDir
npx vite build --config vite.app-homologation.config.ts \
  --outDir /tmp/minhaestante-2-1-4-homolog --emptyOutDir
```

Testes novos: somente citações válidas/autorizadas; estabilidade após reabertura e
alteração da ordem da consulta; três ciclos de cinco sem repetição precoce;
adição/exclusão/revogação; nenhuma/uma citação; metadados separados e corrompidos/
negados; data local ainda no dia anterior ao UTC; card longo e autoria da obra;
registro original completo com snapshot Web do domínio inalterado; atualização de
texto/autoria; convite; virada à meia-noite sem polling; resposta atrasada de outra
biblioteca; revalidação antes de abrir e falha do banco. As regressões existentes
cobrem formulário, consulta/edição/exclusão compartilhadas e integração por obra.

Chrome isolado conferiu convite, acesso direto a Minhas Citações, elegibilidade e
atribuição reais, limite visual da prévia, detalhe integral com Unicode/parágrafos
e página, seleção estável entre telas e após recarga, metadados sem texto, modo
claro em 360 px (escuro em 390 px), atualização sem rotação, substituição após
revogação e retorno ao convite após exclusão. Nenhum perfil pessoal foi acessado.

Avisos anteriores de chunks/imports do Vite permanecem. `npm run build` não foi
usado porque inclui `cap sync android`; TypeScript e bundles foram validados
separadamente. Não houve sync, Gradle, compilação nativa, APK/AAB ou instalação
nesta fase, que não modifica código nativo.

## K. Homologação Android pendente

- Layout nos dois temas e tamanhos de tela reais, texto longo, abertura/Voltar e foco.
- Reabertura do aplicativo, seleção diária no fuso do aparelho e retomada após
  meia-noite/segundo plano.
- Consulta no plugin SQLite nativo, eventos de atualização, exclusão/revogação e
  isolamento após troca de bibliotecas sintéticas.
- Persistência da preferência no WebView real e coexistência com os fluxos anteriores.

Testes React, Web/IndexedDB e Chrome desktop não comprovam funcionamento físico.
As pendências anteriores das fases 2.1.1–2.1.3 permanecem com seus próprios relatórios;
esta entrega não declara homologação dos leitores ou do backup.

## L. Limitações conhecidas

A consulta `eligibleQuotes()` conserva o contrato anterior de listar os registros
correspondentes integralmente no serviço. Só uma citação fica no estado do card;
esta fase não otimiza SQL ou introduz paginação. Metadados perdidos não permitem
reconstruir o histórico de ciclos, e restaurações para outro catálogo têm seleção
própria. Alterações de relógio/fuso são reavaliadas ao abrir/retomar/focar a Home.

Não há sincronização do histórico entre instalações, fonte externa, IA,
notificação, widget, compartilhamento, captura de seleção, interface de conexões
ou novas estatísticas. A consulta da Home é somente leitura; edição/exclusão
continuam disponíveis em Minha Jornada.
