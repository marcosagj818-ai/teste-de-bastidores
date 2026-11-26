# Bastidores: diagnóstico de operação para lava-jatos

React + TypeScript. Cena 3D em WebGL próprio, animações em CSS/Web Animations, banco no Supabase.
"Bastidores" é um nome provisório (troque em `src/experience/ui.tsx` e `public/index.html`).

## Ver sem instalar nada
Abra `previa.html` (entregue junto) com dois cliques. É a experiência sem banco: nada é enviado.

## Rodar no computador
Precisa do Node 20 ou mais novo.

    npm install
    npm run dev       # http://localhost:5173
    npm run build     # gera a pasta dist/ para publicar

## Ligar o banco (obrigatório para receber respostas)
1. Crie um projeto em https://supabase.com.
2. Em **SQL Editor**, cole e execute todo o arquivo `supabase/schema.sql`.
3. Em **Authentication > Sign In / Providers**, desative o cadastro de novos usuários.
4. Em **Authentication > Users**, crie o usuário de cada pessoa da equipe (senha forte).
5. No SQL Editor, libere cada um:

       insert into public.admins (user_id)
       select id from auth.users where email = 'voce@suaempresa.com.br'
       on conflict do nothing;

6. Em **Project Settings > API**, copie o endereço do projeto e a chave **pública** (anon/publishable)
   para `public/config.js`. Nunca use a chave `service_role` ou `sb_secret_`.
   Na Vercel/Netlify, em vez disso, você pode definir `SUPABASE_URL` e `SUPABASE_ANON_KEY`.

Se usar domínio próprio no Supabase, acrescente-o em `connect-src` no `public/index.html`.

## Publicar
- **Netlify** ou **Vercel**: importe o projeto; as configurações já estão incluídas.
- **Qualquer hospedagem estática** com HTTPS: envie o conteúdo de `dist/`.

Formulário para o cliente: `https://seu-endereco/`
Área da equipe: `https://seu-endereco/#/admin`

## Depois de publicar, confira
1. Responda um diagnóstico de teste pelo celular e veja o protocolo.
2. Entre em `/#/admin`, abra o diagnóstico e depois exclua o teste.

## Como os dados são protegidos
- Visitante não lê nem grava em tabelas; só chama a função de envio, que valida tudo.
- Conta logada que não está em `admins` não vê nada.
- Respostas enviadas não podem ser alteradas pela API.
- Reenvio do mesmo diagnóstico não duplica; há limite de 60 envios por hora no total
  (ajuste em `schema.sql`). Esse limite é um freio simples: para divulgação aberta, adicione CAPTCHA.

## O que saber
- O rascunho fica **no aparelho e navegador** em que a pessoa começou (até 60 dias). Em aparelho
  compartilhado, outra pessoa pode ver o rascunho: use "Começar do zero".
- Contato e respostas são dados pessoais (LGPD). Há autorização no envio e exclusão no painel;
  publique também um aviso de privacidade com o nome da sua empresa e um canal para pedidos.
- "Assuntos que se repetem" é uma busca por palavras-chave, não uma análise do sentido.

## Testes
    npm run test:db          # segurança e validação (precisa do PostgreSQL instalado)
    bash test/start-e2e.sh   # Postgres temporário + imitação local da API do Supabase
    python3 test/e2e.py      # fluxo completo (precisa do Playwright para Python)

## Onde mexer
| O quê | Arquivo |
|---|---|
| Perguntas e opções (se mudar, ajuste também o SQL) | `src/content/questions.ts` |
| Cores, fontes e botões | `src/styles/base.css` |
| Formato do carro | `src/scene/geometry.ts` |
| Luzes e materiais | `src/scene/shaders.ts` |
| Ângulos de câmera | `src/scene/shots.ts` |

Direção de arte em `DESIGN.md`. Fontes Roboto e DM Sans sob licença OFL (em `public/fonts`).
