# Barber SaaS

Agendamento online e gestão para barbearias. Arquitetura custo zero: **Firebase Spark + Cloudflare Workers + Cloudinary**.
Leia antes: [docs/ARQUITETURA.md](docs/ARQUITETURA.md) e [docs/PLANO-B-SPARK-WORKERS.md](docs/PLANO-B-SPARK-WORKERS.md).

## Estrutura

| Pasta | O que é |
|---|---|
| `apps/web` | Front-end: Vite + React + TypeScript + Tailwind |
| `worker` | API no Cloudflare Worker: criar lojas, papéis, upload assinado, página pública com cache |
| `packages/shared` | Tipos, validações (zod) e cálculo de horários, usados pelo front e pelo worker |
| `firebase` | Security Rules do Firestore e testes delas |

## Rodando localmente (sem conta nenhuma)

Pré-requisitos: Node 20+, Java 21+ e Firebase CLI (`npm i -g firebase-tools`).

```powershell
npm install
copy apps\web\.env.example apps\web\.env.local
copy worker\.dev.vars.example worker\.dev.vars
```

Em três terminais:

```powershell
npm run emulators
```

```powershell
npm run dev:worker
```

```powershell
npm run dev:web
```

- App: http://localhost:5173 · UI dos emuladores: http://localhost:4000

### Primeiro acesso

1. No app, **crie uma conta** (você = super admin) e outra para o dono da barbearia de teste.
2. Promova sua conta a super admin uma única vez, usando o `BOOTSTRAP_SECRET` do `worker/.dev.vars` e o ID token da sua sessão. O jeito mais simples é rodar no console do navegador (F12), logado:
   ```js
   const t = await (await import('/src/lib/firebase.ts')).auth.currentUser.getIdToken();
   await fetch('http://localhost:8787/bootstrap/super-admin', { method: 'POST',
     headers: { Authorization: `Bearer ${t}`, 'X-Bootstrap-Secret': 'SEU_SECRET' } });
   ```
3. Saia e entre de novo. Em **/plataforma**, crie a barbearia informando o e-mail do dono.
4. Entre como dono: o painel fica em **/admin** e a página pública em **/b/{slug}**.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run typecheck` | Checagem de tipos de todos os pacotes |
| `npm test` | Testes unitários (shared + worker) |
| `npm run test:rules` | Testes das Security Rules no emulador |
| `npm run build` | Build do front-end |
| `npm run deploy:rules` | Publica regras e índices no Firebase |

## Produção (quando for publicar)

1. **Firebase (Spark, grátis):** crie o projeto, ative Authentication (e-mail/senha e Google) e Firestore. Gere a chave em *Configurações > Contas de serviço*.
2. **Worker:** em `worker/wrangler.jsonc`, troque `FIREBASE_PROJECT_ID`, `USE_EMULATORS: "false"` e `ALLOWED_ORIGINS`. Depois:
   ```powershell
   cd worker; npx wrangler secret put FIREBASE_SERVICE_ACCOUNT; npx wrangler secret put CLOUDINARY_API_SECRET; npx wrangler deploy
   ```
   O cache da página pública só funciona em **domínio próprio** na Cloudflare. No `*.workers.dev`, o Cache API não tem efeito.
3. **Front:** conecte o repositório ao Cloudflare Pages (build `npm run build`, saída `apps/web/dist`) com as variáveis `VITE_*`.
4. Remova o `BOOTSTRAP_SECRET` depois de criar seu super admin.

## Observação para Windows

O emulador do Firestore (Java) falha quando o caminho da pasta do usuário tem espaço. Os scripts `npm run emulators` e `test:rules` já contornam isso (`scripts/firebase.mjs`). Se um emulador continuar rodando depois de encerrar, finalize o processo `java.exe` que estiver na porta 8080.
