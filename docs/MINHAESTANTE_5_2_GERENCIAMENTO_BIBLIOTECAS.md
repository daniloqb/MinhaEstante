# MinhaEstante 2.0 — Fase 5.2: verificação do gerenciamento de bibliotecas

Revisão do prompt em **14/12/2026**, sobre a branch `feature/posse-independente`,
commit de referência `8b2ff99`. O repositório estava sem alterações locais ao iniciar.

**As três funções centrais já estavam implementadas nesse commit**, mas não havia
relatório 5.2 nem evidência física específica suficiente para encerrar a fase.
A revisão encontrou e corrigiu um erro que impedia compilar o módulo Android de
exclusão. Não foi criada outra infraestrutura de gerenciamento.

## Implementação encontrada

- `LibraryActivationSection.tsx`: Minhas bibliotecas, nomes legíveis, contagem de
  livros, indicador de ativa, ativação e exclusão com confirmação e quantidade afetada.
- `LibraryEmptySection.tsx` / `LibraryEmptyGate.tsx`: Começar com biblioteca vazia,
  confirmação, preservação das anteriores e recarga após a seleção durável.
- `androidLibrary.ts`: bridge existente para criação, ativação e exclusão, usando
  `DatabaseService.freezeForLibrarySwitch()` e bloqueio diante de resultado ambíguo.
- `LibraryActivationPlugin.kt`: registro de seleção, criação vazia, inventário de
  exclusão e recuperação no bootstrap, sob os monitores e leases existentes.
- `LibraryLifecycle.kt`: proteção da original/ativa, recibo de retirada, contenção
  canônica de caminhos, verificação de hashes e remoção idempotente de inventário.
- `DigitalLibraryStoragePlugin.kt`: inventário SAF, preservação de documentos
  compartilhados, releitura das pastas e confirmação da remoção antes do sucesso.

A disponibilidade permanece restrita ao **Android DEV/homologação**. Os gates
JavaScript e os source sets nativos mantêm as ações fora da versão pública/Web/PWA.
Não houve alteração desse escopo.

## Biblioteca vazia e inicialização

`startEmpty` cria um novo UUID, registra a intenção `CREATING`, prepara um novo
SQLite com o DDL compartilhado, confere domínio vazio e grava origem `empty`.
A seleção `active/previous/generation` é persistida no registro existente por
`AndroidMetadataFiles`/`AtomicFile`. O banco anterior não é apagado ou reutilizado.
Uma criação interrompida é reconhecida por `recoverEmptyCreation()`.

Na inicialização, `DatabaseService.initialize()` chama `resolveStartupLibrary()`
antes de inicializar o adaptador escolhido. O bootstrap valida a seleção e a
identidade do catálogo; uma seleção inconsistente produz erro, sem escolher
silenciosamente a original. O adaptador fica ligado ao catálogo por processo.
A troca drena operações aceitas, bloqueia continuações tardias e recarrega o app.

`BookStorage.shouldImportLegacyCatalog()` retorna falso quando um catálogo isolado
está ativo. Portanto, zero livros nessa biblioteca não autoriza copiar os livros
do fallback legado. O teste dirigido verifica esse comportamento.

**Limpar dados:** o botão e um handler correspondente não foram encontrados na
interface atual. Em Configurações existe a ação de criar uma biblioteca nova.
O bootstrap ainda contém importação legada para a original vazia; isso é uma
possível explicação para uma versão antiga que apenas esvaziasse esse catálogo,
mas **a causa histórica relatada não foi reproduzida nem estabelecida** nesta revisão.
Não se atribui a esta sessão a substituição anterior do botão.

## Exclusão e preservação

A original é protegida. A ativa também é recusada nativamente, independentemente
da ausência do botão na UI. Bibliotecas restauradas ou de origem vazia podem ser
excluídas quando inativas, com identidade/integridade verificadas e sem operações
incompatíveis. Leitores, importações, exportações, leases e restaurações pendentes
podem impedir a operação. A revisão da seleção e do inventário é conferida novamente
após a confirmação.

O plano durável `DELETING` precede a remoção. Ele inclui banco e arquivos auxiliares,
metadados privados do catálogo, capas exclusivas e documentos SAF inventariados.
Referências de outras bibliotecas e recibos globais são consultados; arquivos
compartilhados são preservados. A remoção não percorre pastas de backups externos.
Diretórios desconhecidos, hashes divergentes ou ausência de prova bloqueiam a ação.

O target em retirada não pode ser reativado ou listado como íntegro. O bootstrap
reexecuta o inventário de forma idempotente. Um recibo mínimo permanece fora da
raiz removida para impedir reutilização da identidade e permitir concluir a limpeza
das preferências. Não se promete apagar todos os registros históricos globais.

**Limite concreto de temporários:** o leitor EPUB pode deixar, após encerramento
forçado, um `reader-epub-*.epub` no cache compartilhado. Esse arquivo não registra
a identidade do catálogo. O plano de exclusão atual não o inventaria; portanto,
não comprova a liberação de todo armazenamento potencialmente originado nessa
biblioteca. A revisão não apagou esses arquivos nem presumiu sua propriedade.
O tratamento desse caso precisa ser definido antes de declarar atendimento integral
ao requisito de remoção de temporários exclusivos.

## Ajustes desta revisão

1. `LibraryActivationPlugin.syncDirectory()` referia `OsConstants.O_DIRECTORY`,
   ausente na API Android usada pelo projeto. A compilação reproduziu a falha.
   O código agora abre com `O_RDONLY`, verifica o descritor por `fstat`/`S_ISDIR`
   e somente então executa `fsync`, sempre fechando o descritor. A garantia de
   sincronizar um diretório foi preservada, sem alteração de SQL ou migração.
2. O teste existente de biblioteca vazia foi ampliado: depois do primeiro cadastro,
   reinicializa os módulos, verifica livro/seleção e faz o retorno anterior → nova
   pelos repositórios, conferindo isolamento. A seleção e o banco continuam sendo
   simulados nesse teste; ele não substitui reinício de processo/SQLite Android.

## Respostas ao prompt

| Item | Resultado da verificação |
| --- | --- |
| A — Excluir biblioteca? | Já implementado. A falha de compilação Android encontrada nesta revisão foi corrigida. |
| B — Elegibilidade? | Restauradas e novas vazias, inativas e verificadas. Original, ativa, targets em retirada e estados sem prova suficiente são protegidos. |
| C — Recursos exclusivos? | Há remoção física de banco/auxiliares, inventário privado, capas e documentos SAF exclusivos. A cobertura dos temporários EPUB acima é incompleta; liberação física no aparelho não foi comprovada nesta sessão. |
| D — Compartilhados? | O plano consulta referências de outras bibliotecas, tokens e URIs; os helpers possuem teste JVM de preservação. Sem ensaio SAF compartilhado físico nesta revisão. |
| E — Começar vazia? | Implementado com banco e identidade novos; teste dirigido aprovado. |
| F — Anterior intacta? | Preservada pelo fluxo; comparação de snapshot no teste dirigido. Sem novo ensaio físico. |
| G — Seleção após reinício? | Persistência e bootstrap estão implementados. Reabertura automatizada usa bridge simulada; falta o cenário físico específico da biblioteca vazia. |
| H — Cadastro e reabertura? | Teste dirigido ampliado cobre cadastro, reinicialização dos módulos e alternância. Falta o cenário físico. |
| I — Limpar dados? | A ação ambígua não existe na interface atual; a criação vazia não importa fallback legado. Causa histórica e eliminação do sintoma no aparelho não foram reproduzidas nesta sessão. |
| J — Lendo/leitores/backup? | Continuam usando o catálogo e as barreiras existentes; seus módulos funcionais não foram alterados. Não houve nova campanha desses recursos. |
| K — Android físico? | Nenhum cenário 5.2 foi executado nesta revisão. As evidências anteriores de ativação e backup não comprovam criação vazia/exclusão. |
| L — Pendências? | Homologação dos cenários A/B, interrupção real da exclusão, SAF compartilhado e tratamento dos temporários EPUB sem identidade de catálogo. |

## Validação desta revisão

- Testes dirigidos: **24 aprovados em dois arquivos**,
  `library_activation.test.ts` e `library_management_ui.test.tsx`.
- TypeScript: `npm run lint` aprovado.
- Builds Web/PWA público, aplicação de homologação e shell EPUB aprovados em `/tmp`.
  O shell é uma etapa do script de compilação existente; não houve campanha dos leitores.
- Auditoria dos bundles: bridge e textos das ações presentes na homologação e
  ausentes do público. Source sets e registro nativo conservam o gate existente.
- `compileHomologationKotlin` e `compileHomologationJavaWithJavac` aprovados.
  `testHomologationUnitTest`, filtrado somente para `LibraryLifecycleTest` e
  `LibraryActivationPolicyTest`: **10 testes aprovados**, zero ignorados/falhas/erros.
  São testes JVM locais, sem provider SAF, bootstrap ou transação SQLite no aparelho.
- `git diff --check` aprovado, incluindo verificação separada do novo relatório.

Não foi repetida a suíte completa. Nenhum APK/AAB foi gerado ou instalado;
sem cap sync, commit/push, alteração de versão/assinatura, exclusão de biblioteca
ou arquivo do usuário, importação/restauração, limpeza de dados ou nova fase.

Evidências locais: `/tmp/minhaestante-52-homologation-review.log`,
`/tmp/minhaestante-52-native-review-fixed.log`,
`/tmp/minhaestante-52-public-review.log` e
`/tmp/minhaestante-52-public-isolation-review.json`.

**Estado: implementação central existente e revisada; fase 5.2 não encerrada
como homologada no Android.**

## Atualização do aplicativo principal autorizada — 14/12/2026

Após a revisão, o usuário pediu instalar esta versão como definitiva no smartphone.
Na confirmação de destino, escolheu **atualizar o aplicativo principal** e
**preservar tudo sem zerar ou importar dados**. Essa solicitação autoriza a geração
e instalação desta atualização; não autoriza excluir bibliotecas ou copiar dados
da homologação. O aparelho conectado tinha somente `com.booknookapp` instalado.

### Integração e geração

O pacote principal agora pode usar os mesmos serviços funcionais de bibliotecas,
leitores e backup. `BackupAppPolicy` admite `com.booknookapp` somente com capability
de build, release sem depuração, marker correspondente e identidade física do próprio
sandbox. Os controles de ownership, leases, journals e intenções permanecem.
As ferramentas diagnósticas/fault injection continuam limitadas aos pacotes de teste.

O registro na MainActivity, o DDL empacotado e a lista de identidades JavaScript
foram alinhados com essa composição. Não houve troca de nome do SQLite original,
merge/replace, importação, criação vazia ou alteração de SQL/DDL nesta integração.
O bootstrap segue a seleção durável do próprio aplicativo; não consulta o sandbox
de outro pacote.

`scripts/build_android_primary.sh` reutiliza o preparador existente com `--primary`.
`vite.app-android.config.ts` inclui a interface funcional somente no bundle Android;
o build Web/PWA padrão permanece sem essas ações. Gradle aceita `backupPrimaryAssets`
apenas para tarefas Release e habilita a capability quando recebe esse conjunto.
O script `build_android_apk.sh` também passa a usar essa preparação e mantém a
assinatura com a chave existente. Assets independentes em `/tmp`, sem `cap sync`.

### Verificações da promoção

- **30 testes JavaScript aprovados**, em `library_activation.test.ts`,
  `library_management_ui.test.tsx` e `backup_v2_android_connections.test.ts`.
  A bridge simulada passa a aceitar principal/homologação com o mesmo contrato
  owned de conexão e continua recusando identidades estrangeiras.
- **33 testes JVM aprovados**, zero falhas/erros/ignorados, apenas
  `BackupAppPolicyTest`, `IsolatedRestorePolicyTest`, `LibraryActivationPolicyTest`,
  `LibraryLifecycleTest` e `SyntheticExportPolicyTest`.
- TypeScript, bundles principal/shell, Kotlin/Java e `assembleRelease` aprovados.
  O empacotamento foi executado depois da autorização específica do usuário.
- Build Web/PWA público e auditoria de ausência das ações de bibliotecas aprovados.
- APK auditado: pacote/versão corretos, sem depuração nativa/WebView, servidor externo,
  `MANAGE_EXTERNAL_STORAGE`, materiais de assinatura, bancos ou backups nos assets.
  Serviços funcionais, schema e shell com licenças presentes.
- Certificado do APK novo igual ao do APK relido do principal antes da atualização.
  A senha fornecida em arquivo local foi usada apenas pelos processos de assinatura;
  seu conteúdo não foi registrado nem copiado para o repositório.
- `git diff --check` aprovado. Suíte completa e campanhas de backup/leitores não repetidas.

### Instalação e preservação

APK principal **31 / 2.0-31**, **14.076.047 bytes**, SHA-256:
`fa6d2a019c12cddbb138ef9499585a9409a3a553a35fbe70fc924dc270c81c5d`.

Executada atualização com `adb install --no-streaming -r`, sem uninstall ou limpeza.
O APK relido do aparelho depois da atualização tem o mesmo hash do assinado/auditado.
Pacote, versão, data original de instalação e diretório de dados foram preservados;
somente a data de atualização mudou. MainActivity abriu com `Status: ok`, lançamento
`COLD` e processo ativo. Uma segunda abertura foi `WARM`, sem crash do próprio
pacote encontrado no buffer consultado. A tela inicial foi conferida com os
cadastros e capas existentes visíveis, sem erro de banco observado.

Essa evidência confirma atualização no lugar e carregamento da biblioteca existente;
**não é comparação de todas as colunas, hashes do SQLite ou inventário completo de
arquivos pessoais antes/depois**. Não houve leitura/extração do banco privado,
importação/restauração, troca de catálogo, cadastro/exclusão ou teste destrutivo.
As pendências físicas específicas da fase 5.2 e dos temporários EPUB continuam
válidas; instalar no principal não as transforma em cenários aprovados.

Evidências sem credenciais em `/tmp/minhaestante-principal-install-eh8n3sox/`:
`before.json`, `pre-install.json`, `audit.json`, `after.json`, `outcome.json` e
`public-isolation.json`; APKs anterior, assinado e relido no mesmo diretório.
Capturas de interface permanecem locais, fora do repositório e deste relatório.
Logs de geração/JVM: `/tmp/minhaestante-52-primary-build.log` e
`/tmp/minhaestante-52-primary-jvm.log`. Nenhum AAB, release público, commit ou push.
