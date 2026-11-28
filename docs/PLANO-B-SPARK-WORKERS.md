# Plano B: arquitetura custo zero (Firebase Spark + Cloudflare Workers)

> Complementa o [ARQUITETURA.md](ARQUITETURA.md). Substitui as Cloud Functions (que exigem o plano Blaze) por **Cloudflare Workers no plano gratuito**, sem cartão de crédito.
> Data: 27/11/2026

---

## 1. Ideia central

O Firebase continua sendo usado no **plano gratuito (Spark)** para o que ele faz bem e de graça: **login, banco de dados e hospedagem**. As poucas operações que precisam de um servidor confiável saem do Firebase e vão para um **Worker da Cloudflare**, uma função serverless gratuita que roda na borda.

O modelo continua sendo **um único projeto Firebase multi-tenant**. O plano gratuito não muda essa recomendação: os motivos de §2.1 do documento principal (deploy repetido, limite de projetos, onboarding manual) valem de qualquer jeito.

```
              ┌───────────────── Front (Vite + React + Tailwind) ─────────────────┐
              │   Cloudflare Pages (grátis)  ·  /b/{slug}  ·  /admin              │
              └───┬──────────────────────┬────────────────────────┬────────────────┘
                  │ login                │ leituras e escritas    │ ações sensíveis
                  │                      │ simples (com regras)   │ (com ID token)
          ┌───────▼───────┐      ┌───────▼───────┐       ┌────────▼─────────────────┐
          │ Firebase Auth │      │   Firestore   │◄──────┤ Cloudflare Worker (API)  │
          │   (Spark)     │      │   (Spark)     │ REST  │ • POST /bookings         │
          └───────────────┘      └───────────────┘       │ • POST /bookings/cancel  │
                                                          │ • POST /uploads/sign ────┼──► Cloudinary
                                                          │ • GET  /public/{slug}    │    (assinatura)
                                                          │   (cache na borda)       │
                                                          │ • POST /admin/tenants    │
                                                          └──────────────────────────┘
```

---

## 2. Quem faz o quê

| Operação | Onde roda | Por quê |
|---|---|---|
| Login (e-mail/senha, Google) | Firebase Auth, direto do front | Gratuito e ilimitado nesses métodos |
| CRUD de serviços, equipe, horários, clientes | Firestore, direto do front | As Security Rules garantem que só membros da loja escrevem |
| Ver agenda e dashboards no painel | Firestore, direto do front | Leitura protegida por regra |
| **Criar agendamento (cliente público)** | **Worker** | O cliente não tem login. O servidor valida o horário e impede conflito |
| **Cancelar ou remarcar pelo link** | **Worker** | Valida o token de cancelamento |
| **Assinar upload do Cloudinary** | **Worker** | O `API_SECRET` não pode ficar no navegador |
| **Página pública (perfil, serviços, equipe)** | **Worker com cache** | Corta a maior fonte de leituras do Firestore (ver §5) |
| **Criar loja e definir papéis (custom claims)** | **Worker** | Só um servidor com credencial de admin define claims |
| Concluir atendimento e somar no faturamento | Front, em lote atômico validado por regra | Evita depender do Worker no dia a dia do barbeiro |

---

## 3. Como o Worker fala com o Firebase sem o Admin SDK

O `firebase-admin` depende de APIs do Node.js e **não roda no Worker**. A saída é usar as **APIs REST do Google**, que fazem o mesmo trabalho:

1. **Credencial:** uma *service account* do projeto Firebase. O JSON da chave vira um secret no Worker (`wrangler secret put`).
2. **Token de acesso:** o Worker assina um JWT com a chave privada (WebCrypto, nativo do Worker) e troca esse JWT por um *access token* do Google, válido por 1 hora e reaproveitado em cache.
3. **Firestore:** chamadas para `https://firestore.googleapis.com/v1/projects/{id}/databases/(default)/documents:commit`.
4. **Verificar quem chamou:** o front envia o **ID token** do Firebase Auth no header. O Worker o valida com a biblioteca `jose`, usando as chaves públicas do Google.
5. **Custom claims (tenantId, role):** a Identity Toolkit API (`accounts:update` com `customAttributes`).

Esse "cliente Firebase" do Worker cabe em um módulo de ~150 linhas (`worker/src/firebase.ts`), escrito uma vez só.

---

## 4. Agendamento sem conflito: travas por horário

Sem as transações do Admin SDK, a garantia de "dois clientes não pegam o mesmo horário" vem de **documentos-trava** gravados em um único `commit` atômico, com a precondição *"este documento ainda não existe"*.

**Regra:** a agenda é dividida em blocos de `slotStepMin` (ex.: 15 min). Um corte de 30 min às 14:00 ocupa os blocos `1400` e `1415`.

```
tenants/{t}/locks/{professionalId}_{2026-11-28}_{1400}   → { appointmentId }
tenants/{t}/locks/{professionalId}_{2026-11-28}_{1415}   → { appointmentId }
```

O Worker envia **um único commit** com:

```jsonc
{
  "writes": [
    { "update": { "name": ".../appointments/{novoId}", "fields": { ... } },
      "currentDocument": { "exists": false } },
    { "update": { "name": ".../locks/prof1_2026-11-28_1400", "fields": { ... } },
      "currentDocument": { "exists": false } },      // ← se já existir, TUDO falha
    { "update": { "name": ".../locks/prof1_2026-11-28_1415", "fields": { ... } },
      "currentDocument": { "exists": false } },
    { "transform": { "document": ".../busy/prof1_2026-11-28",
        "fieldTransforms": [{ "fieldPath": "slots",
                              "appendMissingElements": { "values": ["1400","1415"] } }] } }
  ]
}
```

- Se outro cliente já pegou qualquer bloco, o Firestore rejeita o commit inteiro (`FAILED_PRECONDITION`). O Worker devolve **409: horário acabou de ser ocupado** e o front recarrega os horários.
- **Cancelar** = um commit que muda o status, apaga as travas e remove os blocos do `busy` (`removeAllFromArray`).
- **Encaixe pelo painel** (barbeiro logado) segue a mesma lógica em um *batch* do próprio front. As Security Rules só permitem **criar** trava, nunca sobrescrever, então o conflito também é barrado ali.

Isso é **mais simples e mais barato** que uma transação: não há leitura prévia, e o banco garante a atomicidade.

---

## 5. Economizando a cota gratuita

No Spark, **estourar a cota não gera cobrança**: as operações passam a falhar até a virada do dia (meia-noite no horário do Pacífico, ~5h em Brasília). O risco deixa de ser financeiro e vira **indisponibilidade**. Por isso a economia de leituras é parte da arquitetura, não um ajuste fino.

### 5.1 Página pública servida pelo Worker com cache

`GET /public/{slug}` devolve **um JSON único** com perfil, serviços, equipe e expediente:

- Na primeira chamada, o Worker lê o Firestore (~10–20 leituras) e guarda a resposta no **Cache API da Cloudflare** por 5–10 minutos.
- As próximas centenas de visitas no mesmo período custam **0 leituras** no Firestore.
- Quando o dono edita um serviço, o painel chama `POST /public/{slug}/purge` para limpar o cache.

Os horários ocupados (`busy/*`) continuam sendo lidos direto do Firestore: 1 leitura por profissional por dia consultado, e precisam estar sempre atualizados.

### 5.2 Estimativa revisada (loja com 3 barbeiros e 40 atendimentos/dia)

| Operação | Leituras/dia (Plano A) | Leituras/dia (Plano B com cache) |
|---|---|---|
| Página pública | ~4.500 | ~1.200 (só `busy`) + ~200 (cache) |
| Agendamentos | ~200 | ~50 (travas não leem nada) |
| Painel admin | ~2.000 | ~2.000 |
| **Total** | **~7.000** | **~3.500** |

Com isso, **a cota gratuita (50 mil leituras/dia) comporta ~12–14 lojas** desse porte. O painel admin vira o maior consumidor, e se resolve com listeners restritos ao dia visível e TanStack Query com `staleTime`.

### 5.3 Limites do plano gratuito

| Serviço | Limite gratuito | Folga para o MVP |
|---|---|---|
| Firestore | 50 mil leituras, 20 mil escritas e 20 mil exclusões por dia; 1 GiB armazenado | Ok para ~12 lojas |
| Firebase Auth | E-mail/senha e Google sem custo prático no MVP | Ok (**SMS é pago**: evitar) |
| Cloudflare Workers | 100 mil requisições/dia; 10 ms de CPU por requisição | Muito acima (I/O de rede não conta como CPU) |
| Cloudflare Pages | Sites estáticos com banda generosa | Ok |
| Cloudflare Cron Triggers | Incluso no Workers gratuito | Para limpezas e, no futuro, lembretes |
| Cloudinary | 25 créditos/mês (1 crédito ≈ 1 GB de armazenamento ou banda, ou 1.000 transformações) | Ok com `f_auto,q_auto` e fotos redimensionadas no upload |

> Os limites mudam com o tempo. Confira as páginas de preço de cada serviço antes de lançar.

---

## 6. Faturamento e relatórios sem servidor

O dashboard depende do `stats/daily_{data}`. Sem Function de gatilho, a atualização acontece **no mesmo lote** em que o barbeiro conclui o atendimento:

```
batch:
  update appointments/{id}  → status: completed, paidCents, paymentMethod
  update stats/daily_2026-11-28 → revenueCents: increment(paidCents),
                                  count: increment(1),
                                  byService.{sid}.count: increment(1), ...
```

As Security Rules usam `getAfter()` para conferir que o valor somado no `stats` **é igual** ao `paidCents` gravado no agendamento e que o status **mudou de fato** para `completed`. Isso impede somar duas vezes ou inflar números.

Para auditoria, existe um botão "Recalcular período" que relê os agendamentos e reconstrói os `stats`. O custo é baixo porque é raro.

---

## 7. Estrutura do repositório

```
prototipo-barber/
├─ apps/web/            → Vite + React + TS + Tailwind (deploy: Cloudflare Pages)
├─ worker/              → Cloudflare Worker (Hono + jose + zod) (deploy: wrangler)
├─ packages/shared/     → tipos, schemas zod, cálculo de slots (usados pelo front e pelo worker)
├─ firebase/            → firestore.rules, firestore.indexes.json, testes de regras (emulador)
└─ docs/
```

Ferramentas, todas gratuitas: **pnpm**, **Firebase CLI** (regras e índices funcionam no Spark), **Firebase Emulator** (testes locais sem gastar cota), **wrangler** (CLI da Cloudflare) e **GitHub Actions** para CI e deploy.

---

## 8. Prós e contras

**Prós**
- Custo **R$ 0** e **nenhum cartão** necessário para começar.
- O cache na borda da Cloudflare deixa a página pública **mais rápida** do que no Plano A.
- Migração simples para o Plano A no futuro: o código do Worker vira Cloud Functions quase sem mudança de lógica (só troca a camada REST pelo Admin SDK).

**Contras**
- Mais uma plataforma para configurar (Cloudflare).
- Precisa escrever o pequeno cliente REST do Firebase (§3).
- Ao estourar a cota, o sistema para até a virada do dia em vez de cobrar. Isso exige um **monitor de uso** (painel do Firebase e alerta manual) e um limite de lojas por projeto enquanto o plano for gratuito.

---

## 9. Quando evoluir

| Sinal | Ação |
|---|---|
| Uso diário passa de ~70% da cota de leituras | Hora de ativar o Blaze, já pago pelas mensalidades das lojas |
| Mais de ~10–12 lojas ativas | Idem |
| Precisa de lembretes por WhatsApp | Cron Trigger do Worker + API do WhatsApp (custo por mensagem, repassado no plano) |

A regra prática: **o Blaze só entra quando as próprias barbearias já estiverem pagando por ele.**
