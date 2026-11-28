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
| P28 | 🟡 Média | 2 | **Comissão no Início é estimada** (faturamento do barbeiro × % atual do cadastro). Em Relatórios ela é exata: usa o % gravado em cada conclusão. Atendimentos concluídos antes desta versão não têm % gravado e usam o atual. | Assim, com o aviso "estimada" no Início. | |
| P29 | 🟡 Média | 2 | **Limites do relatório:** até 366 dias e 5.000 atendimentos por geração. Cada geração lê todos os atendimentos do período (≈ 1.200 leituras num mês movimentado). | Assim. Se pesar na cota: relatórios longos passam a usar só os totais diários (mais baratos, sem filtro combinado). | |
| P30 | 🟢 Baixa | 2 | **Comissão de serviços de terceiros/produtos e vale (adiantamento) do barbeiro.** Hoje a comissão é só % sobre atendimentos. | Fora do MVP. | |
| P32 | 🟠 Alta | 5 | **Envio automático e programado** (ex.: lembrete na véspera, sem ninguém clicar). Exige a **API oficial do WhatsApp (Meta)**: conta Business verificada, modelos de mensagem aprovados pela Meta e cobrança por conversa (no Brasil, centavos por mensagem). | Hoje: modelo pronto e configurável, enviado **com um clique** pelo WhatsApp de quem está no painel (grátis), um a um ou pelo painel "Confirmações" do dia. O cliente confirma pelo link. | |
| P33 | 🟡 Média | 1c | **De qual número sai a mensagem?** Do WhatsApp do celular/computador de quem clicou em "Enviar". | Assim. Recomendação: a barbearia usar um aparelho com o WhatsApp Business da loja no balcão. | |
| P31 | 🟡 Média | 3 | **Índice do Firestore** para o aviso de atendimentos pendentes (status + data). Já está em `firebase/firestore.indexes.json`; precisa ser publicado com `npm run deploy:rules` ao criar o projeto real. | Planejado para a Fase 3. | |
| P35 | 🟢 Baixa | 2 | **Fotos órfãs no Cloudinary.** Excluir um serviço/barbeiro (ou clicar em "Remover" foto) apaga só o link; o arquivo continua no Cloudinary. Trocar a foto **não** acumula (substitui o mesmo arquivo). | Aceitável no início: cada foto tem ~50–150 KB e o plano grátis tem 25 GB de créditos. Depois: endpoint no Worker que apaga a imagem ao excluir o cadastro. | |
| P36 | 🟡 Média | 2 | **Fotos da demo (Barbearia Allah).** A demo não tem fotos; ficam as iniciais e o ícone. | Subir fotos pelo painel com a conta da demo (fotos com direito de uso: banco gratuito ou próprias). | |
| P37 | 🟠 Alta | Plataforma | **O que acontece quando a loja vence e não paga?** Quantos dias de tolerância e o que é bloqueado. | Tolerância de **5 dias** com aviso. Depois: agendamento online desligado e painel só leitura (dá para concluir ou cancelar o que já estava marcado). Nada é apagado. |modelo pronto e configurável, enviado com um clique pelo WhatsApp de quem está no painel (grátis), um a um ou pelo painel "Confirmações" do dia. O cliente confirma pelo link.|
| P38 | 🟠 Alta | Plataforma | **Planos, preços e duração.** Combinado antes: cerca de R$ 35/mês, mais pacotes semestrais. Falta o preço do semestral e do anual, e se existe desconto. | Mensal R$ 35 / 30 dias; Semestral R$ 180 / 180 dias; Anual R$ 336 / 365 dias; Cortesia sem vencimento. Valores editáveis em `platform/config` e por loja. | Mensal R$ 34,90 / 30 dias; Semestral R$ 169,90 / 180 dias; Anual R$ 349,90 / 365 dias; Cortesia sem vencimento. Valores editáveis em `platform/config` e por loja.|
| P39 | 🟡 Média | Plataforma | **Como calcular o débito e a nova data de quem pagou atrasado?** | Débito = períodos vencidos × valor da loja, com ajuste manual possível. Pagamento atrasado conta a partir do **vencimento** (não de hoje). | Débito = períodos vencidos × valor da loja, com ajuste manual possível. Pagamento atrasado conta a partir do vencimento (não de hoje).|
| P40 | 🟡 Média | Plataforma | **Quais dados de contato guardar?** CPF/CNPJ é dado pessoal (LGPD) e só é necessário se for emitir nota ou boleto. | Responsável, WhatsApp, e-mail, cidade e notas. CPF/CNPJ opcional. |Responsável, WhatsApp, e-mail, cidade e notas. CPF/CNPJ opcional.|
| P41 | 🟢 Baixa | Plataforma | **Formas de pagamento aceitas.** | Pix, dinheiro, cartão, transferência, boleto e outro. | |
| P42 | 🟡 Média | Plataforma | **Loja nova começa com período de teste?** Quantos dias? | Sim, **14 dias** grátis (situação "Teste"). Dá para mudar na criação. |Sim, pode ser possível que eu não convença uma loja inicialmente, aí eu proponho **14 dias** grátis (situação "Teste"). Dá para mudar na criação.|
| P43 | 🟢 Baixa | Plataforma | **Cobrança automática** (lembrete de vencimento sem clicar). Mesma limitação de P32: exige a API oficial do WhatsApp ou e-mail transacional. | Botão "Cobrar pelo WhatsApp" com mensagem pronta (clique), como na confirmação. | |
| P44 | 🟡 Média | Plataforma | **O dono vê a situação da assinatura?** | Sim: faixa de aviso a partir de 7 dias antes do vencimento. Não vê notas, contato de cobrança nem histórico. |Sim: faixa de aviso a partir de 7 dias antes do vencimento. Ele pode ver históricos de pagamento nas condifurações, tipo um log que fala quando, quanto, e como|
| P45 | 🟢 Baixa | Plataforma | **Excluir uma barbearia de vez?** Apagar exige remover centenas de documentos e é irreversível. | Não excluir: situação **Encerrada** esconde a loja e libera o dono. Exclusão definitiva (com exportação antes) fica para depois. | |

---

## Resolvidas

| ID | Dúvida | Decisão | Data |
|---|---|---|---|
| P34 | Hospedagem do site | **Cloudflare Pages** (grátis, permite uso comercial, mesma conta do Worker), em vez da Vercel Hobby (só uso não comercial). Endereço inicial `*.pages.dev`; domínio `.com.br` depois. | 28/11/2026 |
| P20 | Corrigir atendimento concluído por engano | **Implementado (Fase 2):** "Estornar", só pelo dono, volta o atendimento para "Confirmado", desfaz os totais do dia e registra quem fez, quando e quanto. As regras conferem o valor retirado. | 28/11/2026 |
| P21 | Encaixe fora do expediente | Permitido fora do expediente; nunca em cima de outro atendimento ou bloqueio. | 28/11/2026 |
| P22 | Atendimento esquecido sem conclusão | **Implementado (Fase 2):** aviso no Início com a quantidade de atendimentos de dias anteriores sem conclusão, e botão "Resolver" que abre a agenda no dia. | 28/11/2026 |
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
