import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';

export function HomePage() {
  const { user, claims } = useAuth();
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-6 p-6 text-center">
      <h1 className="text-3xl font-bold">Barber SaaS</h1>
      <p className="text-zinc-600">Agendamento online e gestão para barbearias.</p>
      <div className="flex gap-3">
        {user ? (
          <>
            {claims.tenantId && (
              <Link className="rounded-lg bg-brand-600 px-4 py-2 text-white" to="/admin">
                Ir para o painel
              </Link>
            )}
            {claims.superAdmin && (
              <Link className="rounded-lg border border-zinc-300 px-4 py-2" to="/plataforma">
                Plataforma
              </Link>
            )}
          </>
        ) : (
          <Link className="rounded-lg bg-brand-600 px-4 py-2 text-white" to="/login">
            Entrar
          </Link>
        )}
      </div>
    </main>
  );
}
