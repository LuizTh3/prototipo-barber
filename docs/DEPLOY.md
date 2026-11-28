# Publicação em produção

Arquitetura em produção, toda no plano gratuito e liberada para uso comercial:

```
Navegador ──► Cloudflare Pages (site: Vite/React)   https://SEU-PROJETO.pages.dev
    │
    ├──► Firebase Auth + Firestore (Spark)          login e dados
    └──► Cloudflare Worker (API)                    https://barber-api-production.SUA-CONTA.workers.dev
              └──► Firestore (com service account)
```

Site e API ficam na **mesma conta Cloudflare**.

Siga as partes **na ordem**. Onde aparecer `SEU_ID`, use o **ID do projeto Firebase**: aparece em *Configurações do projeto → Geral → ID do projeto* e é diferente do nome de exibição.

---

## Parte 1: Firebase (console.firebase.google.com)

### 1.1 Criar o banco Firestore
1. Menu **Firestore Database → Criar banco de dados**.
2. ID do banco: deixe **`(default)`**.
3. Local: **`southamerica-east1` (São Paulo)**. ⚠️ Não dá para mudar depois.
4. Modo: **produção**. As regras do projeto serão publicadas no passo 1.5.

### 1.2 Ativar o login
1. **Authentication → Começar → Método de login**.
2. Ative **E-mail/senha**.
3. Ative **Google** e escolha o e-mail de suporte.

### 1.3 Registrar o app Web
1. **Configurações do projeto (engrenagem) → Geral → Seus apps → `</>` (Web)**.
2. Nome: `barber-web`. **Não** marque Firebase Hosting.
3. Copie os 4 valores do `firebaseConfig`. Eles vão para o Cloudflare Pages na Parte 3:

| Campo do `firebaseConfig` | Variável no Pages |
|---|---|
| `apiKey` | `VITE_FIREBASE_API_KEY` |
| `authDomain` | `VITE_FIREBASE_AUTH_DOMAIN` |
| `projectId` | `VITE_FIREBASE_PROJECT_ID` |
| `appId` | `VITE_FIREBASE_APP_ID` |

Esses valores são públicos por natureza (vão para o navegador). A proteção vem das regras do Firestore e do Worker.

### 1.4 Baixar a chave da service account (secreta!)
1. **Configurações do projeto → Contas de serviço → Gerar nova chave privada**.
2. Salve o arquivo **fora do projeto**, por exemplo `C:\chaves\barber-service-account.json`.

> 🔒 Essa chave dá **acesso total** ao banco. Nunca faça commit dela nem a mande por chat ou e-mail. Se vazar, apague-a nessa mesma tela e gere outra.

### 1.5 Publicar as regras de segurança e os índices
O projeto padrão do Firebase CLI fica no arquivo `.firebaserc` (hoje: `barbearia-5b71f`). No terminal, na pasta do projeto:

```powershell
firebase login
```

```powershell
npm run deploy:rules
```

Deve terminar com `Deploy complete!`.

---

## Parte 2: API no Cloudflare Workers

### 2.1 Conta
1. Crie uma conta grátis em **dash.cloudflare.com**.
2. Em **Workers & Pages**, escolha seu subdomínio `*.workers.dev`. Ele aparece no endereço final da API.

### 2.2 Login do terminal

```powershell
cd worker; npx wrangler login; cd ..
```

O navegador abre para autorizar.

### 2.3 Configurar o arquivo `worker/wrangler.jsonc`
No bloco `"env" → "production" → "vars"`, troque os dois campos `TROCAR`:

```jsonc
"FIREBASE_PROJECT_ID": "SEU_ID",
"ALLOWED_ORIGINS": "https://SEU-PROJETO.pages.dev",
```

`SEU-PROJETO` é o nome que você vai dar ao projeto no Pages (passo 3.2). Use letras minúsculas e hífens, por exemplo `barber-app`. Se o nome estiver ocupado, o Pages acrescenta um sufixo; nesse caso, corrija no passo 3.5.

### 2.4 Publicar a API

```powershell
npm run deploy:worker
```

Anote o endereço mostrado no final, no formato `https://barber-api-production.SUA-CONTA.workers.dev`.

### 2.5 Guardar a chave da service account como secret

```powershell
npm run secret:sa -- C:\chaves\barber-service-account.json
```

O comando valida o arquivo antes de enviar. O secret vale na hora, sem novo deploy.

> Não use `Get-Content ... | npx wrangler secret put` no PowerShell: o conteúdo pode chegar **vazio** e a API responde 500 em tudo, com `"serviceAccount": "ausente ou vazio"` no `/health`.

### 2.6 Conferir
Abra `https://barber-api-production.SUA-CONTA.workers.dev/health` no navegador. O esperado:

```json
{ "ok": true, "project": "SEU_ID", "emulators": false, "serviceAccount": "ok", "allowedOrigins": ["https://SEU-PROJETO.pages.dev"], "cloudinary": "ok" }
```

- `serviceAccount` diferente de `"ok"` significa que o passo 2.5 falhou (o texto diz o motivo: vazio, JSON inválido ou de outro projeto).
- `emulators: true` significa que o deploy saiu sem `--env production`.

### 2.7 Fotos (Cloudinary)
As fotos (logo da loja, barbeiros e serviços) vão direto do navegador para o Cloudinary. O Worker só **assina** o envio e decide a pasta, então ninguém consegue gravar fora da pasta da própria loja.

Organização no Cloudinary (Media Library → Folders):

```
nareguanorte/
  <id-da-loja>/
    logo/logo
    barbeiros/<id-do-barbeiro>
    servicos/<id-do-servico>
nareguanorte-dev/        ← testes locais (npm run dev:worker)
```

Trocar a foto substitui o arquivo (mesmo nome), sem acumular cópias.

1. No **console.cloudinary.com**, abra **Settings (engrenagem) → API Keys**. Anote:
   - o **Cloud name**, que aparece no topo da página;
   - a **API Key**;
   - o **API Secret** (clique no olho para ver). 🔒 É segredo: não vai em arquivo do repositório.
2. Em `worker/wrangler.jsonc`, bloco `env → production → vars`, preencha:
   ```jsonc
   "CLOUDINARY_CLOUD_NAME": "seu-cloud-name",
   "CLOUDINARY_API_KEY": "123456789012345",
   ```
   Esses dois não são segredos e podem ir para o Git.
3. Guarde o secret e publique a API:
   ```powershell
   cd worker; npx wrangler secret put CLOUDINARY_API_SECRET --env production; cd ..
   ```
   ```powershell
   npm run deploy:worker
   ```
   O `wrangler` pede o valor: **cole e tecle Enter** (não use `|` no PowerShell).
4. Confira em `/health`: deve aparecer `"cloudinary": "ok"`. Se não, o texto diz o que falta.
5. Publique também as regras: `npm run deploy:rules`. Elas só aceitam links de foto do `res.cloudinary.com`.

**Para testar localmente:** preencha os mesmos dois campos no bloco `vars` de cima e coloque `CLOUDINARY_API_SECRET=...` em `worker/.dev.vars`. Reinicie o `npm run dev:worker`.

> **Segurança (opcional, recomendado):** em **Settings → Upload → Upload presets**, confira se não há preset **Unsigned**. O sistema usa só envio assinado; um preset unsigned deixaria qualquer pessoa enviar arquivos para a sua conta.

---

## Parte 3: Site no Cloudflare Pages

### 3.1 Conectar o GitHub
**dash.cloudflare.com → Workers & Pages → Create → aba Pages → Connect to Git**. Autorize o GitHub e escolha o repositório.

### 3.2 Configuração do build

| Campo | Valor |
|---|---|
| Project name | `SEU-PROJETO`, o mesmo do `ALLOWED_ORIGINS` (vira `SEU-PROJETO.pages.dev`) |
| Production branch | `main` (ou a sua branch principal) |
| Framework preset | **None** |
| Build command | `npm run build -w @barber/web` |
| Build output directory | `apps/web/dist` |
| Root directory (advanced) | **deixe vazio** (raiz do repositório, por causa do monorepo) |

### 3.3 Variáveis de ambiente
Na mesma tela, em **Environment variables (advanced)**, cadastre:

| Nome | Valor |
|---|---|
| `NODE_VERSION` | `22` |
| `VITE_USE_EMULATORS` | `false` |
| `VITE_API_URL` | `https://barber-api-production.SUA-CONTA.workers.dev` (sem barra no final) |
| `VITE_FIREBASE_API_KEY` | do passo 1.3 |
| `VITE_FIREBASE_AUTH_DOMAIN` | do passo 1.3 (`SEU_ID.firebaseapp.com`) |
| `VITE_FIREBASE_PROJECT_ID` | `SEU_ID` |
| `VITE_FIREBASE_APP_ID` | do passo 1.3 |

> Variáveis `VITE_*` entram no site **no momento do build**. Se mudar alguma depois (Settings → Variables and Secrets), faça um novo deploy: **Deployments → ⋯ → Retry deployment**, ou um `git push`.

### 3.4 Deploy
Clique em **Save and Deploy**. O primeiro build leva alguns minutos. No fim, o site fica em `https://SEU-PROJETO.pages.dev`.

Se a tela ficar branca, abra o console do navegador (F12). Uma mensagem "Configuração ausente (variáveis VITE_*)" indica variável faltando no 3.3.

### 3.5 Se o endereço do Pages for diferente do que você pôs no 2.3
Corrija `ALLOWED_ORIGINS` em `worker/wrangler.jsonc` e publique a API de novo:

```powershell
npm run deploy:worker
```

Sinal de que falta este passo: erro de **CORS** no console ao entrar no painel ou ao agendar.

### 3.6 Liberar o domínio no login do Firebase
No Firebase: **Authentication → Configurações → Domínios autorizados → Adicionar domínio** → `SEU-PROJETO.pages.dev`. Sem isso, o login com Google falha.

---

## Parte 4: Primeiro acesso

1. Abra o site, clique em **Criar conta** e cadastre **o seu** e-mail.
2. Transforme a sua conta em super admin:
   ```powershell
   npm run make-admin -- seu@email.com --prod C:\chaves\barber-service-account.json
   ```
3. No site, **Sair** e **Entrar** de novo. Depois abra **/plataforma**.
4. Peça ao dono da barbearia para criar a conta dele no site. Depois crie a barbearia em **/plataforma** informando o e-mail dele.
5. O dono entra, cadastra serviços, barbeiros e horários. A página pública fica em `https://SEU-PROJETO.pages.dev/b/SLUG`.

---

## Parte 4.1: Barbearia de demonstração ("Barbearia Allah")

Uma loja fictícia completa para mostrar o sistema a clientes:
- tema, endereço e regras do agendamento;
- modelo de mensagem personalizado;
- 9 serviços e 3 barbeiros com horários e comissões;
- feriados e férias;
- cerca de 90 clientes com observações;
- cerca de 90 dias de movimento (concluídos, faltas, cancelamentos, estornos, bloqueios e encaixes);
- 14 dias de agenda com confirmações enviadas e confirmadas.

1. No site, crie uma conta **só para a demo** (ex.: `demo@seudominio.com.br`). Ela vira a dona da Barbearia Allah e será usada nas apresentações.
2. Rode:
   ```powershell
   npm run demo -- --owner demo@seudominio.com.br --prod C:\chaves\barber-service-account.json
   ```
3. Saia e entre de novo com essa conta. A página pública fica em `https://SEU-PROJETO.pages.dev/b/barbearia-allah`.

Para remover tudo (loja, dados e vínculo da conta):

```powershell
npm run demo -- --clear --prod C:\chaves\barber-service-account.json
```

> **Cota:** a demo grava cerca de 2.800 documentos de uma vez. A cota diária gratuita do Firestore é de 20 mil gravações, então rode uma vez e reaproveite. Recriar a demo várias vezes no mesmo dia consome a cota das barbearias reais.
>
> **Datas:** os dados são gerados em volta do dia em que o comando roda. Com o tempo, a agenda futura vira passado. Para "rejuvenescer" a demo antes de uma apresentação importante, rode `--clear` e crie de novo.

---

## Parte 5: Atualizações do dia a dia

| O que mudou | Como publicar |
|---|---|
| Site (`apps/web`, `packages/shared`) | `git push` na branch principal: o Pages publica sozinho |
| API (`worker`, `packages/shared`) | `npm run deploy:worker` |
| Regras/índices (`firebase/`) | `npm run deploy:rules` |

> Mudanças em `packages/shared` afetam **site e API**: publique os dois.

### Fuso horário das lojas
Toda loja nova nasce no fuso do **Acre (UTC−5)**. Para mudar o fuso de uma loja que já existe, mantendo os horários marcados (um corte às 09:00 continua às 09:00):

```powershell
npm run set-timezone -- --all --prod C:\chaves\barber-service-account.json
```

Use um slug no lugar de `--all` para uma loja só, e `--tz America/Sao_Paulo` para outro fuso. Os fusos aceitos ficam em `packages/shared/src/timezones.ts`. Para liberar um novo, acrescente uma linha lá e o mesmo nome em `validTimezone` no `firebase/firestore.rules`.

Cada `git push` em outra branch gera um *preview* (`HASH.SEU-PROJETO.pages.dev`). Esses previews não conseguem falar com a API, porque o CORS só libera o endereço de produção. Isso é esperado.

---

## Parte 6: Quando comprar o domínio `.com.br`

1. Registre o domínio no **registro.br**.
2. Adicione o domínio na **Cloudflare** (**Add a domain**, plano Free). No registro.br, troque os **servidores DNS** pelos dois que a Cloudflare indicar.
3. **Pages → seu projeto → Custom domains → Set up a custom domain** → `seudominio.com.br` (e `www`, se quiser).
4. **API no seu domínio (recomendado):** na Cloudflare, **Workers & Pages → barber-api-production → Settings → Domains & Routes → Add → Custom domain** → `api.seudominio.com.br`. Isso ativa o cache da página pública, que no `workers.dev` não funciona, e economiza a cota do Firestore (PENDENCIAS P10). Depois, troque `VITE_API_URL` no Pages e faça novo deploy.
5. **`ALLOWED_ORIGINS`:** adicione `https://seudominio.com.br`, separado por vírgula, e rode `npm run deploy:worker`.
6. **Firebase → Domínios autorizados:** adicione `seudominio.com.br`.

---

## Checklist rápido

- [ ] Firestore criado em São Paulo
- [ ] Login por e-mail/senha e Google ativados
- [ ] App Web registrado (4 valores copiados)
- [ ] Chave da service account salva fora do projeto
- [ ] `npm run deploy:rules`
- [ ] `wrangler.jsonc` (production) com `FIREBASE_PROJECT_ID` e `ALLOWED_ORIGINS`
- [ ] `npm run deploy:worker` e secret `FIREBASE_SERVICE_ACCOUNT`; `/health` ok
- [ ] Cloudinary: cloud name e API key no `wrangler.jsonc`, secret `CLOUDINARY_API_SECRET`; `/health` com `"cloudinary": "ok"`
- [ ] Pages: build `npm run build -w @barber/web`, saída `apps/web/dist`, 7 variáveis
- [ ] Domínio `pages.dev` autorizado no Firebase Auth
- [ ] Conta criada e `npm run make-admin -- ... --prod ...`
