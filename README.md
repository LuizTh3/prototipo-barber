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

1. Em http://localhost:5173/login, clique em **Criar conta** e crie a sua conta (que vai ser a de super admin). Crie também uma segunda conta para o dono da barbearia de teste.
2. Com os emuladores rodando, transforme a sua conta em super admin:
   ```powershell
   npm run make-admin -- seu@email.com
   ```
3. No app, clique em **Sair** e entre de novo. Isso é obrigatório, porque o acesso novo só vale a partir de um novo login. Depois abra http://localhost:5173/plataforma.
4. Em **/plataforma**, crie a barbearia informando o e-mail da conta do dono.
5. Saia e entre com a conta do dono: o painel fica em **/admin** e a página pública em **/b/{slug}**.

Os emuladores guardam tudo só na memória. Ao encerrá-los, as contas somem e esses passos precisam ser repetidos.

## Telas

| Endereço | Quem usa | O que faz |
|---|---|---|
| `/b/{slug}` | Cliente | Agendamento: serviço(s) → dia e horário → barbeiro → nome e telefone |
| `/b/{slug}/agendamento/{id}?token=...` | Cliente | Ver, cancelar ou remarcar (link entregue na confirmação) |
| `/admin` | Dono e barbeiro | Início: agenda de hoje, aviso de pendentes e, para o dono, indicadores por período (faturamento, ticket, faltas, por barbeiro, serviço, pagamento e dia da semana) |
| `/admin/relatorios` | Dono | Relatórios por período com filtros (barbeiro, serviço, pagamento, situação), comissões e exportação em Excel, PDF e CSV |
| `/admin/clientes` | Dono e barbeiro | Clientes: busca, ficha com histórico, gasto total, observações e exclusão de dados (LGPD, só o dono) |
| `/admin/agenda` | Dono e barbeiro | Agenda dia/semana em tempo real: encaixe, bloqueio, confirmar, concluir (pagamento), faltou, cancelar e **enviar confirmação pelo WhatsApp** (um a um ou pelo painel "Confirmações" do dia). O modelo da mensagem fica em Configurações |
| `/admin/servicos`, `/barbeiros`, `/folgas`, `/configuracoes`, `/acessos` | Dono | Cadastros, horários, folgas, tema e regras do agendamento |
| `/plataforma` | Super admin | Criar barbearias |

## Interface

- Componentes **shadcn/ui** (`apps/web/src/components/ui`), animados pelo **Animate UI** (`npx @animate-ui/cli animate <componente>`) e pelo `motion`.
- Para adicionar um componente: `cd apps/web; npx shadcn@latest add <nome>; npx @animate-ui/cli@latest animate <nome>`.
- Temas em [apps/web/src/temas.css](apps/web/src/temas.css) (cobre e verde-garrafa, claro e escuro). O `index.css` só liga esses tokens às variáveis do shadcn.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run typecheck` | Checagem de tipos de todos os pacotes |
| `npm test` | Testes unitários (shared + worker) |
| `npm run test:rules` | Testes das Security Rules no emulador |
| `npm run build` | Build do front-end |
| `npm run deploy:rules` | Publica regras e índices no Firebase |
| `npm run demo` | Cria a **Barbearia Allah** (loja de demonstração completa) nos emuladores. Em produção: `-- --owner email --prod chave.json`. Remover: `-- --clear` |
| `npm run seed -- {slug}` | Gera 90 dias de atendimentos fictícios (+14 futuros) numa barbearia existente. `--days` e `--future` mudam o período; `--clear` remove o que o seed criou; `--prod chave.json` usa o projeto real |

## Produção

Site no **Cloudflare Pages**, API no **Cloudflare Workers** e dados no **Firebase (Spark)**, tudo no plano gratuito.

Passo a passo completo (Firebase, API, site, primeiro acesso e domínio `.com.br`): **[docs/DEPLOY.md](docs/DEPLOY.md)**.

| Publicar | Comando |
|---|---|
| Site | `git push` (o Pages publica sozinho) |
| API | `npm run deploy:worker` |
| Regras e índices | `npm run deploy:rules` |
| Super admin em produção | `npm run make-admin -- seu@email.com --prod caminho/service-account.json` |

## Observação para Windows

O emulador do Firestore (Java) falha quando o caminho da pasta do usuário tem espaço. Os scripts `npm run emulators` e `test:rules` já contornam isso (`scripts/firebase.mjs`). Se um emulador continuar rodando depois de encerrar, finalize o processo `java.exe` que estiver na porta 8080.
