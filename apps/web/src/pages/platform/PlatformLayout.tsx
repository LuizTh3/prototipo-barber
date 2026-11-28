import { LogOut, Scissors } from 'lucide-react';
import { Link, Outlet } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/auth/AuthProvider';
import { ModeToggle } from '@/lib/theme';

/** Moldura da área do super admin (/plataforma). */
export default function PlatformLayout() {
  const { user, logout } = useAuth();
  return (
    <div className="min-h-screen bg-muted/30">
      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Link to="/plataforma" className="flex items-center gap-2 font-heading font-semibold whitespace-nowrap">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Scissors className="size-4" />
            </span>
            Na Régua Norte
            <span className="hidden rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground sm:inline">Plataforma</span>
          </Link>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <span className="hidden text-sm text-muted-foreground md:inline">{user?.email}</span>
            <ModeToggle className="hidden sm:flex" />
            <Button variant="ghost" size="sm" aria-label="Sair" onClick={() => void logout()}>
              <LogOut /> <span className="hidden sm:inline">Sair</span>
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 pb-16">
        <Outlet />
      </main>
    </div>
  );
}
