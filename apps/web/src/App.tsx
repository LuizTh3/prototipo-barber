import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { RequireSuperAdmin, RequireTenant } from './auth/guards';
import { FullPageSpinner } from './components/ui';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { NoTenantPage } from './pages/NoTenantPage';
import { PublicBookingPage } from './pages/public/PublicBookingPage';

// Painel e área da plataforma em bundles separados: a página pública fica leve.
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout'));
const DashboardPage = lazy(() => import('./pages/admin/DashboardPage'));
const TeamPage = lazy(() => import('./pages/admin/TeamPage'));
const PlatformPage = lazy(() => import('./pages/platform/PlatformPage'));

export function App() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/sem-loja" element={<NoTenantPage />} />
        <Route path="/b/:slug" element={<PublicBookingPage />} />

        <Route
          path="/admin"
          element={
            <RequireTenant>
              <AdminLayout />
            </RequireTenant>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="equipe" element={<TeamPage />} />
        </Route>

        <Route
          path="/plataforma"
          element={
            <RequireSuperAdmin>
              <PlatformPage />
            </RequireSuperAdmin>
          }
        />

        <Route path="*" element={<p className="p-8 text-center">Página não encontrada.</p>} />
      </Routes>
    </Suspense>
  );
}
