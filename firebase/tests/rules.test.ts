import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, deleteField, doc, getDoc, increment, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

// Rode com: npm run test:rules (sobe o emulador automaticamente)
let env: RulesTestEnvironment;

const ownerA = () => env.authenticatedContext('ownerA', { tenantId: 'A', role: 'owner' }).firestore();
const barberA = () => env.authenticatedContext('barberA', { tenantId: 'A', role: 'barber' }).firestore();
const ownerB = () => env.authenticatedContext('ownerB', { tenantId: 'B', role: 'owner' }).firestore();
const superAdmin = () => env.authenticatedContext('root', { superAdmin: true }).firestore();
const noTenant = () => env.authenticatedContext('loose').firestore();
const anon = () => env.unauthenticatedContext().firestore();

const service = { name: 'Corte', durationMin: 30, priceCents: 4500, active: true, order: 0 };

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-barber',
    // npm roda o teste com cwd = pasta firebase/
    firestore: { rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8') },
  });
});

afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'slugs/loja-a'), { tenantId: 'A' });
    await setDoc(doc(db, 'tenants/A'), { name: 'Loja A', slug: 'loja-a', status: 'active', plan: 'free' });
    await setDoc(doc(db, 'tenants/B'), { name: 'Loja B', slug: 'loja-b', status: 'active', plan: 'free' });
    await setDoc(doc(db, 'tenants/A/clients/c1'), { name: 'João', phone: '+5511999999999' });
    await setDoc(doc(db, 'tenants/A/services/s1'), service);
  });
});

describe('isolamento entre barbearias', () => {
  it('membro lê a própria loja', () => assertSucceeds(getDoc(doc(barberA(), 'tenants/A'))));
  it('dono de outra loja NÃO lê a loja A', () => assertFails(getDoc(doc(ownerB(), 'tenants/A'))));
  it('dono de outra loja NÃO lê clientes da loja A', () =>
    assertFails(getDoc(doc(ownerB(), 'tenants/A/clients/c1'))));
  it('usuário sem loja NÃO lê clientes', () => assertFails(getDoc(doc(noTenant(), 'tenants/A/clients/c1'))));
  it('anônimo NÃO lê clientes', () => assertFails(getDoc(doc(anon(), 'tenants/A/clients/c1'))));
});

describe('dados da loja', () => {
  it('dono altera o nome', () => assertSucceeds(updateDoc(doc(ownerA(), 'tenants/A'), { name: 'Novo nome' })));
  it('dono NÃO altera o próprio plano', () => assertFails(updateDoc(doc(ownerA(), 'tenants/A'), { plan: 'pro' })));
  it('dono NÃO altera o slug', () => assertFails(updateDoc(doc(ownerA(), 'tenants/A'), { slug: 'outro' })));
  it('barbeiro NÃO altera a loja', () => assertFails(updateDoc(doc(barberA(), 'tenants/A'), { name: 'X' })));
  it('ninguém cria loja pelo front', () => assertFails(setDoc(doc(ownerA(), 'tenants/C'), { name: 'C' })));
  it('ninguém grava slugs pelo front', () => assertFails(setDoc(doc(ownerA(), 'slugs/nova'), { tenantId: 'A' })));
});

describe('serviços', () => {
  it('público lê serviços', () => assertSucceeds(getDoc(doc(anon(), 'tenants/A/services/s1'))));
  it('dono cria serviço válido', () => assertSucceeds(setDoc(doc(ownerA(), 'tenants/A/services/s2'), service)));
  it('dono NÃO cria serviço com preço negativo', () =>
    assertFails(setDoc(doc(ownerA(), 'tenants/A/services/s3'), { ...service, priceCents: -1 })));
  it('barbeiro NÃO cria serviço', () => assertFails(setDoc(doc(barberA(), 'tenants/A/services/s4'), service)));
  it('dono de outra loja NÃO cria serviço na loja A', () =>
    assertFails(setDoc(doc(ownerB(), 'tenants/A/services/s5'), service)));
});

describe('fotos (Cloudinary)', () => {
  const img = 'https://res.cloudinary.com/demo/image/upload/v1/nareguanorte/A/servicos/s1.webp';
  it('dono grava foto do Cloudinary no serviço', () =>
    assertSucceeds(setDoc(doc(ownerA(), 'tenants/A/services/s1'), { ...service, imageUrl: img })));
  it('dono NÃO grava foto de outro site', () =>
    assertFails(setDoc(doc(ownerA(), 'tenants/A/services/s1'), { ...service, imageUrl: 'https://evil.example/x.png' })));
  it('dono grava logo do Cloudinary', () =>
    assertSucceeds(updateDoc(doc(ownerA(), 'tenants/A'), { logoUrl: img.replace('servicos/s1', 'logo/logo') })));
  it('dono NÃO grava logo de outro site', () =>
    assertFails(updateDoc(doc(ownerA(), 'tenants/A'), { logoUrl: 'http://res.cloudinary.com.evil/x.png' })));
  it('dono remove a logo', () => assertSucceeds(updateDoc(doc(ownerA(), 'tenants/A'), { logoUrl: deleteField() })));
});

describe('travas de horário (anti agendamento duplo)', () => {
  const lock = 'tenants/A/locks/p1_2026-11-28_1400';
  it('membro cria trava livre', () => assertSucceeds(setDoc(doc(barberA(), lock), { appointmentId: 'x' })));
  it('trava existente NÃO pode ser sobrescrita', async () => {
    await assertSucceeds(setDoc(doc(barberA(), lock), { appointmentId: 'x' }));
    await assertFails(setDoc(doc(ownerA(), lock), { appointmentId: 'y' }));
  });
  it('agendamento NÃO pode ser apagado', async () => {
    await assertSucceeds(setDoc(doc(barberA(), 'tenants/A/appointments/a1'), walkIn));
    await assertFails(deleteDoc(doc(ownerA(), 'tenants/A/appointments/a1')));
  });
});

const walkIn = {
  source: 'walk_in',
  status: 'scheduled',
  professionalId: 'p1',
  date: '2026-11-28',
  slotKeys: ['1000', '1015'],
  totalCents: 4500,
};

describe('agenda interna', () => {
  const appt = 'tenants/A/appointments/a2';
  const stats = 'tenants/A/stats/daily_2026-11-28';

  beforeEach(() =>
    env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), appt), { ...walkIn, source: 'online' })),
  );

  it('equipe cria encaixe e bloqueio', async () => {
    await assertSucceeds(setDoc(doc(barberA(), 'tenants/A/appointments/w1'), walkIn));
    await assertSucceeds(setDoc(doc(barberA(), 'tenants/A/appointments/b1'), { ...walkIn, source: 'block' }));
  });
  it('equipe NÃO cria agendamento "online" (só o Worker)', () =>
    assertFails(setDoc(doc(barberA(), 'tenants/A/appointments/x'), { ...walkIn, source: 'online' })));
  it('registra envio da mensagem de confirmação', () =>
    assertSucceeds(updateDoc(doc(barberA(), appt), { confirmationSentAt: '2026-11-28T10:00:00Z' })));
  it('confirma e cancela', async () => {
    await assertSucceeds(updateDoc(doc(barberA(), appt), { status: 'confirmed' }));
    await assertSucceeds(updateDoc(doc(barberA(), appt), { status: 'canceled', canceledBy: 'staff' }));
  });
  it('NÃO altera serviços/preço de um agendamento', () => assertFails(updateDoc(doc(barberA(), appt), { totalCents: 1 })));
  it('concluir exige pagamento', () => assertFails(updateDoc(doc(barberA(), appt), { status: 'completed' })));

  it('concluído é final', async () => {
    await assertSucceeds(updateDoc(doc(barberA(), appt), { status: 'completed', paidCents: 4500, paymentMethod: 'pix' }));
    await assertFails(updateDoc(doc(barberA(), appt), { status: 'scheduled' }));
  });

  it('conclusão + totais do dia no mesmo lote', async () => {
    const db = barberA();
    const b = writeBatch(db);
    b.update(doc(db, appt), { status: 'completed', paidCents: 4000, discountCents: 500, paymentMethod: 'pix' });
    b.set(doc(db, stats), { revenueCents: increment(4000), count: increment(1), lastAppointmentId: 'a2' }, { merge: true });
    await assertSucceeds(b.commit());
  });

  it('totais inflados são recusados', async () => {
    const db = barberA();
    const b = writeBatch(db);
    b.update(doc(db, appt), { status: 'completed', paidCents: 4000, paymentMethod: 'pix' });
    b.set(doc(db, stats), { revenueCents: increment(99999), count: increment(1), lastAppointmentId: 'a2' }, { merge: true });
    await assertFails(b.commit());
  });

  it('totais sem concluir o agendamento são recusados', () =>
    assertFails(setDoc(doc(barberA(), stats), { revenueCents: 4000, count: 1, lastAppointmentId: 'a2' })));

  it('falta soma em noShows sem faturamento', async () => {
    const db = barberA();
    const b = writeBatch(db);
    b.update(doc(db, appt), { status: 'no_show' });
    b.set(doc(db, stats), { noShows: increment(1), lastAppointmentId: 'a2' }, { merge: true });
    await assertSucceeds(b.commit());
  });

  it('barbeiro NÃO lê os totais (só o dono)', () => assertFails(getDoc(doc(barberA(), stats))));

  describe('estorno (P20)', () => {
    async function complete() {
      const db = barberA();
      const b = writeBatch(db);
      b.update(doc(db, appt), { status: 'completed', paidCents: 4000, paymentMethod: 'pix', commissionPct: 40 });
      b.set(doc(db, stats), { revenueCents: increment(4000), count: increment(1), lastAppointmentId: 'a2' }, { merge: true });
      await b.commit();
    }
    const reversal = (uid: string, paid = 4000) => ({
      status: 'confirmed',
      paidCents: deleteField(),
      paymentMethod: deleteField(),
      discountCents: deleteField(),
      reversals: [{ by: uid, paidCents: paid, at: '2026-11-28T10:00:00Z' }],
    });

    it('dono estorna e os totais voltam', async () => {
      await complete();
      const db = ownerA();
      const b = writeBatch(db);
      b.update(doc(db, appt), reversal('ownerA'));
      b.set(doc(db, stats), { revenueCents: increment(-4000), count: increment(-1), lastAppointmentId: 'a2' }, { merge: true });
      await assertSucceeds(b.commit());
    });
    it('barbeiro NÃO estorna', async () => {
      await complete();
      await assertFails(updateDoc(doc(barberA(), appt), reversal('barberA')));
    });
    it('estorno que tira valor errado dos totais é recusado', async () => {
      await complete();
      const db = ownerA();
      const b = writeBatch(db);
      b.update(doc(db, appt), reversal('ownerA'));
      b.set(doc(db, stats), { revenueCents: increment(-100), count: increment(-1), lastAppointmentId: 'a2' }, { merge: true });
      await assertFails(b.commit());
    });
    it('estorno precisa registrar quem fez', async () => {
      await complete();
      await assertFails(updateDoc(doc(ownerA(), appt), reversal('outra-pessoa')));
    });
  });
});

describe('clientes (LGPD)', () => {
  const appt = 'tenants/A/appointments/a3';
  beforeEach(() =>
    env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), appt), {
        ...walkIn,
        source: 'online',
        status: 'completed',
        clientId: '5511987654321',
        clientSnapshot: { name: 'João', phone: '+5511987654321' },
      }),
    ),
  );

  it('equipe edita observações do cliente', () =>
    assertSucceeds(updateDoc(doc(barberA(), 'tenants/A/clients/c1'), { name: 'João', notes: 'Degradê baixo' })));
  it('observação gigante é recusada', () =>
    assertFails(updateDoc(doc(barberA(), 'tenants/A/clients/c1'), { notes: 'x'.repeat(501) })));
  it('barbeiro NÃO exclui cliente', () => assertFails(deleteDoc(doc(barberA(), 'tenants/A/clients/c1'))));
  it('dono exclui cliente', () => assertSucceeds(deleteDoc(doc(ownerA(), 'tenants/A/clients/c1'))));
  it('dono anonimiza o histórico', () =>
    assertSucceeds(
      updateDoc(doc(ownerA(), appt), { clientId: '', clientSnapshot: { name: 'Cliente removido', phone: '' } }),
    ));
  it('anonimizar NÃO permite mexer no valor', () =>
    assertFails(
      updateDoc(doc(ownerA(), appt), { clientId: '', clientSnapshot: { name: 'X', phone: '' }, paidCents: 1 }),
    ));
  it('barbeiro NÃO anonimiza', () =>
    assertFails(updateDoc(doc(barberA(), appt), { clientId: '', clientSnapshot: { name: 'X', phone: '' } })));
});

describe('barbeiros e folgas', () => {
  const pro = { name: 'Zé', active: true, serviceIds: ['s1'], commissionPct: 40, weekly: {}, order: 0 };
  it('dono cadastra barbeiro', () => assertSucceeds(setDoc(doc(ownerA(), 'tenants/A/professionals/p1'), pro)));
  it('comissão acima de 100% é recusada', () =>
    assertFails(setDoc(doc(ownerA(), 'tenants/A/professionals/p2'), { ...pro, commissionPct: 150 })));
  it('barbeiro NÃO cadastra barbeiro', () => assertFails(setDoc(doc(barberA(), 'tenants/A/professionals/p3'), pro)));
  it('público lê barbeiros', () => assertSucceeds(getDoc(doc(anon(), 'tenants/A/professionals/p1'))));
  it('dono cria folga válida', () =>
    assertSucceeds(
      setDoc(doc(ownerA(), 'tenants/A/timeOff/f1'), { professionalId: null, startDate: '2026-12-25', endDate: '2026-12-25' }),
    ));
  it('folga com fim antes do início é recusada', () =>
    assertFails(
      setDoc(doc(ownerA(), 'tenants/A/timeOff/f2'), { professionalId: null, startDate: '2026-12-25', endDate: '2026-12-20' }),
    ));
  it('dono escolhe tema válido', () => assertSucceeds(updateDoc(doc(ownerA(), 'tenants/A'), { theme: 'verde' })));
  it('dono muda o fuso para o Acre', () =>
    assertSucceeds(updateDoc(doc(ownerA(), 'tenants/A'), { timezone: 'America/Rio_Branco' })));
  it('fuso não suportado é recusado', () =>
    assertFails(updateDoc(doc(ownerA(), 'tenants/A'), { timezone: 'Europe/Lisbon' })));
  it('dono escolhe o tema rosé', () => assertSucceeds(updateDoc(doc(ownerA(), 'tenants/A'), { theme: 'rose' })));
  it('tema inexistente é recusado', () => assertFails(updateDoc(doc(ownerA(), 'tenants/A'), { theme: 'neon' })));
  it('dono salva modelo de mensagem', () =>
    assertSucceeds(updateDoc(doc(ownerA(), 'tenants/A'), { messageTemplates: { confirmation: 'Olá {cliente}' } })));
  it('modelo de mensagem gigante é recusado', () =>
    assertFails(updateDoc(doc(ownerA(), 'tenants/A'), { messageTemplates: { confirmation: 'x'.repeat(1001) } })));
  it('barbeiro NÃO altera o modelo de mensagem', () =>
    assertFails(updateDoc(doc(barberA(), 'tenants/A'), { messageTemplates: { confirmation: 'oi' } })));
  it('dono atualiza regras de agendamento', () =>
    assertSucceeds(updateDoc(doc(ownerA(), 'tenants/A'), { bookingRules: { slotStepMin: 30 } })));
});

describe('assinaturas (super admin)', () => {
  const sub = { status: 'active', plan: 'monthly', paidUntil: '2026-12-28' };
  it('super admin estende a loja', () => assertSucceeds(updateDoc(doc(superAdmin(), 'tenants/A'), sub)));
  it('super admin NÃO altera dados da loja', () => assertFails(updateDoc(doc(superAdmin(), 'tenants/A'), { name: 'X' })));
  it('data inválida é recusada', () =>
    assertFails(updateDoc(doc(superAdmin(), 'tenants/A'), { ...sub, paidUntil: 'amanhã' })));
  it('dono NÃO estende a própria loja', () => assertFails(updateDoc(doc(ownerA(), 'tenants/A'), { paidUntil: '2030-01-01' })));
  it('dono NÃO lê a cobrança', () => assertFails(getDoc(doc(ownerA(), 'billing/A'))));
  it('super admin grava a cobrança', () => assertSucceeds(setDoc(doc(superAdmin(), 'billing/A'), { priceCents: 3500 })));
  it('histórico não se apaga', async () => {
    await assertSucceeds(setDoc(doc(superAdmin(), 'billing/A/events/e1'), { type: 'payment', amountCents: 3500 }));
    await assertFails(deleteDoc(doc(superAdmin(), 'billing/A/events/e1')));
    await assertFails(updateDoc(doc(superAdmin(), 'billing/A/events/e1'), { amountCents: 1 }));
    await assertSucceeds(updateDoc(doc(superAdmin(), 'billing/A/events/e1'), { reversedBy: 'e2' }));
  });
});

describe('caminhos fora do modelo', () => {
  it('coleção desconhecida é negada', () => assertFails(setDoc(doc(ownerA(), 'qualquer/coisa'), { a: 1 })));
});
