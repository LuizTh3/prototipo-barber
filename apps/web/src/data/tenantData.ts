import type { Professional, Service, Tenant, TimeOff } from '@barber/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { addDoc, collection, deleteDoc, deleteField, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { useAuth } from '@/auth/AuthProvider';
import { api } from '@/lib/api';
import { db } from '@/lib/db';

type WithId<T> = T & { id: string };

/** Remove campos undefined (o Firestore não aceita). */
function clean<T extends object>(data: T): T {
  return JSON.parse(JSON.stringify(data)) as T;
}

/** Avisa o Worker para limpar o cache da página pública (sem bloquear a UI). */
function purgePublicCache() {
  api('/public/purge', { method: 'POST' }).catch(() => undefined);
}

function useTenantId(): string {
  const { claims } = useAuth();
  if (!claims.tenantId) throw new Error('Usuário sem barbearia');
  return claims.tenantId;
}

export function useTenant() {
  const { claims } = useAuth();
  return useQuery({
    queryKey: ['tenant', claims.tenantId],
    enabled: Boolean(claims.tenantId),
    queryFn: async () => {
      const snap = await getDoc(doc(db, 'tenants', claims.tenantId!));
      if (!snap.exists()) throw new Error('Barbearia não encontrada');
      return { id: snap.id, ...(snap.data() as Tenant) };
    },
  });
}

export function useUpdateTenant() {
  const tenantId = useTenantId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<Pick<Tenant, 'name' | 'phone' | 'address' | 'bookingRules' | 'logoUrl' | 'theme' | 'messageTemplates'>>) =>
      updateDoc(doc(db, 'tenants', tenantId), clean(data)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['tenant', tenantId] });
      purgePublicCache();
    },
  });
}

/** Grava (ou remove, com undefined) a logo da loja na hora, fora do formulário de dados. */
export function useSetLogo() {
  const tenantId = useTenantId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (url: string | undefined) => updateDoc(doc(db, 'tenants', tenantId), { logoUrl: url ?? deleteField() }),
    onSuccess: (_, url) => {
      qc.setQueryData<Tenant & { id: string }>(['tenant', tenantId], (t) => t && { ...t, logoUrl: url });
      purgePublicCache();
    },
  });
}

/** Hooks de leitura e escrita para uma subcoleção da barbearia. */
function makeCollection<T extends object>(name: string, sort: (a: WithId<T>, b: WithId<T>) => number) {
  function useList() {
    const tenantId = useTenantId();
    return useQuery({
      queryKey: [name, tenantId],
      queryFn: async () => {
        const snap = await getDocs(collection(db, 'tenants', tenantId, name));
        return snap.docs.map((d) => ({ id: d.id, ...(d.data() as T) })).sort(sort);
      },
    });
  }

  function useSave() {
    const tenantId = useTenantId();
    const qc = useQueryClient();
    return useMutation({
      mutationFn: async ({ id, data }: { id?: string; data: T }) => {
        const col = collection(db, 'tenants', tenantId, name);
        if (id) await setDoc(doc(col, id), clean(data));
        else await addDoc(col, clean(data));
      },
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: [name, tenantId] });
        purgePublicCache();
      },
    });
  }

  function useRemove() {
    const tenantId = useTenantId();
    const qc = useQueryClient();
    return useMutation({
      mutationFn: (id: string) => deleteDoc(doc(db, 'tenants', tenantId, name, id)),
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: [name, tenantId] });
        purgePublicCache();
      },
    });
  }

  /** Reserva um ID antes de salvar (a foto de um cadastro novo já sobe com o nome certo). */
  function useNewId() {
    const tenantId = useTenantId();
    const [id] = useState(() => doc(collection(db, 'tenants', tenantId, name)).id);
    return id;
  }

  return { useList, useSave, useRemove, useNewId };
}

export const services = makeCollection<Service>('services', (a, b) => a.order - b.order || a.name.localeCompare(b.name));
export const professionals = makeCollection<Professional>(
  'professionals',
  (a, b) => a.order - b.order || a.name.localeCompare(b.name),
);
export const timeOffs = makeCollection<TimeOff>('timeOff', (a, b) => a.startDate.localeCompare(b.startDate));
