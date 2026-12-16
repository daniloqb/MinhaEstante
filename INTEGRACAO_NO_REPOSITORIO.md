# Publicação segura — MinhaEstante

## O que este pacote contém

- `README.md`: novo documento de apresentação e documentação resumida do aplicativo.
- `public/funcionalidades.html`: landing page de divulgação, responsiva e independente do app React.
- `public/ajuda.html`: guia de utilização e perguntas frequentes.
- `public/marketing/site.css`: identidade visual e estilos das duas páginas.
- `public/marketing/app-icon.webp`: cópia da arte oficial fornecida pelo usuário.
- `public/marketing/banner-biblioteca.webp`, `biblioteca-detalhes.webp`: imagens promocionais geradas para o site, **não capturas de tela do aplicativo**.
- `public/marketing/og-minhaestante.png`: miniatura para compartilhamento em redes sociais.

## Avisos importantes

1. **Nenhuma alteração foi feita diretamente no GitHub.** O repositório não estava disponível para escrita nesta sessão; o arquivo é um pacote de substituição/adicionamento.
2. A leitura pública do README `main` foi possível, mas o conteúdo atual de `public/` não pôde ser enumerado. Por isso, **não modificamos ou substituímos a política de privacidade e demais páginas legais existentes**. Compare antes de integrar; preservar os URLs usados na Google Play.
3. **Não foi criado `public/index.html`** porque o projeto usa Vite, cuja pasta `public` é copiada para a raiz do build. Um `public/index.html` poderia interferir no `index.html` do app. As novas páginas têm nomes próprios.
4. `funcionalidades.html` e `ajuda.html` funcionarão como páginas estáticas quando forem servidas pelo seu pipeline. Se GitHub Pages publicar `docs/` ou uma branch separada, os arquivos precisam entrar no diretório efetivamente publicado ou no processo de deploy. Verifique **Settings → Pages → Build and deployment** e os workflows em `.github/workflows/`.
5. As URLs relativas dos assets foram feitas para a página `funcionalidades.html` no mesmo nível de `marketing/`.
6. O botão Google Play aponta para `com.booknookapp`. Ele pode não abrir para o público até o fim da análise e liberação. Confirme a URL após publicação.
7. A tag `og:image` assume o caminho GitHub Pages `https://daniloqb.github.io/MinhaEstante/marketing/og-minhaestante.png`; se o site estiver hospedado em outro caminho/domínio, corrija.
8. Para não divulgar uma funcionalidade ainda não publicada, o site **não anuncia como disponível** a fase 5.6 (cancelamento de operação, localizações do EPUB e Ir para). O README identifica essa fase separadamente como *em homologação*.
9. Não execute commit ou push automaticamente sem conferir `git status` e `git diff`.

## Integração sugerida

Com o repositório local aberto, faça uma cópia das páginas legais existentes, caso pretenda alterar o deploy. Extraia o ZIP **na raiz do repositório** e revise as diferenças:

```bash
git status --short
git diff -- README.md public/
```

Teste a apresentação pelo servidor de desenvolvimento já configurado:

```bash
npm run dev
```

Abra a URL indicada pelo Vite acrescentando `/funcionalidades.html` ou `/ajuda.html`. Se o projeto não servir essas páginas no dev server, inspecione a configuração do Vite e as rotas estáticas; não altere a rota principal do aplicativo apenas para publicar a landing page.

## Antes da divulgação

- Confirmar que políticas de privacidade, termos e páginas de exclusão de dados continuam disponíveis nos mesmos URLs informados na Google Play.
- Confirmar se a versão pública tem todos os recursos descritos na landing page.
- Validar a página e o menu em smartphone e desktop.
- Confirmar a configuração efetiva do GitHub Pages e a URL da imagem Open Graph.
- Atualizar o botão de loja quando o aplicativo estiver publicamente disponível.
