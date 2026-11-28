import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { useTenant } from './useTenant';

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-brand-50 text-brand-700' : 'text-zinc-600 hover:bg-zinc-100'}`;

export default function AdminLayout() {
  const { user, claims, logout } = useAuth();
  const { data: tenant } = useTenant();

  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <div>
            <p className="font-semibold">{tenant?.name ?? 'Carregando...'}</p>
            <p className="text-xs text-zinc-500">
              {user?.email} · {claims.role === 'owner' ? 'Dono' : 'Barbeiro'}
            </p>
          </div>
          <nav className="flex gap-1">
            <NavLink to="/admin" end className={linkClass}>
              Início
            </NavLink>
            {claims.role === 'owner' && (
              <NavLink to="/admin/equipe" className={linkClass}>
                Equipe
              </NavLink>
            )}
            {tenant && (
              <a href={`/b/${tenant.slug}`} target="_blank" rel="noreferrer" className={linkClass({ isActive: false })}>
                Página pública ↗
              </a>
            )}
            <button onClick={() => void logout()} className={linkClass({ isActive: false })}>
              Sair
            </button>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-4">
        <Outlet />
      </main>
    </div>
  );
}
