import type { Tenant } from '@barber/shared';
import { useQuery } from '@tanstack/react-query';
import { doc, getDoc } from 'firebase/firestore';
import { useAuth } from '../../auth/AuthProvider';
import { db } from '../../lib/db';

/** Documento da barbearia do usuário logado (1 leitura, cacheada pelo TanStack Query). */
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
