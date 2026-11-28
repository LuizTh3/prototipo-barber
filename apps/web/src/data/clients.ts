import type { Client } from '@barber/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from '@/auth/AuthProvider';
import { db } from '@/lib/db';
import type { AppointmentDoc } from './agenda';

export type ClientDoc = Client & { id: string; lastVisitAt?: Timestamp; updatedAt?: Timestamp };

const clientIdOf = (e164: string) => e164.replace(/\D/g, '');

function useTenantId() {
  const { claims } = useAuth();
  return claims.tenantId ?? '';
}

/**
 * Lista de clientes. Carrega até 1000 e filtra no aparelho: barato para barbearias
 * pequenas (ver PENDENCIAS P23 para quando crescer).
 */
export function useClients() {
  const tenantId = useTenantId();
  return useQuery({
    queryKey: ['clients', tenantId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const snap = await getDocs(query(collection(db, 'tenants', tenantId, 'clients'), limit(1000)));
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Client) }) as ClientDoc);
    },
  });
}

export function useClient(clientId: string | null) {
  const tenantId = useTenantId();
  return useQuery({
    queryKey: ['client', tenantId, clientId],
    enabled: Boolean(tenantId && clientId),
    queryFn: async () => {
      const snap = await getDoc(doc(db, 'tenants', tenantId, 'clients', clientId!));
      return snap.exists() ? ({ id: snap.id, ...(snap.data() as Client) } as ClientDoc) : null;
    },
  });
}

/** Histórico de atendimentos do cliente (sem orderBy: dispensa índice composto; ordena no aparelho). */
export function useClientHistory(clientId: string | null) {
  const tenantId = useTenantId();
  return useQuery({
    queryKey: ['client-history', tenantId, clientId],
    enabled: Boolean(tenantId && clientId),
    staleTime: 60_000,
    queryFn: async () => {
      const snap = await getDocs(
        query(collection(db, 'tenants', tenantId, 'appointments'), where('clientId', '==', clientId), limit(300)),
      );
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<AppointmentDoc, 'id'>) }))
        .sort((a, b) => b.date.localeCompare(a.date) || b.startMin - a.startMin);
    },
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  const tenantId = useTenantId();
  return (clientId?: string) => {
    void qc.invalidateQueries({ queryKey: ['clients', tenantId] });
    if (clientId) {
      void qc.invalidateQueries({ queryKey: ['client', tenantId, clientId] });
      void qc.invalidateQueries({ queryKey: ['client-history', tenantId, clientId] });
    }
  };
}

export class ClientExistsError extends Error {
  constructor(public clientId: string) {
    super('Já existe um cliente com este telefone.');
  }
}

export function useCreateClient() {
  const tenantId = useTenantId();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (c: { name: string; phone: string; notes?: string }) => {
      const id = clientIdOf(c.phone);
      const ref = doc(db, 'tenants', tenantId, 'clients', id);
      if ((await getDoc(ref)).exists()) throw new ClientExistsError(id);
      await setDoc(ref, { name: c.name, phone: c.phone, ...(c.notes && { notes: c.notes }), visits: 0, updatedAt: serverTimestamp() });
      return id;
    },
    onSuccess: (id) => invalidate(id),
  });
}

/** O telefone é o ID do cadastro: aqui só nome e observações mudam. */
export function useUpdateClient() {
  const tenantId = useTenantId();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, name, notes }: { id: string; name: string; notes: string }) =>
      updateDoc(doc(db, 'tenants', tenantId, 'clients', id), { name, notes, updatedAt: serverTimestamp() }),
    onSuccess: (_r, v) => invalidate(v.id),
  });
}

/**
 * LGPD: apaga o cadastro e tira nome/telefone de todo o histórico.
 * Os valores ficam (registro financeiro), como "Cliente removido".
 */
export function useEraseClient() {
  const tenantId = useTenantId();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, history }: { id: string; history: AppointmentDoc[] }) => {
      // Lotes de até 450 operações (limite do Firestore: 500).
      for (let i = 0; i < Math.max(history.length, 1); i += 450) {
        const batch = writeBatch(db);
        for (const a of history.slice(i, i + 450)) {
          batch.update(doc(db, 'tenants', tenantId, 'appointments', a.id), {
            clientId: '',
            clientSnapshot: { name: 'Cliente removido', phone: '' },
            updatedAt: serverTimestamp(),
          });
        }
        if (i + 450 >= history.length) batch.delete(doc(db, 'tenants', tenantId, 'clients', id));
        await batch.commit();
      }
    },
    onSuccess: (_r, v) => invalidate(v.id),
  });
}
