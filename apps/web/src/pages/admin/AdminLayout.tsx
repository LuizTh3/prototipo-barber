import { CalendarDays, CalendarOff, ChartColumn, Contact, ExternalLink, House, KeyRound, LogOut, Scissors, Settings, Users } from 'lucide-react';
import { motion } from 'motion/react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';
import { useTenant } from '@/data/tenantData';
import { ModeToggle, useTenantTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

const NAV = [
  { to: '/admin', label: 'Início', icon: House, end: true, ownerOnly: false },
  { to: '/admin/agenda', label: 'Agenda', icon: CalendarDays, ownerOnly: false },
  { to: '/admin/clientes', label: 'Clientes', icon: Contact, ownerOnly: false },
  { to: '/admin/relatorios', label: 'Relatórios', icon: ChartColumn, ownerOnly: true },
  { to: '/admin/servicos', label: 'Serviços', icon: Scissors, ownerOnly: true },
  { to: '/admin/barbeiros', label: 'Barbeiros', icon: Users, ownerOnly: true },
  { to: '/admin/folgas', label: 'Folgas', icon: CalendarOff, ownerOnly: true },
  { to: '/admin/configuracoes', label: 'Configurações', icon: Settings, ownerOnly: true },
  { to: '/admin/acessos', label: 'Acessos', icon: KeyRound, ownerOnly: true },
];

export default function AdminLayout() {
  const { user, claims, logout } = useAuth();
  const { data: tenant } = useTenant();
  useTenantTheme(tenant?.theme);
  const location = useLocation();
  const items = NAV.filter((n) => !n.ownerOnly || claims.role === 'owner');

  return (
    <div className="min-h-screen bg-muted/30 md:grid md:grid-cols-[240px_1fr]">
      <aside className="border-b bg-background md:sticky md:top-0 md:h-screen md:border-r md:border-b-0">
        <div className="flex items-center gap-3 px-4 py-4">
          <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Scissors className="size-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate font-heading font-semibold">{tenant?.name ?? '...'}</p>
            <p className="truncate text-xs text-muted-foreground">
              {claims.role === 'owner' ? 'Dono' : 'Barbeiro'} · {user?.email}
            </p>
          </div>
        </div>

        <nav className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-col md:overflow-visible">
          {items.map(({ to, label, icon: Icon, end }) => {
            const active = end ? location.pathname === to : location.pathname.startsWith(to);
            return (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={cn(
                  'relative flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  active ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {active && (
                  <motion.span
                    layoutId="nav-active"
                    className="absolute inset-0 rounded-lg bg-primary/10"
                    transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                  />
                )}
                <Icon className="relative size-4" />
                <span className="relative">{label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="hidden gap-1 px-2 md:absolute md:bottom-4 md:grid md:w-[240px]">
          <ModeToggle className="mb-2 ml-3 justify-self-start" />
          {tenant && (
            <Button variant="ghost" className="justify-start" render={<a href={`/b/${tenant.slug}`} target="_blank" rel="noreferrer" />}>
              <ExternalLink /> Página pública
            </Button>
          )}
          <Button variant="ghost" className="justify-start" onClick={() => void logout()}>
            <LogOut /> Sair
          </Button>
        </div>
      </aside>

      <main className="mx-auto w-full max-w-5xl p-4 md:p-8">
        <motion.div key={location.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
          <Outlet />
        </motion.div>
        <div className="mt-10 flex flex-wrap items-center gap-2 md:hidden">
          <ModeToggle />
          {tenant && (
            <Button variant="outline" size="sm" render={<a href={`/b/${tenant.slug}`} target="_blank" rel="noreferrer" />}>
              <ExternalLink /> Página pública
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => void logout()}>
            <LogOut /> Sair
          </Button>
        </div>
      </main>
    </div>
  );
}
