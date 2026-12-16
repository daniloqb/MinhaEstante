<div align="center">
  <img src="public/marketing/app-icon.webp" width="128" alt="Ícone do MinhaEstante: livros coloridos sobre uma prateleira, com arco dourado" />

  # MinhaEstante 📚

  **Sua biblioteca, suas leituras, sua história.**

  Catálogo pessoal de livros físicos, e-books e audiolivros, com uma estante visual inspirada em madeira nobre, leitura integrada e armazenamento local.

  [Conheça os recursos](public/funcionalidades.html) · [Como usar](public/ajuda.html) · [Problemas e sugestões](https://github.com/daniloqb/MinhaEstante/issues)
</div>

![Biblioteca clássica em tons de nogueira](public/marketing/banner-biblioteca.webp)

## Sobre o aplicativo

O **MinhaEstante 2.0** é um aplicativo de organização e acompanhamento de leituras para **Android** e interface **Web/PWA**. Ele reúne seu catálogo, suas listas de leitura e seus arquivos digitais em uma experiência que lembra uma biblioteca pessoal. Seus livros e registros são armazenados localmente; recursos de descoberta e consulta a bases bibliográficas dependem de internet.

> **Disponibilidade:** a versão 2.0-33 foi submetida à análise da Google Play em dezembro de 2026. A disponibilização depende da aprovação e da configuração da trilha de publicação. A fase 5.6 contém melhorias posteriores em homologação; não confundir código em desenvolvimento com recursos já distribuídos na loja.

## Funcionalidades

### 📚 Biblioteca visual e organização

- **Minha Estante:** modos de capas e lista, com prateleiras de madeira e rolagem vertical; no agrupamento **Nenhum**, a grade responsiva possui uma base visual por linha.
- **Abas específicas:** Meus Livros, Lendo, Lido, Quero Ler e Emprestado.
- **Agrupamentos:** Nenhum, ano de leitura, autor e gênero, conforme a aba e apresentação disponíveis.
- **Preferências independentes:** organização, ordenação, busca, visualização e filtros persistidos por aba e por biblioteca, quando aplicáveis.
- **Bibliotecas separadas:** criar uma biblioteca vazia, alternar catálogos e excluir bibliotecas inativas elegíveis, sem misturar os acervos.
- **Livro não é sinônimo de exemplar físico:** controle de posse independente da existência de formatos físico, e-book e audiolivro.

### 🔎 Cadastro, descoberta e detalhes

- Busca por título, autor ou **ISBN**, com consulta a fontes como **Google Books, Open Library e BrasilAPI**, conforme disponibilidade.
- **Leitura de código de barras ISBN pela câmera** em dispositivos compatíveis.
- Cadastro manual, pesquisa externa, edição dos metadados, capa, editora, autores, gênero, páginas, sinopse, notas e observações pessoais.
- Avisos para possíveis duplicidades, evitando registros repetidos involuntariamente.
- **Home com descoberta literária:** Em alta entre leitores, Recomendado para você e Porque você gosta de..., com informações obtidas de serviços externos, seleção contextual e cache para acesso posterior. Tendências de leitura **não equivalem a vendas**.
- Acesso direto aos detalhes de cada obra, seus formatos e ações disponíveis.

### 📖 Leitura de EPUB e PDF

- Associação de **até um arquivo de e-book por obra**, em **EPUB ou PDF**, no armazenamento gerenciado do aplicativo Android.
- **Leitor EPUB:** capítulos e sumário, ajuste de fonte, entrelinha e aparência, navegação e retomada pela posição **CFI**.
- **Leitor PDF:** navegação entre páginas, zoom e retomada da posição.
- Leitura imersiva nos leitores Android: barras escuras translúcidas, toque para mostrar os comandos e ocultação automática; conteúdo ocupa a área útil sem reservar faixas vazias para os controles.
- Abertura e retomada do arquivo **não alteram automaticamente** o status de leitura.

### 🎧 Audiolivros

- Associação de **até um audiolivro por obra**, independente do e-book.
- Reprodução local de **MP3, M4A e M4B** no Android com **Media3/ExoPlayer**.
- Play/pause, saltos de ±15 segundos, ajuste de velocidade, progresso e retomada de posição.
- Capítulos quando os metadados do arquivo oferecem essa informação; reprodução em segundo plano e controles de mídia do sistema, conforme compatibilidade do aparelho.
- Temporizador de reprodução e player com capa, título, autor e controles organizados.

### 📊 Acompanhamento, histórico e empréstimos

- Estados **Quero Ler, Lendo e Lido**, com registros de leitura e histórico de releituras; outros estados e controles de posse permanecem disponíveis nas telas correspondentes.
- Acompanhamento de livros físicos por páginas; para arquivos digitais, posições de EPUB/PDF e tempo de audiolivro.
- **Continue lendo** na Home e retomada direta dos arquivos vinculados.
- Registro de livros emprestados, com acompanhamento de itens ativos e histórico de devoluções.
- Estatísticas e indicadores de leitura disponíveis no aplicativo.

### 💾 Backup, restauração e privacidade dos dados

- **Backup Híbrido v3 no Android:** pasta de backup com `dados.zip` (catálogo, capas e registros) e comprovante de integridade `backup-completo.json`.
- Inclusão **opcional e independente** dos arquivos de e-books e audiolivros, fora do ZIP de dados, nas respectivas pastas de mídia.
- Seleção de pasta pelo **Storage Access Framework (SAF)** do Android; restauração em biblioteca isolada, sem substituir automaticamente a biblioteca ativa.
- Armazenamento local usando **SQLite** no Android; a versão Web/PWA utiliza adaptações próprias de armazenamento e pode ter capacidades diferentes das integrações nativas.
- **Sem sincronização automática entre dispositivos.** A transferência do acervo requer os mecanismos explícitos disponibilizados no aplicativo.
- Backups legados v1/v2 não devem ser apresentados como compatíveis com a restauração v3 sem uma etapa de conversão específica.

### 🎨 Personalização

- Temas **Nogueira escura** e **Carvalho claro**, com superfícies e textos adaptados à paleta escolhida.
- Visual de capas com prateleiras e modos de apresentação adequados à largura da tela.
- Interface com suporte a vários idiomas, incluindo português, inglês, espanhol, francês, alemão e italiano.

## Android x Web

O site web permite explorar e gerenciar funcionalidades compatíveis com o navegador. **Leitores e reprodução nativos, SAF e integrações Media3/SQLite Android exigem o aplicativo Android** e podem não estar disponíveis na PWA. Recursos que consultam catálogos externos requerem conexão; acervo já armazenado e arquivos locais são orientados ao uso offline.

## Como funciona o backup v3

```text
MinhaEstante-backup/
├── dados.zip
├── backup-completo.json
└── arquivos/                       # somente se mídias foram incluídas
    ├── ebooks/
    └── audiolivros/
```

A estrutura efetiva das subpastas varia conforme a seleção das mídias. O ZIP de dados não incorpora automaticamente os arquivos digitais grandes. Guarde a pasta inteira se desejar restaurar também as mídias selecionadas. Consulte os comandos e avisos do aplicativo antes de excluir bibliotecas ou arquivos.

## Projeto e tecnologias

- **Interface:** React 19, TypeScript, Vite, Tailwind CSS.
- **Aplicativo Android:** Capacitor, Kotlin/Java, Gradle.
- **Persistência:** SQLite no Android; adaptadores Web para as capacidades suportadas.
- **Leitor EPUB:** epub.js, com retomada por CFI.
- **Áudio:** AndroidX Media3 / ExoPlayer.
- **Fontes bibliográficas:** Google Books, Open Library e BrasilAPI, sujeitas a disponibilidade e limites dos provedores.

## Executar em desenvolvimento

```bash
npm install
npm run dev
npm run lint
npm test
```

Para gerar APK ou AAB de publicação, **siga `AGENTS.md`, a documentação em `docs/` e os scripts de release do repositório**. O build Android requer configuração local de SDK e assinatura; não coloque credenciais nem arquivos keystore no Git.

## Versões e manutenção

- **1.x:** catálogo, estante, pesquisa e organização de leituras.
- **2.0:** biblioteca digital local, anexos, EPUB/PDF, audiolivros, acompanhamento, múltiplas bibliotecas, Backup Híbrido v3 e Home/Estante aprimoradas.
- **5.6 (em homologação, não anunciada como publicada):** cancelamento recuperável de associação de arquivos, progresso percentual/localização EPUB e navegação direta em EPUB/PDF.

## Colaboração e suporte

Dúvidas, defeitos e sugestões podem ser registrados em [Issues](https://github.com/daniloqb/MinhaEstante/issues). Antes de relatar um problema, retire dados pessoais, arquivos de livros protegidos por direitos autorais e quaisquer segredos de logs ou capturas.

---

**MinhaEstante — porque cada livro faz parte da sua história.**
