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
| P06 | 🟡 Média | 1c | **O que o barbeiro vê no painel?** | Barbeiro com login vê a **agenda de todos** e pode concluir, cancelar e encaixar (com filtro por barbeiro). Não vê faturamento, cadastros nem configurações. O cadastro de barbeiro continua independente do login. Alternativa: cada barbeiro vê e mexe só na própria agenda (exige vincular a conta ao cadastro). | |
| P09 | 🟢 Baixa | 1a | **Feriados nacionais automáticos** ou só cadastro manual? | Cadastro manual (bloqueio da loja inteira). | |
| P10 | 🟠 Alta | 3 | **Domínio próprio** (≈ R$ 40/ano para .com.br). É necessário para o cache da página pública funcionar em produção. | Planejado para a Fase 3. Em dev funciona sem domínio. | |
| P11 | 🟢 Baixa | 1b | **Horário de atendimento da loja vs. do barbeiro:** só o horário de cada barbeiro, ou também um horário geral da loja? | Só o de cada barbeiro. A página pública oferece a união dos horários livres de todos. | |
| P13 | 🟢 Baixa | 1b | **Remarcar** = cancelar o atual e escolher um novo horário. Se o cliente desistir no meio, fica sem horário. | Assim, com aviso na confirmação. Alternativa: só liberar o horário antigo quando o novo for confirmado (mais complexo). | |
| P15 | 🟡 Média | 1a | **Excluir serviço ou barbeiro com agendamentos futuros.** Hoje é permitido; os agendamentos guardam uma cópia do nome e do preço e continuam válidos. | Permite, mostrando aviso. Alternativa: bloquear a exclusão enquanto houver agendamentos futuros. | |
| P16 | 🟢 Baixa | 1b | **Aviso ao cliente:** hoje ele recebe só a tela de confirmação e o link (salvo no aparelho). Não há e-mail nem WhatsApp. | Sem envio automático (Fase 5). Na agenda, o barbeiro tem um atalho **WhatsApp** para falar com o cliente. | |
| P17 | 🟡 Média | 1a | **Escopo do tema:** quem escolhe cobre/verde e claro/escuro? | O **tema** é da barbearia (dono escolhe; vale para painel e página pública). O **modo** claro/escuro é de cada pessoa, no próprio aparelho. | |
| P18 | 🟢 Baixa | 1a | **temas.css sem "verde + claro automático":** sem `data-mode`, o claro cai no `:root` (cobre). | Contornado no código: o app sempre grava `data-mode` com o modo já resolvido. | |
| P19 | 🟢 Baixa | 1a | **Nome e logo do produto** (hoje "Barber SaaS" com ícone de tesoura). | Provisório. | |
| P23 | 🟢 Baixa | 1d | **Lista de clientes com muitos cadastros.** A tela carrega até 1.000 clientes e busca no próprio aparelho (rápido e barato para barbearias pequenas). | Assim até ~1.000. Acima disso: busca no servidor por prefixo de nome/telefone e paginação. | |
| P24 | 🟡 Média | 1d | **Encaixe sem telefone não gera ficha** (o telefone é a identidade do cliente). O atendimento entra no faturamento, mas não no histórico de ninguém. | Assim. Alternativa: criar ficha "sem telefone" pelo nome (risco de duplicados). | |
| P25 | 🟡 Média | 1d | **Telefone não é editável na ficha** (é o identificador). Se o cliente trocar de número, vira uma ficha nova. | Assim. Proposta futura: "mesclar fichas" (dono escolhe duas e o histórico é unido). | |
| P26 | 🟡 Média | 1d | **Exclusão de dados (LGPD) com agendamentos futuros:** eles continuam na agenda, como "Cliente removido". | Assim, com o número de atendimentos afetados no aviso. Alternativa: cancelar os futuros automaticamente. | |
| P27 | 🟢 Baixa | 1d | **Barbeiro vê a ficha dos clientes** (observações e histórico com valores). | Vê e edita observações; só o dono exclui. Alternativa: esconder os valores do histórico para o barbeiro. | |

---

## Resolvidas

| ID | Dúvida | Decisão | Data |
|---|---|---|---|
| P20 | Corrigir atendimento concluído por engano | Concluído, cancelado e "faltou" são finais. Na Fase 2: "estornar", só pelo dono, desfazendo os totais do dia e registrando quem fez e quando. | 28/11/2026 |
| P21 | Encaixe fora do expediente | Permitido fora do expediente; nunca em cima de outro atendimento ou bloqueio. | 28/11/2026 |
| P22 | Atendimento esquecido sem conclusão | Fica pendente na agenda; na Fase 2, aviso no Início com os atendimentos de dias anteriores sem conclusão. | 28/11/2026 |
| P05 | Limite de agendamentos futuros por telefone | No máximo 2. Configurável pela loja em Configurações. | 28/11/2026 |
| P08 | Base da comissão | Sobre o valor pago (com desconto). | 28/11/2026 |
| P12 | Proteção contra robôs | Limite simples agora; Cloudflare Turnstile na Fase 3. | 28/11/2026 |
| P14 | Folga de poucas horas | Implementado na Fase 1c como **Bloquear horário** na agenda (qualquer intervalo, com motivo). Folga de dias inteiros continua em "Folgas". | 28/11/2026 |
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
