# 5.1A — Leitor PDF integrado na homologação Android

Implementação iniciada em 01/12/2026. Entrada **Ler PDF** na ficha quando existe
anexo `ebook/pdf`. Restrita ao Android DEV/homologação; bundle público e Web/PWA
mantêm os gates anteriores. Não implementa EPUB ou áudio.

## Acesso e apresentação

`PdfReaderGate` carrega a ação sob o gate existente. `PdfReading` consulta os
repositórios do catálogo vinculado ao processo. A bridge recebe somente identidade
de catálogo/livro/anexo, página inicial e apresentação; não recebe URI, caminho,
token de armazenamento ou SQL da interface como autorização de acesso.

`PdfReaderPlugin`, no source set `backup`, usa o resolvedor de catálogo e o motor
SAF existentes. Consulta o vínculo SQLite com parâmetros posicionais, confere UUID,
formato, provider, recibo nativo, tamanho e checksum. Catálogos restaurados também
passam pela política existente de `CurrentLibraryCatalog.binding`. O provider abre
o descriptor somente leitura e conserva seu contador de operação durante todo o
uso. O fence JS de interação também permanece retido até as gravações finais.

O leitor é um diálogo integrado de tela inteira na Activity atual, com renderização
de páginas em worker serial, rolagem vertical, navegação anterior/próxima, zoom por
botões e gesto, indicador de páginas, título e retorno. Reutiliza cores do tema e
rótulos nas seis línguas. Renderiza bitmaps sob demanda com cache de 12 MiB e no
máximo 2,5 milhões de pixels por bitmap; não cria cópias ou temporários de PDFs.
O descriptor só é liberado após drenar o worker. Abertura interrompida também
libera o acesso. A posição começa a persistir após renderização real da página.

Usa o [PdfRenderer do Android](https://developer.android.com/reference/android/graphics/pdf/PdfRenderer),
sem nova dependência. Documentos protegidos, inválidos ou providers com descriptor
não seekable apresentam erro; não há fallback por cópia para outra pasta. Limite
de 10 mil páginas; geometrias que excedam o espaço de layout Android são recusadas.

## Posição e acompanhamento

Última página é `reader_positions.pdf_page`, com numeração começando em 1. Eventos
e SQL passam por uma fila serial. Checkpoints são limitados a uma janela de dois
segundos, sem adiar indefinidamente por rolagem contínua, com flush ao sair/pausar.
Uma interrupção abrupta recupera o último checkpoint confirmado, não promete salvar
eventos ainda em memória. Reabertura usa a página persistida; referência ou revisão
do anexo divergente impede recriar posição invalidada por substituição.

**Abrir e visitar páginas não inicia acompanhamento.** O botão **Acompanhar leitura**
cria ou continua a única sessão ativa existente, gravando progresso `pages` de
origem `reader_device` na mesma transação. Encerrar, sair ou ir ao segundo plano
conclui o segmento deliberado usando o status `completed` já existente. Retomar o
acompanhamento após pausa exige nova ação explícita. Não se adicionou status de
suspensão, tabela ou medição de tempo. Concluir segmento não altera status de
leitura do livro, posse ou modalidades, mesmo exibindo a última página.

No bootstrap do catálogo ativo e na abertura validada, segmentos interrompidos com
progresso `reader_device/pages` são concluídos no horário do checkpoint, não na
hora da próxima abertura. Sessões manuais não são reconciliadas automaticamente.
Atualmente PDF é o único produtor de `reader_device/pages`; um leitor futuro deve
rever essa política antes de reutilizar essa combinação. Histórico na ficha da
homologação também fica disponível na biblioteca original, sob o mesmo gate.

## Verificação e estado

Cinco cenários em `src/__tests__/pdf_reader.test.ts`, com SQLite real **desktop** e
bridge/visualizador simulados: vínculo correto sem início automático, checkpoint e
retomada/reabertura/invalidação, arquivo indisponível sem mutação, isolamento de
catálogo, encerramento/segundo plano e reconciliação de interrupção sem duplicação.
Também foram executadas as regressões existentes da interface de anexos.

Verificações finais:

- `npm test -- src/__tests__/pdf_reader.test.ts src/__tests__/digital_attachments_ui.test.tsx --maxWorkers=2`:
  **87 testes aprovados em dois arquivos**, incluindo os cinco cenários novos.
- TypeScript (`tsc --noEmit` no script de homologação) aprovado; `npm run lint`
  também executado com sucesso durante a implementação.
- Build Vite/PWA público aprovado em `/tmp/minhaestante-pdf-public`; inspeção dos
  assets confirmou ausência de `PdfReaderAction` e da bridge de eventos do leitor.
- `bash scripts/build_android_homologation.sh`, **sem `--apk`**, aprovado: Vite/PWA
  de homologação, `compileHomologationKotlin` e `compileHomologationJavaWithJavac`.
  Assets finais em `/tmp/minhaestante-homologation.TXtrj6`; leitor presente nesse
  bundle. Nenhum teste desktop foi apresentado como teste de transação Android.
- `git diff --check` aprovado. Avisos de tamanho de bundle e depreciações Gradle/API
  Android não impedem a compilação. Não houve cap sync ou regeneração dos assets
  Android rastreados nesta tarefa; o script usa assets independentes.

Não foi repetida a campanha de backups. Foi preparado, fora do repositório, o PDF
`/tmp/minhaestante-pdf-5-1a-sintetico.pdf`: 12 páginas A4, 11.434 bytes, sem dados
pessoais, sem JavaScript ou criptografia; estrutura conferida por `pdfinfo`.

Arquivos desta etapa (há alterações anteriores no workspace que foram preservadas):

| Área | Arquivos |
| --- | --- |
| Leitor/interface | `src/components/PdfReaderGate.tsx`, `PdfReaderAction.tsx`, `src/screens/BookDetailScreen.tsx` |
| Atualização de anexos/histórico | `src/components/DigitalAttachmentsGate.tsx`, `DigitalAttachmentsSection.tsx`, `LibraryReadingHistoryGate.tsx` |
| Persistência/bridge/idiomas | `src/services/reader/PdfReading.ts`, `android.ts`, `messages.ts`, `startup.ts`; `src/App.tsx` |
| Android | `android/app/src/backup/java/com/booknookapp/PdfReaderPlugin.kt`; `android/app/src/main/java/com/booknookapp/DigitalLibraryStoragePlugin.kt`, `MainActivity.java` |
| Regressões/documentação | `src/__tests__/pdf_reader.test.ts`; esta nota e os documentos de contexto/arquitetura |

**Validação física pendente.** Compilação e doubles não comprovam SAF, transações
nativas, apresentação, zoom ou ciclo de vida no aparelho. Geração/instalação de um
novo APK e teste sintético foram solicitados ao usuário em razão da restrição
explícita do `AGENTS.md`; nenhuma geração/instalação está presumida nesta nota.
Não houve alteração de versão/assinatura, publicação, commit/push ou limpeza de dados.

Próxima validação autorizada: associar o PDF sintético pelo fluxo normal a um livro
de teste, abrir pela ficha, rolar, navegar, ampliar e iniciar acompanhamento
explicitamente; sair, conferir posição/progresso, reabrir e verificar retomada após
reiniciar o app. Conferir separadamente segundo plano e interrupção com checkpoint
confirmado, encerramento/reconciliação da sessão e SHA-256 do PDF original antes e
depois. Usar somente homologação e registros sintéticos; não alterar a biblioteca
pessoal nem repetir o ciclo de backup/restauração.

## Geração e instalação autorizadas — 07/12/2026

Na retomada, o usuário selecionou a validação Android do leitor PDF e solicitou
explicitamente gerar e instalar o APK. `build_android_homologation.sh --apk`
concluiu com `BUILD SUCCESSFUL`, usando assets independentes em
`/tmp/minhaestante-homologation.GtHYSr`, sem cap sync ou mudança dos assets rastreados.
Pacote `com.booknookapp.homolog`, versão **31 / 2.0-31**, 13.881.274 bytes,
SHA-256 `6a61b0dee3908df4303b24474b40ed184e2f72c61d596bae7252c62b90d77101`.

A assinatura foi verificada e comparada com o APK anteriormente instalado: mesmo
certificado. Auditoria confirmou leitor PDF no código nativo e no bundle Web,
depuração nativa/WebView desativada, ausência de servidor externo,
`MANAGE_EXTERNAL_STORAGE` e artefatos de dados nos assets. Não houve alteração
de versão ou configuração de assinatura.

`adb install --no-streaming -r` retornou **Success**, atualizando a homologação
existente e preservando sua data original de instalação. Abertura explícita da
MainActivity retornou **Status: ok**, com processo ativo. O APK relido do aparelho
tem o mesmo SHA-256 do auditado. Versão e datas de instalação/atualização do pacote
principal `com.booknookapp` permaneceram iguais às anteriores. As verificações ADB
não consultaram bancos ou arquivos pessoais. Não foram executados uninstall,
limpeza, importação, restauração ou troca de biblioteca.

O PDF temporário histórico não estava disponível nesta retomada. Foi preparado
outro documento sintético de 12 páginas A4, **6.329 bytes**, sem JavaScript ou
criptografia, conferido por `pdfinfo`. SHA-256
`800924651add0f4ca9be67c132bd5e62b84bf829a4628c19669090c068e0169d`.
Uma cópia foi colocada na pasta nova
`Download/MinhaEstante-PDF-5-1A-854f41a1/minhaestante-pdf-5-1a-sintetico.pdf`,
com SHA-256 conferido no aparelho, sem associação a livro.

Na preparação desta retomada passaram os cinco testes PDF e os 82 testes da
interface de anexos, além de 27 regressões v1, lint e bundle Web/PWA de homologação.
Kotlin/Java também compilaram antes do empacotamento. Esses testes usam SQLite
desktop/doubles; instalação e abertura não comprovam leitura física SAF/SQLite.
**A campanha funcional PDF descrita acima continua pendente.** Não houve nova
campanha de backups, geração de AAB, publicação, commit ou push.

Evidências locais sem serial ou conteúdo pessoal:
`/tmp/minhaestante-pdf-install-build.log`,
`/tmp/minhaestante-pdf-install-audit.json`,
`/tmp/minhaestante-pdf-install-before.json`,
`/tmp/minhaestante-pdf-install-outcome.json` e
`/tmp/minhaestante-pdf-device-fixture.json`.

## Correção de flicker na leitura — 07/12/2026

Após a instalação, o usuário confirmou no aparelho a atribuição do PDF, a abertura
e o acompanhamento, mas relatou texto piscando intensamente, inclusive com zoom e
em mais de um PDF. Esse relato é evidência funcional parcial; não comprova os
cenários de retomada, segundo plano ou interrupção descritos acima.

Foi identificado um ciclo de expulsão do cache: duas páginas A4 de largura 1.080
ocupavam juntas 13.201.920 bytes, ultrapassando o cache de 12 MiB. A publicação de
uma removia a outra e invalidava a tela, que solicitava novamente a imagem ausente.
O limite individual de 2,5 milhões de pixels não impedia esse ciclo; ampliar o PDF
podia aumentar a pressão. Uma regressão JVM de pressão de cache reproduz 40 faltas
em 20 desenhos simulados; com o orçamento corrigido, são duas faltas iniciais.
Isso não é captura ou contagem de frames no Android.

`PdfPageRenderBudget.kt` calcula as dimensões em conjunto para todas as páginas
visíveis, reservando a geometria mínima, respeitando o teto individual e deixando
margem dentro dos 12 MiB. A resolução se adapta ao conjunto visível. O cache do
`PdfReaderPlugin.kt` passa a identificar a página, mantendo a imagem anterior
escalada durante mudança de zoom/resolução. Resultados que já não correspondem às
dimensões solicitadas para o viewport são descartados antes da publicação. Apenas
uma renderização permanece pendente; o renderer e a liberação continuam na mesma
fila serial existente. Sem alteração de acesso SAF, SQL, esquema, posição, sessões,
status, posse, modalidades ou gates.

Cinco regressões em `PdfPageRenderBudgetTest.kt` cobrem o ciclo de cache, zoom,
orientações/geometrias diferentes, arredondamento, páginas muito estreitas e plano
estável. São testes puros JVM/modelo de cache, sem executar Canvas ou PdfRenderer.

Verificações desta correção:

- `npm test -- --maxWorkers=4`: **1.183 testes aprovados em 58 arquivos**.
- `npm run lint` e `npm run build` aprovados, com sucesso real de `cap sync android`
  conferido no log. Os dois assets rastreados regenerados foram devolvidos ao
  conteúdo exato anterior ao build.
- Compilação Kotlin/Java e `:app:testHomologationUnitTest`: **151 aprovados, quatro
  ignorados, zero falhas**, incluindo as cinco regressões novas.

A eliminação do flicker nos PDFs relatados ainda exige repetição visual no aparelho.
Não houve leitura de PDFs pessoais pelo agente ou mudança nos dados da biblioteca.

Na continuidade da geração/instalação já solicitada para a validação PDF, foi
gerado e auditado o APK com a correção, incluindo a classe nativa de orçamento.
`build_android_homologation.sh --apk` passou, com assets independentes em
`/tmp/minhaestante-homologation.LEXXmL`. Pacote `com.booknookapp.homolog`, versão
31 / 2.0-31 e mesmo certificado da instalação anterior, 13.881.274 bytes, SHA-256
`a23f509b95e10efdd19b0645c8c22056b3fde19eb9080fc23e5afa8a23bb0c5a`.
Auditoria manteve depuração nativa/WebView desativada, sem servidor externo ou
`MANAGE_EXTERNAL_STORAGE`. `adb install --no-streaming -r` retornou **Success**;
MainActivity com **Status: ok**, processo ativo e hash do APK relido igual ao
auditado. Data original de instalação da homologação preservada; versão e datas
do pacote principal inalteradas. Sem uninstall, limpeza, importação, troca de
biblioteca, mudança de versão/assinatura, commit ou push. A confirmação visual da
correção segue pendente do reteste do usuário; instalação não a substitui.

Arquivos funcionais desta correção: `PdfReaderPlugin.kt`, novo
`PdfPageRenderBudget.kt` e novo `PdfPageRenderBudgetTest.kt`, nos mesmos diretórios
Kotlin funcional/testes da etapa. Documentação atualizada nesta nota, no contexto
e na arquitetura. `git diff --check` aprovado. Evidências locais:
`/tmp/minhaestante-pdf-flicker-tests.log`,
`/tmp/minhaestante-pdf-flicker-native.log`,
`/tmp/minhaestante-pdf-flicker-build.log`,
`/tmp/minhaestante-pdf-flicker-apk-build.log`,
`/tmp/minhaestante-pdf-flicker-audit.json` e
`/tmp/minhaestante-pdf-flicker-install.json`.

Na abertura da fase 5.1B em 07/12/2026, o briefing do usuário confirmou o leitor PDF
funcional, inclusive a correção de flicker. As mudanças seguintes de acompanhamento
e EPUB têm verificação e pendências próprias em
[5.1B — Lendo e EPUB](MINHAESTANTE_5_1B_LENDO_EPUB.md); essa confirmação não é uma
nova campanha automatizada de SAF/SQLite, retomada ou interrupção pelo agente.
