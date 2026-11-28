import { formatBRL, type Service } from '@barber/shared';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { Card, FullPageSpinner } from '../../components/ui';
import { api, ApiError } from '../../lib/api';

interface PublicProfile {
  tenantId: string;
  name: string;
  phone?: string;
  address?: string;
  logoUrl?: string;
  services: (Service & { id: string })[];
}

/**
 * Página pública da barbearia. Os dados vêm do Worker (com cache na borda),
 * não do Firestore direto: é aqui que a cota gratuita é economizada.
 * O fluxo de agendamento entra na Fase 1.
 */
export function PublicBookingPage() {
  const { slug = '' } = useParams();
  const { data, isLoading, error } = useQuery({
    queryKey: ['public', slug],
    queryFn: () => api<PublicProfile>(`/public/${slug}`),
    retry: false,
  });

  if (isLoading) return <FullPageSpinner />;
  if (error) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <p className="p-8 text-center text-zinc-600">
        {notFound ? 'Barbearia não encontrada.' : 'Não foi possível carregar a página.'}
      </p>
    );
  }
  if (!data) return null;

  return (
    <main className="mx-auto max-w-xl space-y-6 p-4">
      <header className="flex items-center gap-4 pt-6">
        {data.logoUrl && <img src={data.logoUrl} alt="" className="h-16 w-16 rounded-full object-cover" />}
        <div>
          <h1 className="text-2xl font-bold">{data.name}</h1>
          {data.address && <p className="text-sm text-zinc-600">{data.address}</p>}
        </div>
      </header>

      <Card>
        <h2 className="mb-4 font-semibold">Serviços</h2>
        {data.services.length === 0 ? (
          <p className="text-sm text-zinc-500">Nenhum serviço cadastrado ainda.</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {data.services.map((s) => (
              <li key={s.id} className="flex items-center justify-between py-3">
                <div>
                  <p className="font-medium">{s.name}</p>
                  <p className="text-xs text-zinc-500">{s.durationMin} min</p>
                </div>
                <span className="font-semibold">{formatBRL(s.priceCents)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </main>
  );
}
