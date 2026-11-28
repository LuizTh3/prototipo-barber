# Pendências e decisões em aberto

Registro das dúvidas que surgem durante o desenvolvimento. Cada item tem:
- **Importância:** o quanto ele trava o andamento do projeto.
- **Padrão adotado:** o que está implementado até você decidir.

| Importância | Significado |
|---|---|
| 🔴 **Bloqueante** | O trabalho não avança sem a resposta |
| 🟠 **Alta** | Dá para seguir, mas a resposta muda regra de negócio ou dados já gravados |
| 🟡 **Média** | Afeta a experiência, e o ajuste depois é barato |
| 🟢 **Baixa** | Detalhe ou melhoria futura |

Para responder, escreva a decisão na coluna "Resposta" ou me diga no chat. Itens resolvidos vão para o fim do arquivo.

---

## Abertas

| ID | Importância | Fase | Dúvida | Padrão adotado | Resposta |
|---|---|---|---|---|---|
| P05 | 🟡 Média | 1b | **Limite contra abuso:** quantos agendamentos futuros um mesmo telefone pode ter na loja? | No máximo 2. Configurável pela loja em Configurações. |No máximo 2. Configurável pela loja em Configurações.|
| P06 | 🟡 Média | 1a | **Barbeiro precisa ter login?** Muitas barbearias têm barbeiro que não usa o sistema. | O cadastro do barbeiro é independente do login. O vínculo com uma conta (para ele ver a própria agenda) entra na Fase 1c. | |
| P08 | 🟡 Média | 2 | **Comissão:** é calculada sobre o valor pago (com desconto) ou sobre o preço de tabela do serviço? | Sobre o valor pago. |Sobre o valor pago.|
| P09 | 🟢 Baixa | 1a | **Feriados nacionais automáticos** ou só cadastro manual? | Cadastro manual (bloqueio da loja inteira). | |
| P10 | 🟠 Alta | 3 | **Domínio próprio** (≈ R$ 40/ano para .com.br). É necessário para o cache da página pública funcionar em produção. | Planejado para a Fase 3. Em dev funciona sem domínio. | |
| P11 | 🟢 Baixa | 1b | **Horário de atendimento da loja vs. do barbeiro:** só o horário de cada barbeiro, ou também um horário geral da loja? | Só o de cada barbeiro. A página pública oferece a união dos horários livres de todos. | |
| P12 | 🟡 Média | 1b | **Proteção contra robôs** na página pública. O limite atual (10 agendamentos e 10 consultas de nome por minuto, por IP) fica na memória do Worker e não é garantido em todos os servidores da Cloudflare. | Limite simples, por enquanto. Proposta para a Fase 3: **Cloudflare Turnstile** (captcha invisível e gratuito) no botão "Confirmar agendamento". |Aceito|
| P13 | 🟢 Baixa | 1b | **Remarcar** = cancelar o atual e escolher um novo horário. Se o cliente desistir no meio, fica sem horário. | Assim, com aviso na confirmação. Alternativa: só liberar o horário antigo quando o novo for confirmado (mais complexo). | |
| P14 | 🟡 Média | 1a | **Folga de poucas horas** (ex.: barbeiro sai às 15h hoje). Hoje a folga é só por dias inteiros. | Dias inteiros. Bloqueio por horas entra na agenda interna (Fase 1c), como "bloquear horário". | |
| P15 | 🟡 Média | 1a | **Excluir serviço ou barbeiro com agendamentos futuros.** Hoje é permitido; os agendamentos guardam uma cópia do nome e do preço e continuam válidos. | Permite, mostrando aviso. Alternativa: bloquear a exclusão enquanto houver agendamentos futuros. | |
| P16 | 🟢 Baixa | 1b | **Aviso ao cliente:** hoje ele recebe só a tela de confirmação e o link (salvo no aparelho). Não há e-mail nem WhatsApp. | Sem envio por enquanto (Fase 5: lembretes por WhatsApp). | |
| P17 | 🟡 Média | 1a | **Escopo do tema:** quem escolhe cobre/verde e claro/escuro? | O **tema** (cobre/verde) é da barbearia: o dono escolhe em Configurações e vale para o painel e a página pública. O **modo** (claro/escuro/automático) é de cada pessoa, salvo no próprio aparelho. | |
| P18 | 🟢 Baixa | 1a | **temas.css sem "verde + claro automático":** sem `data-mode`, o claro cai no `:root` (cobre). | Contornado no código: o app sempre grava `data-mode` com o modo já resolvido. Se quiser, adicione `[data-theme="verde"]:not([data-mode])` ao arquivo. | |
| P19 | 🟢 Baixa | 1a | **Nome e logo do produto** (hoje "Barber SaaS" com ícone de tesoura). | Provisório. | |

---

## Resolvidas

| ID | Dúvida | Decisão | Data |
|---|---|---|---|
| P01 | Confirmação do agendamento | Entra na hora com status `scheduled`. O barbeiro pode cancelar. | 28/11/2026 |
| P02 | Mais de um serviço por agendamento | Sim, vários serviços, duração somada. O barbeiro precisa fazer todos os escolhidos. | 28/11/2026 |
| P03 | Prazo para o cliente cancelar/remarcar | Até 2 h antes. Configurável pela loja. | 28/11/2026 |
| P04 | Antecedência mínima e máxima | Mínimo 1 h; máximo 30 dias. Configurável pela loja. | 28/11/2026 |
| P07 | Identidade visual (cores) | Dois temas, **cobre** e **verde-garrafa**, cada um com claro e escuro (`apps/web/src/temas.css`), escolhidos em Configurações. | 28/11/2026 |
| — | Identificação do cliente | Nome + telefone, com autopreenchimento e regra de privacidade (ARQUITETURA §10.1) | 27/11/2026 |
| — | Receita | Só atendimentos concluídos | 27/11/2026 |
| — | Escolha do barbeiro | Serviço → horário → barbeiros livres; pula a etapa se houver um só | 27/11/2026 |
| — | Pagamento online | Depois do MVP | 27/11/2026 |
| — | Infra | Plano B: Spark + Cloudflare Workers | 27/11/2026 |
| — | Stack de UI | shadcn/ui + Animate UI | 27/11/2026 |
