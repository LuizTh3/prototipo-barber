import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

// Rode com: npm run test:rules (sobe o emulador automaticamente)
let env: RulesTestEnvironment;

const ownerA = () => env.authenticatedContext('ownerA', { tenantId: 'A', role: 'owner' }).firestore();
const barberA = () => env.authenticatedContext('barberA', { tenantId: 'A', role: 'barber' }).firestore();
const ownerB = () => env.authenticatedContext('ownerB', { tenantId: 'B', role: 'owner' }).firestore();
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

describe('travas de horário (anti agendamento duplo)', () => {
  const lock = 'tenants/A/locks/p1_2026-11-28_1400';
  it('membro cria trava livre', () => assertSucceeds(setDoc(doc(barberA(), lock), { appointmentId: 'x' })));
  it('trava existente NÃO pode ser sobrescrita', async () => {
    await assertSucceeds(setDoc(doc(barberA(), lock), { appointmentId: 'x' }));
    await assertFails(setDoc(doc(ownerA(), lock), { appointmentId: 'y' }));
  });
  it('agendamento NÃO pode ser apagado', async () => {
    await assertSucceeds(setDoc(doc(barberA(), 'tenants/A/appointments/a1'), { status: 'scheduled' }));
    await assertFails(deleteDoc(doc(ownerA(), 'tenants/A/appointments/a1')));
  });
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
  it('tema inexistente é recusado', () => assertFails(updateDoc(doc(ownerA(), 'tenants/A'), { theme: 'rosa' })));
  it('dono atualiza regras de agendamento', () =>
    assertSucceeds(updateDoc(doc(ownerA(), 'tenants/A'), { bookingRules: { slotStepMin: 30 } })));
});

describe('caminhos fora do modelo', () => {
  it('coleção desconhecida é negada', () => assertFails(setDoc(doc(ownerA(), 'qualquer/coisa'), { a: 1 })));
});
