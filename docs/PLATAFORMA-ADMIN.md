# Administração das barbearias (área do super admin)

Planejamento da tela `/plataforma`. Hoje ela só **cria** barbearias. A proposta é virar o painel de gestão das assinaturas: quem está em dia, quem deve, até quando cada loja fica ativa, como pagou e como falar com o responsável.

Dúvidas desta fase: PENDENCIAS **P37 a P45**. O que está escrito aqui segue o "padrão adotado" de cada uma até você decidir.

---

## 1. Conceitos

| Conceito | O que é |
|---|---|
| **Ativa até** (`paidUntil`) | Data até a qual a loja está paga. É o centro de tudo: pagamento ou "adicionar dias" empurra essa data. |
| **Tolerância** | Dias depois do vencimento em que a loja continua funcionando, com aviso (padrão: 5 dias, P37). |
| **Plano** | Mensal, Semestral, Anual ou Cortesia. Cada plano tem preço e quantidade de dias (P38). |
| **Pagamento** | Registro manual seu: data, valor, forma, dias cobertos e observação. Não há cobrança automática (pagamento online fica para depois). |
| **Débito** | Valor em aberto, calculado pelos períodos vencidos e não pagos (P39). |

### Situação de cada loja (calculada, não digitada)

| Situação | Regra | Cor |
|---|---|---|
| 🧪 **Teste** | Ainda no período grátis inicial (P42) | azul |
| ✅ **Em dia** | Hoje ≤ ativa até − 7 dias | verde |
| ⏳ **Vence em breve** | Faltam 7 dias ou menos | amarelo |
| ⚠️ **Em atraso** | Venceu, ainda dentro da tolerância: loja funciona, com aviso | laranja |
| ⛔ **Bloqueada** | Venceu e passou da tolerância: agendamento online desligado (P37) | vermelho |
| ⏸️ **Suspensa** | Você suspendeu manualmente (independe de pagamento) | cinza |
| 🗄️ **Encerrada** | Cliente saiu. Os dados são guardados, a loja some das listas padrão (P45) | cinza claro |

A situação é calculada a partir de `paidUntil`, da tolerância e do status manual. Assim não depende de um processo rodando todo dia (sem custo e sem risco de esquecer).

---

## 2. Telas

### 2.1 Lista de barbearias (`/plataforma`)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Na Régua Norte · Plataforma                         [+ Nova barbearia] ⋮ │
├──────────────────────────────────────────────────────────────────────────┤
│ ┌───────────┐ ┌───────────┐ ┌──────────────┐ ┌────────────┐ ┌──────────┐ │
│ │ Ativas    │ │ Receita   │ │ Em atraso    │ │ Vencem em  │ │ Recebido │ │
│ │ 12        │ │ mensal    │ │ 3 lojas      │ │ 7 dias     │ │ no mês   │ │
│ │ +1 teste  │ │ R$ 420    │ │ R$ 105       │ │ 2 lojas    │ │ R$ 315   │ │
│ └───────────┘ └───────────┘ └──────────────┘ └────────────┘ └──────────┘ │
│                                                                          │
│ [Todas 15] [Em atraso 3] [Vence em breve 2] [Teste 1] [Suspensas] [...]  │
│ 🔍 Buscar por nome, slug, responsável ou telefone                         │
│                                                                          │
│ Barbearia            Plano     Ativa até     Situação       Débito    ⋯  │
│ ──────────────────────────────────────────────────────────────────────── │
│ Barbearia Allah      Mensal    05/12 (7 d)   ⏳ Vence breve  —      [💬][⋯]│
│ /b/barbearia-allah   Yusuf · (68) 99999-0000                             │
│ Corte Fino           Semestral 20/11 (-8 d)  ⛔ Bloqueada   R$ 35   [💬][⋯]│
│ ...                                                                      │
└──────────────────────────────────────────────────────────────────────────┘
```

- **Cartões do topo:**
  - lojas ativas (e quantas em teste);
  - receita mensal recorrente estimada (soma dos planos convertida para mês);
  - total em atraso;
  - lojas que vencem em 7 dias;
  - recebido no mês.
- **Filtros por situação**, com a contagem em cada um. A lista abre em **"Precisa de atenção"**: em atraso, bloqueadas e vence em breve, com as mais urgentes primeiro.
- **Busca** por nome, slug, responsável ou telefone.
- **Cada linha:**
  - nome e endereço público;
  - plano, data "ativa até" com os dias restantes (negativos quando vencido) e situação;
  - débito;
  - o responsável e o telefone.
- **Ações rápidas na linha:**
  - 💬 **Cobrar pelo WhatsApp**, com mensagem pronta, como na confirmação de agendamento;
  - menu ⋯: registrar pagamento, adicionar dias, abrir a página pública, suspender ou reativar.
- **Celular:** a tabela vira cartões; os filtros rolam na horizontal.

### 2.2 Detalhe da barbearia (`/plataforma/lojas/:id`)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ ← Barbearias    Barbearia Allah   ⏳ Vence em breve      [Abrir página ↗] │
│                 /b/barbearia-allah · criada em 28/11/2026                │
├──────────────────────────────────────────────────────────────────────────┤
│ ┌ Assinatura ───────────────────────┐ ┌ Ações ─────────────────────────┐ │
│ │ Plano Mensal · R$ 35,00           │ │ [Registrar pagamento]          │ │
│ │ Ativa até 05/12/2026 (7 dias)     │ │ [Adicionar dias]               │ │
│ │ Tolerância 5 dias                 │ │ [Cobrar pelo WhatsApp]         │ │
│ │ Débito: nenhum                    │ │ [Suspender]   [Encerrar]       │ │
│ └───────────────────────────────────┘ └────────────────────────────────┘ │
│                                                                          │
│ [Resumo] [Contato] [Assinatura] [Pagamentos] [Uso] [Notas]               │
│ ...conteúdo da aba...                                                    │
└──────────────────────────────────────────────────────────────────────────┘
```

| Aba | Conteúdo |
|---|---|
| **Resumo** | Linha do tempo dos últimos eventos: pagamentos, dias adicionados, suspensões, mudança de plano. |
| **Contato** | Responsável, WhatsApp, e-mail, CPF/CNPJ (opcional, P40), cidade e endereço de cobrança, e o e-mail da conta do dono (só leitura). |
| **Assinatura** | Plano, valor combinado (pode ter desconto individual), tolerância própria (opcional) e dia preferido de vencimento. |
| **Pagamentos** | Histórico com data, valor, forma, período coberto, observação e quem registrou. Um lançamento errado pode ser **estornado**, não apagado (auditoria, como nos atendimentos). |
| **Uso** | Barbeiros ativos, atendimentos e faturamento da loja nos últimos 30 dias (dos totais diários já existentes) e data do último atendimento. Ajuda a ver se o cliente usa o sistema antes de cobrar ou cancelar. |
| **Notas** | Anotações internas livres ("pediu para pagar dia 10", "indicado pelo Zé"). |

### 2.3 Diálogos

- **Registrar pagamento:**
  - valor (pré-preenchido com o do plano);
  - data;
  - forma de pagamento (Pix, dinheiro, cartão, transferência, boleto, outro; P41);
  - períodos pagos (1 por padrão), que estendem "ativa até";
  - observação.
  
  Antes de confirmar, mostra o efeito: "Ativa até passa de 05/12 para 04/01". Se a loja estava vencida, a nova data conta **a partir do vencimento**, não de hoje, para não dar dias grátis a quem atrasou (P39).
- **Adicionar dias:** quantidade de dias (atalhos 7, 15 e 30) ou uma data final exata, mais o motivo (cortesia, compensação, negociação). É o "informar quantos dias aquele perfil fica ativo".
- **Nova barbearia** (o formulário atual, num diálogo):
  - nome, slug e e-mail do dono;
  - plano;
  - dias de teste (padrão 14, P42);
  - contato do responsável.
- **Suspender / Encerrar:** pede confirmação e motivo. Reativar devolve a situação calculada pelo pagamento.

---

## 3. O que o dono da barbearia vê (P44)

- **Vence em breve:** faixa discreta no painel: "Sua assinatura vence em 5 dias".
- **Em atraso:** faixa laranja com os dias que faltam para o bloqueio.
- **Bloqueada:** a página pública mostra "Agendamento online indisponível no momento" e o painel abre numa tela de regularização. A agenda fica visível, só leitura, para ninguém perder os horários já marcados.
- **Suspensa:** igual a bloqueada, com uma mensagem neutra.
- O dono **não vê** contato de cobrança, notas nem o histórico de pagamentos.

---

## 4. Dados

```
tenants/{t}                        (o dono lê; só o super admin/Worker altera estes campos)
  status: 'active' | 'suspended' | 'closed'
  plan: 'trial' | 'monthly' | 'semiannual' | 'annual' | 'courtesy'
  paidUntil: 'YYYY-MM-DD'          (no fuso da loja)
  graceDays?: number

billing/{t}                        (SÓ super admin lê e grava)
  contact: { name, phone, email, document?, city?, address? }
  priceCents, periodDays, dueDay?, notes
  balanceAdjustCents?              (ajuste manual de débito, P39)

billing/{t}/events/{id}            (histórico, não se apaga)
  type: 'payment' | 'extend' | 'plan_change' | 'suspend' | 'reactivate' | 'close' | 'reversal'
  at, by (uid), amountCents?, method?, days?, fromDate, toDate, note?

platform/config                    (já previsto na ARQUITETURA)
  plans: { monthly: { priceCents: 3500, days: 30 }, semiannual: {...}, ... }
  defaultGraceDays: 5, trialDays: 14
```

- **Por que separar `billing/`:** o dono lê o documento `tenants/{t}`, mas contato de cobrança, notas e pagamentos são só seus. Na loja fica apenas o necessário para ela se bloquear e avisar: `paidUntil`, `plan` e `status`.
- **Gravação:**
  - o super admin grava `billing/**` direto pelo Firestore (regras: `isSuperAdmin()`);
  - registrar pagamento ou adicionar dias faz **num único batch**: o evento, `paidUntil` na loja e `billing/{t}`. As regras conferem que o `paidUntil` novo bate com o evento, como já fazemos com os totais diários.
- **Bloqueio de verdade:**
  - o Worker (`/public/:slug` e criação de agendamento) recusa agendamento online quando a loja está bloqueada, suspensa ou encerrada;
  - as regras do Firestore impedem gravações do painel nesse estado, com exceção de concluir ou cancelar atendimentos já marcados;
  - mudanças de situação limpam o cache da página pública.
- **Custo de leitura:** a lista lê 1 documento por loja em `tenants` mais 1 em `billing`. Com 50 lojas são cerca de 100 leituras por abertura, irrelevante para a cota de 50 mil por dia. Os cartões do topo são calculados no navegador a partir dessa mesma leitura.

### Migração das lojas existentes
Script `npm run billing:init`: cria `billing/{t}` com o plano Mensal e `paidUntil` = hoje + N dias (você informa). A Barbearia Allah entra como **Cortesia**, sem vencimento.

---

## 5. Ordem de implementação

> **Feito (28/11/2026): etapas 1 a 4**, mais o botão de cobrança pelo WhatsApp. Os planos ficam por enquanto em `packages/shared/src/billing.ts` (`PLANS`), não em `platform/config`. Para testar localmente: `npm run platform:demo` (10 lojas fictícias e conta de super admin local).
>
> Para publicar: `npm run deploy:rules` (regras de `billing/`), `npm run deploy:worker` (criação de loja com plano) e `git push`. As lojas antigas aparecem como "Sem plano · sem vencimento" até você definir plano e dias na tela.

1. **Modelo e regras:** campos em `tenants`, coleção `billing`, `platform/config` e testes das regras.
2. **Lista com situação e filtros**, mais o diálogo "Nova barbearia" atualizado.
3. **Detalhe:** abas Contato, Assinatura e Notas.
4. **Pagamentos e Adicionar dias**, com histórico e estorno.
5. **Bloqueio de fato:** Worker, regras e avisos no painel do dono.
6. **Cobrar pelo WhatsApp** (modelo de mensagem) e aba **Uso**.

As etapas 1 a 4 já entregam a gestão completa para você. A etapa 5 é a que afeta os clientes, e convém decidir P37 antes dela.
