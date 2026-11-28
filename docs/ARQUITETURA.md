# Barber SaaS: Documento de Arquitetura e Produto (v0.1)

> Status: rascunho para validação · Data: 27/11/2026
> Objetivo: definir a base técnica e o escopo do MVP de um SaaS de gestão para barbearias com custo inicial próximo de zero e caminho claro para escalar.

---

## 1. Visão do produto

Uma plataforma web onde cada barbearia (o **tenant**) tem:

- **Página pública de agendamento** (`app.com/b/{slug}`): o cliente vê serviços, profissionais, horários livres e agenda sozinho.
- **Painel administrativo** para dono e barbeiros: agenda, serviços, horários de atendimento, clientes, caixa, dashboards e relatórios.

### Perfis de usuário

| Perfil | O que faz |
|---|---|
| **Cliente final** | Agenda, remarca e cancela. Não precisa de senha (identificação por nome e telefone). |
| **Barbeiro** | Vê a própria agenda, marca atendimento como concluído ou falta, registra o pagamento. |
| **Dono / Gerente** | Tudo do barbeiro, mais serviços, equipe, horários, relatórios e configurações da loja. |
| **Super admin (você)** | Cria e suspende lojas, define planos e vê métricas globais da plataforma. |

---

## 2. Análise da arquitetura proposta

| Decisão proposta | Avaliação | Recomendação |
|---|---|---|
| Vite + Tailwind | ✅ Ótima escolha: barata, rápida, hospedagem estática gratuita | Manter. Somar **React + TypeScript**. |
| Cloudinary único, com uma pasta por loja | ✅ Adequado | Manter, com **upload assinado** (ver §5.4). |
| **Um projeto Firebase gratuito por loja** | ⚠️ **Não recomendado** | **Um projeto Firebase multi-tenant** (ver §2.1). |

### 2.1 Por que não "um Firebase por loja"

1. **O custo operacional cresce linearmente.** Cada deploy de regras, índices e funções precisa ser repetido em N projetos. Com 50 lojas, uma correção de segurança vira 50 deploys, e as versões tendem a divergir.
2. **Onboarding manual.** Uma loja nova exige criar projeto, ativar serviços, configurar chaves e colocá-las no front-end. Assim não existe self-service ("crie sua barbearia em 2 minutos").
3. **Cota de projetos.** As contas Google têm limite de projetos, e aumentá-lo depende de pedido ao Google. Isso não escala para centenas de lojas.
4. **Sem visão consolidada.** Métricas da plataforma (MRR, lojas ativas, uso) e o painel de super admin passam a exigir que você consulte N bancos.
5. **O plano Spark (gratuito) não tem Cloud Functions.** Sem backend confiável, regras de negócio críticas (evitar agendamento duplo, assinar upload, agregar faturamento) ficam no navegador, onde podem ser burladas.
6. **Termos de uso.** Multiplicar projetos gratuitos para driblar cotas é uma zona cinzenta, e não convém apoiar o negócio nisso.

**Alternativa recomendada:** um único projeto Firebase no **plano Blaze (pay-as-you-go) com alerta de orçamento**. O Blaze **mantém a mesma cota gratuita do Spark** e libera Cloud Functions. Para dezenas de barbearias pequenas, a conta tende a ficar em R$ 0 a poucos reais por mês. O isolamento entre lojas fica a cargo do **modelo de dados (`tenants/{tenantId}/...`) + Security Rules + custom claims**.

> Caminho futuro: se um cliente grande exigir isolamento físico, o front pode ler a configuração do Firebase por tenant (modelo híbrido). Isso vira exceção, não padrão.

**Plano B (sem cartão de crédito agora):** ficar no Spark e mover as poucas operações sensíveis (criar agendamento, assinar upload do Cloudinary) para **Cloudflare Workers** (plano gratuito), usando o Firebase Admin via REST. Funciona, mas complica a stack. Só vale se o cartão for um bloqueio real.
>
> ✅ **Decisão (27/11/2026): adotado o Plano B**, porque ativar o Blaze exige um valor inicial alto demais neste momento. Detalhes em [PLANO-B-SPARK-WORKERS.md](PLANO-B-SPARK-WORKERS.md). Onde este documento citar Cloud Functions, leia Cloudflare Worker.

---

## 3. Arquitetura alvo

```
┌──────────────────────────── Front-end (Vite + React + TS + Tailwind) ───────────────────────────┐
│   /b/{slug}  → Página pública de agendamento        /admin → Painel (dono/barbeiro)            │
│   Hospedagem: Firebase Hosting ou Cloudflare Pages (grátis)                                    │
└───────────────┬───────────────────────────────┬───────────────────────────────┬───────────────┘
                │ Auth (e-mail/senha, Google)   │ Firestore SDK (leituras e     │ Upload direto
                │                               │ escritas permitidas por regra)│ (assinado)
        ┌───────▼────────┐             ┌────────▼─────────┐             ┌───────▼────────┐
        │ Firebase Auth  │             │    Firestore     │             │   Cloudinary   │
        │ custom claims: │             │ tenants/{id}/... │             │ /tenants/{id}/ │
        │ tenantId, role │             └────────▲─────────┘             └───────▲────────┘
        └────────────────┘                      │ Admin SDK                     │ assinatura
                                       ┌────────┴───────────────────────────────┴───┐
                                       │ Cloud Functions (2ª geração, Node/TS)      │
                                       │ • createBooking (callable, transação)      │
                                       │ • cancelBooking (token do cliente)         │
                                       │ • onAppointmentWrite → stats + agenda      │
                                       │ • signCloudinaryUpload                     │
                                       │ • createTenant / setUserRole (super admin) │
                                       └────────────────────────────────────────────┘
```

### Stack sugerida

| Camada | Escolha | Motivo |
|---|---|---|
| UI | React 18+ · TypeScript · Tailwind · Vite | Ecossistema grande e tipagem que evita bugs de domínio |
| Roteamento | React Router | Rotas públicas e privadas no mesmo app |
| Dados/cache | TanStack Query | Cache reduz leituras no Firestore, e leitura custa dinheiro |
| Formulários | react-hook-form + zod | Validação idêntica no front e nas Functions (schemas compartilhados) |
| Gráficos | Recharts | Simples e suficiente para dashboards |
| Exportação | CSV nativo + SheetJS (xlsx) + jsPDF | Gerada no navegador, sem custo de servidor |
| Datas | date-fns + date-fns-tz | Fuso horário por loja |
| Backend | Cloud Functions v2 (TypeScript) | Regras críticas executadas fora do cliente |
| Monorepo | pnpm workspaces: `apps/web`, `functions`, `packages/shared` | Tipos e schemas compartilhados |

---

## 4. Modelo de dados (Firestore)

Convenções: **dinheiro sempre em centavos (inteiro)**, **datas em `Timestamp` UTC** + campo `date: "YYYY-MM-DD"` no fuso da loja para filtros rápidos, **snapshots** de nome e preço no agendamento (o histórico não muda quando o preço do serviço muda).

```
platform/config                          → planos, flags globais
slugs/{slug}                             → { tenantId }            (leitura pública)
users/{uid}                              → { tenantId, role, name } (espelho das claims)

tenants/{tenantId}
  ├─ (doc) name, slug, timezone, phone, address, logoUrl, plan, status, bookingRules
  │        bookingRules: { slotStepMin: 15, minAdvanceMin: 60, maxAdvanceDays: 30,
  │                        cancelUntilMin: 120 }
  ├─ public/profile                      → dados exibidos na página pública (leitura pública)
  ├─ professionals/{id}                  → name, photoUrl, active, serviceIds[], commissionPct
  ├─ services/{id}                       → name, description, durationMin, priceCents,
  │                                        category, active, order, imageUrl
  ├─ schedules/{professionalId}          → weekly: { mon: [{start:"09:00", end:"12:00"}, ...] }
  ├─ timeOff/{id}                        → professionalId|null(loja toda), start, end, reason
  ├─ clients/{id}                        → name, phone (E.164), email?, notes, visits, lastVisitAt
  ├─ appointments/{id}
  │     professionalId, clientId, clientSnapshot{name, phone}
  │     services: [{ id, name, priceCents, durationMin }]
  │     start, end (Timestamp), date "2026-11-27"
  │     status: scheduled | confirmed | completed | canceled | no_show
  │     totalCents, discountCents, paidCents, paymentMethod: pix|cash|credit|debit
  │     source: online | walk_in | admin
  │     cancelTokenHash, createdAt, updatedAt
  ├─ busy/{professionalId}_{YYYY-MM-DD}  → { intervals: [[startMin, endMin], ...] }  (leitura pública)
  └─ stats/daily_{YYYY-MM-DD}            → { revenueCents, count, noShows,
                                             byService: {id: {count, revenueCents}},
                                             byProfessional: {id: {count, revenueCents}},
                                             byPayment: {pix: cents, ...} }
```

### Decisões-chave do modelo

- **`busy/*` separado de `appointments`:** a página pública mostra os horários livres lendo **1 documento por profissional por dia**, sem expor nome ou telefone de outros clientes.
- **`stats/daily_*` pré-agregado:** um relatório anual custa no máximo 365 leituras, em vez de milhares de agendamentos. Uma Function atualiza esses documentos sempre que um agendamento muda de status.
- **Comissão do barbeiro** sai de `byProfessional` × `commissionPct`, o que dá um relatório de comissões quase de graça.

---

## 5. Regras de negócio críticas

### 5.1 Agendamento sem conflito (double booking)

O cliente público **não escreve no Firestore**. Ele chama a Function `createBooking`, que:

1. Valida o payload (zod), o tenant ativo e se o profissional faz os serviços escolhidos.
2. Calcula `end = start + soma(durationMin)`.
3. Verifica se o horário está dentro do expediente (`schedules`) e fora de `timeOff`, além de `minAdvanceMin` e `maxAdvanceDays`.
4. Em uma **transação**, lê `busy/{prof}_{date}`, checa sobreposição, grava o `appointment` e atualiza `busy`. Duas pessoas clicando no mesmo horário: só uma vence.
5. Cria ou atualiza o `client` pelo telefone e devolve um **token de cancelamento** (só o hash fica salvo).

### 5.2 Cálculo de horários livres (no front)

`slots = expediente do dia − timeOff − busy.intervals`, discretizado em `slotStepMin` e filtrado pela duração total dos serviços. Fica no front porque é barato, e a Function valida tudo de novo na hora de gravar.

### 5.3 Fluxo de status

```
scheduled ──► confirmed ──► completed (gera receita em stats)
    │             │
    └─────────────┴──► canceled | no_show (contabiliza, sem receita)
```

Receita é reconhecida **só em `completed`**. Essa regra define o que o dashboard mostra como faturamento, então precisa ser validada com você.

### 5.4 Imagens (Cloudinary)

- Pasta: `barber-saas/tenants/{tenantId}/{services|professionals|logo}/`.
- O front pede uma assinatura à Function `signCloudinaryUpload`, que confere o tenant pela claim e **fixa a pasta**. O front envia o arquivo direto ao Cloudinary e grava só a URL no Firestore.
- Upload **sem assinatura** (unsigned preset) é descartado: qualquer pessoa poderia gravar em qualquer pasta.
- Entrega com `f_auto,q_auto,w_…` para economizar banda e créditos do plano gratuito.

### 5.5 Segurança (Security Rules, esboço)

```js
function isMember(t)  { return request.auth.token.tenantId == t; }
function isOwner(t)   { return isMember(t) && request.auth.token.role == 'owner'; }

match /tenants/{t} {
  allow read: if isMember(t);
  allow update: if isOwner(t);
  match /public/{doc}        { allow read: if true; }
  match /busy/{doc}          { allow read: if true; allow write: if false; } // só Functions
  match /services/{id}       { allow read: if true; allow write: if isOwner(t); }
  match /professionals/{id}  { allow read: if true; allow write: if isOwner(t); }
  match /appointments/{id}   { allow read, update: if isMember(t); allow create: if isMember(t); }
  match /stats/{doc}         { allow read: if isOwner(t); allow write: if false; }
  match /clients/{id}        { allow read, write: if isMember(t); }
}
```

O `tenantId` e o `role` vêm de **custom claims** definidas por Function, nunca de algo que o próprio usuário consegue editar.

---

## 6. Requisitos funcionais (MVP)

| # | Módulo | Requisito |
|---|---|---|
| RF01 | Loja | Cadastro da barbearia: nome, slug, endereço, telefone, logo, fuso |
| RF02 | Horários | Expediente semanal por profissional, com intervalos (almoço) |
| RF03 | Horários | Bloqueios e folgas (feriado, férias, loja inteira ou um profissional) |
| RF04 | Serviços | CRUD com nome, duração, preço, categoria, foto, ativo/inativo, ordem |
| RF05 | Equipe | CRUD de profissionais, serviços que executam, comissão e convite por e-mail |
| RF06 | Agenda pública | Cliente escolhe serviço(s), profissional (ou "qualquer um"), dia e horário |
| RF07 | Agenda pública | Confirmação com resumo e link para cancelar ou remarcar |
| RF08 | Agenda interna | Visão dia/semana por profissional, encaixe manual (walk-in) e mudança de status |
| RF09 | Caixa | Registrar pagamento (forma, desconto) ao concluir atendimento |
| RF10 | Clientes | Lista, histórico de visitas e observações |
| RF11 | Dashboard | Faturamento do dia/semana/mês, ticket médio, atendimentos, faltas, top serviços, desempenho por barbeiro |
| RF12 | Relatórios | Financeiro e de serviços por período escolhido, com filtros por profissional e serviço, exportando CSV, XLSX e PDF |
| RF13 | Relatórios | Comissões por profissional no período |
| RF14 | Plataforma | Super admin cria e suspende lojas |

### Requisitos não funcionais

- **Custo:** caber na cota gratuita até cerca de 20–50 lojas pequenas, com alerta de orçamento configurado.
- **Desempenho:** página pública com LCP abaixo de 2,5 s em 4G e bundle público separado do admin (code splitting).
- **Mobile-first:** a maioria dos clientes e barbeiros vai usar pelo celular. Considerar PWA instalável.
- **LGPD:** coleta mínima (nome e telefone), consentimento na página pública, política de privacidade, exclusão de cliente sob pedido.
- **Fuso horário:** toda exibição usa `tenant.timezone` (padrão: Acre, `America/Rio_Branco`). Fusos aceitos em `packages/shared/src/timezones.ts`.
- **Observabilidade:** logs das Functions e Sentry (plano gratuito) no front.

---

## 7. Estimativa de consumo (uma loja típica)

Premissas: 3 barbeiros, 40 atendimentos/dia, 300 visitas/dia na página pública.

| Operação | Leituras/dia | Escritas/dia |
|---|---|---|
| Página pública (perfil, serviços, equipe, `busy` de 3 profs × ~3 dias) | ~300 × 15 ≈ 4.500 | 0 |
| Agendamentos (appointment + busy + client + stats) | ~200 | ~160 |
| Painel admin (agenda com cache e listeners) | ~2.000 | ~100 |
| **Total aproximado** | **~7.000** | **~300** |

A cota gratuita diária do Firestore (50 mil leituras e 20 mil escritas) comporta **cerca de 6–7 lojas desse porte sem custo**. A partir daí, o custo marginal é de centavos por loja por dia, bem abaixo de qualquer mensalidade razoável. O gargalo são as **leituras da página pública**, que dá para otimizar com cache do documento público via CDN ou snapshot estático.

---

## 8. Roadmap sugerido

| Fase | Entrega | Prazo indicativo |
|---|---|---|
| **0. Fundação** | Monorepo, Auth, tenants, claims, regras, CI e deploy | 1–2 semanas |
| **1. MVP operacional** | RF01–RF10: serviços, equipe, horários, agenda pública e interna, caixa | 4–6 semanas |
| **2. Gestão** | RF11–RF13: dashboards, relatórios e exportações | 2–3 semanas |
| **3. Piloto** | 2–3 barbearias reais, coleta de feedback, ajustes | 4 semanas |
| **4. Monetização** | Planos, cobrança recorrente (Asaas, Stripe ou Mercado Pago), onboarding self-service | — |
| **5. Retenção** | Lembretes por WhatsApp/e-mail, programa de fidelidade, pacotes e assinaturas, Pix online | — |

---

## 9. Riscos e mitigação

| Risco | Impacto | Mitigação |
|---|---|---|
| Vazamento de dados entre lojas | Crítico | Claims + regras + testes automatizados com o Firebase Emulator |
| Agendamento duplicado | Alto | Transação na Function (§5.1) |
| Explosão de leituras | Médio | `busy`/`stats` pré-agregados, TanStack Query, listeners restritos ao dia visível |
| Lock-in no Firestore | Médio | Camada de repositório no front (`services/*.repo.ts`) para isolar o SDK |
| Clientes não aparecem (no-show) | Médio (negócio) | Lembretes automáticos na fase 5 e política de cancelamento |

---

## 10. Decisões de produto (27/11/2026)

| # | Tema | Decisão |
|---|---|---|
| 1 | Identificação do cliente | Nome + telefone, sem senha. Na próxima visita, ao digitar o telefone, o nome vem preenchido e pode ser editado. Ver a regra de privacidade abaixo. |
| 2 | Receita | Só atendimentos `completed`. Produtos e estoque ficam fora do MVP. |
| 3 | Escolha do barbeiro | Fluxo **serviço → dia/horário → barbeiro**. Só aparecem os barbeiros livres naquele horário. Com apenas um barbeiro ativo, a etapa é pulada. |
| 4 | Pagamento online | Depois do MVP (fase 5). |
| 5 | Cobrança do SaaS | A definir. Proposta inicial na seção 10.2. |
| 6 | Infra | Plano B: Spark + Cloudflare Workers ([PLANO-B-SPARK-WORKERS.md](PLANO-B-SPARK-WORKERS.md)). |

### 10.1 Regra de privacidade do autopreenchimento (decisão 1)

Se o servidor devolvesse o nome completo para qualquer telefone digitado, qualquer pessoa poderia descobrir o nome de clientes testando números. Isso cria risco de LGPD. Por isso:

1. **Primeiro, o próprio aparelho:** depois do primeiro agendamento, nome e telefone ficam no `localStorage` do navegador. No mesmo celular, o preenchimento é instantâneo e não toca no servidor.
2. **Aparelho novo:** o Worker (`POST /public/{slug}/client-lookup`) devolve **só o primeiro nome**, e apenas se o telefone já agendou **naquela barbearia**. Há limite de tentativas por IP.
3. O cadastro do cliente é **por barbearia** (`tenants/{t}/clients`), identificado pelo telefone em formato E.164. Ao confirmar o agendamento, o nome informado atualiza o cadastro.

### 10.2 Proposta de preços (para validar)

O custo de infraestrutura por loja é praticamente zero até ~12 lojas. Daí em diante passa a centavos por dia (ver o PLANO-B, §5). O preço pode ser baixo sem prejuízo.

| Plano | Mensal | Semestral (≈ 15% off) |
|---|---|---|
| **Fundador** (as 5 primeiras, preço travado por 12 meses em troca de feedback) | R$ 35 (até 2 barbeiros) | R$ 179 |
| Solo (1 barbeiro) | R$ 39–49 | 6× com desconto |
| Equipe | Solo + R$ 10–15 por barbeiro adicional | idem |

Observações:
- Cobrança por barbeiro acompanha o valor percebido: mais cadeiras, mais agendamentos.
- Gateways (Asaas, Mercado Pago) cobram uma taxa por boleto ou Pix. No semestral essa taxa pesa menos.
- Para as 5 primeiras, a cobrança pode ser manual (Pix mensal). A automação entra na fase 4.
