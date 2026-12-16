# MinhaEstante 2.0-33 — correção e auditoria do release

16/12/2026. Branch `feature/posse-independente`. A alteração local de versão
`33 / 2.0-33` já existia ao iniciar a tarefa e foi preservada.

| Pergunta | Resposta |
| --- | --- |
| A — Causa dos 14 testes | O helper executava `App()` diretamente e simulava parcialmente hooks do React. O novo `useLayoutEffect`, corretamente usado pelo App, ficava sem dispatcher React. |
| B — Local da falha | Infraestrutura de testes. React e React DOM instalados: 19.3.0, com uma única resolução de React no `npm ls`; nenhuma evidência de duplicação. |
| C — Correção | Renderizador React compatível, `act`, bootstrap assíncrono com armazenamento sintético e isolamento das telas filhas. Removido o mock de React e a injeção de estados por índice. Preservadas as verificações de posse, modalidades, metadados, status, cadastro e navegação. |
| D — 34 testes originais | Todos passaram. Acrescentadas duas regressões de retorno à Estante: 36 testes no arquivo. |
| E — Suíte completa | 1.275 testes aprovados em 68 arquivos; uma única execução completa após o diagnóstico. Nenhum teste desabilitado. |
| F — Retorno à Estante | `App.tsx` não foi alterado. As duas regressões executam o `useLayoutEffect` real e verificam restauração de 640 px, manutenção do filtro e consumo único da posição salva. O teste simula `scrollTo`; não mede layout físico Android. |
| G — Recursos em produção | Sim, na composição funcional compilada e auditada. Flags, manifesto, classes e 61 assets conferem. O AAB assinado ainda precisa da verificação final; presença/compilação não equivalem a teste físico da variante Release. |
| H — Gates bloqueantes | Existiam gates bloqueantes de recursos digitais no script antigo e de áudio no JS, source set, dependências, manifesto, registro do plugin e política nativa. Foram corrigidos especificamente para o pacote principal preparado; DEBUG e diagnósticos permanecem restritos. |
| I — AAB gerado | Não. As senhas de assinatura não estão disponíveis na sessão; o fluxo foi preparado para entrada interativa local. |
| J — Caminho/tamanho/hash/versão | Destino esperado: `release/booknook-v2.0-33-build33.aab`, pacote `com.booknookapp`, código 33, nome 2.0-33. Tamanho e SHA-256 ainda não existem para este release. Artefatos antigos não foram apresentados como novos. |
| K — Compatibilidade da assinatura | Keystore existente localizado, sem criar/substituir chave e sem ler/guardar senhas. Compatibilidade do novo AAB pendente até a assinatura. A auditoria final exige o mesmo SHA-256 de certificado do AAB local 2.0-31. Isso não é uma consulta à configuração de Play App Signing do Console. |
| L — Pendências antes do upload | Executar a geração assinada localmente, concluir as verificações do artefato e confirmar no Console que o código 33 está disponível. A composição Release com áudio ainda não foi instalada/testada fisicamente nesta tarefa. |

O script anterior usava `vite.config.ts` (`__ATTACHMENTS_DEV_BUILD__=false`,
`__AUDIOBOOK_DEV_BUILD__=false`) e `bundleRelease` sem `backupPrimaryAssets`.
Assim, embora classes de backup estivessem no source set Release, sua capability
permanecia falsa; o shell EPUB também não era preparado por esse fluxo.
O áudio ficava excluído da produção em várias camadas independentes.

O fluxo oficial agora prepara os assets por `build_android_primary.sh`, reutilizando
`build_android_homologation.sh --primary --prepare-only`. Essa preparação produz
bundle Android, shell EPUB/licenças, registro de plugins, SQL de runtime existente
e marker do pacote principal. Não houve alteração de SQL, esquema ou migrações.
A compilação usa explicitamente `-PbackupPrimaryAssets` tanto na verificação
quanto no empacotamento; as duas capabilities ficam habilitadas nesse caminho.
O áudio reutiliza o player/serviço Media3, sem mudar sua lógica de reprodução,
checkpoints ou acompanhamento. A política nativa agora permite o principal com
capability, mantendo as validações existentes de sandbox, seleção e catálogo.

| Recurso | Composição de produção |
| --- | --- |
| Biblioteca digital | Flag Android funcional, gate nativo e `DigitalLibraryStorage`, incluindo resolução de bibliotecas existentes. |
| PDF | `PdfReaderPlugin` e UI funcional compartilhada. |
| EPUB | `EpubReaderPlugin`, UI e shell com dependências/licenças. |
| Audiolivros | Flag JS, `AUDIOBOOK_ENABLED`, source set `src/audio`, dependências ExoPlayer/MediaSession, plugin e serviço no manifesto Release. |
| Lendo | `ReadingFeatureGate` habilitado pelo mesmo ambiente funcional; nenhuma abertura passa a iniciar acompanhamento. |
| Backup Híbrido v3 | `HybridBackupGate` e motores existentes, sem mudança de formatos/compatibilidade legada. |
| Restauração e bibliotecas | Plugins existentes e seleção/sandbox próprios de `com.booknookapp`, sem copiar dados da homologação. |
| Home e filtros da Estante | Mesmo App/fontes atuais, sem alterações funcionais ou visuais. |
| Fases 5.5.3/5.5.4 e ícone | Fontes e recursos comuns atuais; sem overrides visuais para Release. A auditoria final compara os 15 PNGs de launcher com as fontes oficiais, normalizando apenas RGB de pixels totalmente transparentes que o AAPT2 pode descartar. |

Os nomes legados `__ATTACHMENTS_DEV_BUILD__` e `__AUDIOBOOK_DEV_BUILD__` foram
mantidos para evitar uma renomeação ampla. Neste caminho habilitam recursos de
produto; não habilitam `import.meta.env.DEV` nem `BuildConfig.DEBUG`. O gate
`development` do armazenamento continua exigindo DEBUG e `.dev`. A Activity de
prova de ZIP permanece no source set debug. O manifesto de produção acrescenta
somente as permissões necessárias ao áudio: serviço em primeiro plano, reprodução
de mídia e wake lock; o armazenamento continua SAF, sem permissões amplas.
O Capacitor funcional mantém logs nativos desabilitados e WebView sem depuração.

O novo `verify_release_assets.py` confere manifesto, pacote/versão, flags compiladas,
marker, config/plugins, classes compiladas, chunks e igualdade dos assets mesclados.
Na geração assinada, também lê diretamente o manifesto protobuf do AAB, compara
assets e ícones, verifica classes no DEX e recusa materiais privados/diagnósticos.
O script de release exige `jar verified.` além do exit code de `jarsigner` e aplica
o pin do certificado anterior antes de copiar o resultado para `release/`.
O alias `npm run build:release` foi adicionado; `build:aab` agora usa o mesmo fluxo,
evita o caminho antigo que empacotava o bundle Web e reassinava o JAR à parte.

Certificado público de referência, extraído do AAB local 2.0-31:
`62FBC4A3F404CD84E85C3706F5574CB1EF4879020092F08AE2116847B261E3EF`.

Validações realmente executadas:

- `npx vitest run src/__tests__/ownership_ui.test.ts`: 34/34 testes originais aprovados após a correção.
- Após acrescentar as regressões: ownership + `shelf_presentation.test.tsx`, 48/48 (36 + 12).
- Fluxo oficial `build_release_artifacts.sh --version-code 33 --version-name 2.0-33 --check`: TypeScript aprovado, **1.275/1.275** testes em **68/68** arquivos, build Web, `cap sync android`, bundle Android funcional e shell EPUB aprovados.
- A primeira chamada Gradle do fluxo acima parou por restrição do sandbox ao lock de `~/.gradle`. Somente as etapas Android restantes foram retomadas com acesso ao cache; a suíte JavaScript não foi repetida. Não apresentar essa primeira chamada do script como exit code zero.
- `compileReleaseKotlin`, `compileReleaseJavaWithJavac`, `processReleaseMainManifest`, `mergeReleaseAssets` e `testReleaseUnitTest`, usando exatamente `/tmp/minhaestante-release.Sfrk6U` e `-PbackupPrimaryAssets`: **BUILD SUCCESSFUL**.
- JVM Release: **181 testes aprovados, quatro ignorados, zero falhas/erros**, em 25 classes. Os quatro ignorados já exigem fixtures sintéticas externas de inspeção/staging/interoperabilidade; nenhum teste foi desabilitado nesta tarefa. Os três testes de `AudioPolicyTest`, incluindo produção e recusa do diagnóstico sintético, passaram.
- Auditoria dos resultados reais aprovada: `DEBUG=false`, ambas as capabilities verdadeiras, pacote/versão corretos, serviço Media3, permissões restritas, classes dos leitores/plugins e igualdade de **61 assets** preparados/mesclados (**53 públicos, quatro EPUB, quatro de configuração/schema/marker**).
- Pixels visíveis dos 15 PNGs de launcher compilados conferidos com as fontes oficiais. O auditor usa `/usr/bin/python3` com Pillow, já disponível no ambiente e usado pelo preparador de ícones do projeto.
- Ensaios negativos do auditor com cópias exclusivamente temporárias: pacote errado, chunk de áudio ausente e bytes diferentes dos mesclados foram todos recusados.
- Parser do manifesto protobuf conferido contra o AAB local anterior: pacote e versão 31/2.0-31 lidos diretamente do arquivo, sem tratá-lo como artefato novo.
- Sintaxe Bash dos três scripts alterados e `git diff --check` aprovados.

Logs locais: `/tmp/minhaestante-33-ownership.log`,
`/tmp/minhaestante-33-targeted.log`, `/tmp/minhaestante-33-release-check.log`
e `/tmp/minhaestante-33-android.log`. O script `npm run build` não foi repetido:
o fluxo oficial executou suas etapas de TypeScript/Vite/sync com falhas bloqueantes,
sem o `|| true` daquele atalho. Os builds emitiram avisos de chunks grandes/imports
mistos e deprecações Gradle, sem falhas. Não houve testes instrumentados nem
instalação em dispositivo Android nesta tarefa.

Também foram aprovados os ensaios Gradle `bundleRelease --dry-run`: sem propriedade de assets o empacotamento foi recusado; com os assets corretos o plano de tarefas passou, sem gerar AAB.

O Gradle também recusa `assembleRelease`/`bundleRelease` diretos sem os assets
funcionais preparados, para impedir a geração silenciosa da antiga composição
limitada. Isso preserva o requisito de opt-in e não habilita diagnósticos.

Para gerar localmente após as validações:

```bash
./scripts/build_release_artifacts.sh --version-code 33 --version-name 2.0-33
```

O script solicitará as duas senhas sem eco no terminal, usará o keystore existente
e imprimirá caminho, tamanho e SHA-256 após as verificações. Não informar senhas
no chat ou em argumentos de linha de comando. O fluxo oficial também gera o APK
auxiliar, sem instalar. Nenhum envio/publicação será feito pelo script.

Foram alterados: `ownership_ui.test.ts`, `package.json`/lock, configuração Vite
Android, Gradle, política/teste nativo de áudio, registro do plugin, manifesto
Release, scripts de preparação/AAB/release, auditor de assets e este relatório. `cap sync android` também regenerou os dois arquivos versionados `android/app/src/main/assets/public/index.html` e `sw.js`; os assets de Release são isolados desse bundle Web.
`App.tsx`, dados, SQLite, UUIDs, backups pessoais e keystore não foram alterados.
Nenhum APK foi instalado, nenhum dado foi limpo, nenhum commit/push/upload foi feito.
