import { Card } from '../../components/ui';
import { useTenant } from './useTenant';

export default function DashboardPage() {
  const { data: tenant, error } = useTenant();

  if (error) return <p className="text-red-700">{error.message}</p>;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Início</h1>
      <div className="grid gap-4 sm:grid-cols-3">
        {['Faturamento hoje', 'Atendimentos hoje', 'Ticket médio'].map((label) => (
          <Card key={label}>
            <p className="text-sm text-zinc-500">{label}</p>
            <p className="mt-1 text-2xl font-semibold text-zinc-300">—</p>
          </Card>
        ))}
      </div>
      <Card>
        <h2 className="font-semibold">Dados da loja</h2>
        {tenant && (
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
            <dt className="text-zinc-500">Nome</dt>
            <dd>{tenant.name}</dd>
            <dt className="text-zinc-500">Endereço público</dt>
            <dd>/b/{tenant.slug}</dd>
            <dt className="text-zinc-500">Fuso</dt>
            <dd>{tenant.timezone}</dd>
            <dt className="text-zinc-500">Status</dt>
            <dd>{tenant.status === 'active' ? 'Ativa' : 'Suspensa'}</dd>
          </dl>
        )}
        <p className="mt-4 text-xs text-zinc-500">Os indicadores são preenchidos a partir da Fase 2.</p>
      </Card>
    </div>
  );
}
