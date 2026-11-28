import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { RequireSuperAdmin, RequireTenant } from './auth/guards';
import { FullPageSpinner } from './components/common';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { NoTenantPage } from './pages/NoTenantPage';

// Cada área em seu próprio bundle: a página pública não carrega o painel (nem o SDK do Firestore).
const PublicBookingPage = lazy(() => import('./pages/public/PublicBookingPage'));
const ManageBookingPage = lazy(() => import('./pages/public/ManageBookingPage'));
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout'));
const DashboardPage = lazy(() => import('./pages/admin/DashboardPage'));
const AgendaPage = lazy(() => import('./pages/admin/agenda/AgendaPage'));
const ClientsPage = lazy(() => import('./pages/admin/clients/ClientsPage'));
const ReportsPage = lazy(() => import('./pages/admin/reports/ReportsPage'));
const ServicesPage = lazy(() => import('./pages/admin/ServicesPage'));
const ProfessionalsPage = lazy(() => import('./pages/admin/ProfessionalsPage'));
const TimeOffPage = lazy(() => import('./pages/admin/TimeOffPage'));
const SettingsPage = lazy(() => import('./pages/admin/SettingsPage'));
const TeamPage = lazy(() => import('./pages/admin/TeamPage'));
const PlatformPage = lazy(() => import('./pages/platform/PlatformPage'));
const PlatformLayout = lazy(() => import('./pages/platform/PlatformLayout'));
const TenantDetailPage = lazy(() => import('./pages/platform/TenantDetailPage'));

export function App() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/sem-loja" element={<NoTenantPage />} />
        <Route path="/b/:slug" element={<PublicBookingPage />} />
        <Route path="/b/:slug/agendamento/:appointmentId" element={<ManageBookingPage />} />

        <Route
          path="/admin"
          element={
            <RequireTenant>
              <AdminLayout />
            </RequireTenant>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="agenda" element={<AgendaPage />} />
          <Route path="clientes" element={<ClientsPage />} />
          <Route path="relatorios" element={<ReportsPage />} />
          <Route path="servicos" element={<ServicesPage />} />
          <Route path="barbeiros" element={<ProfessionalsPage />} />
          <Route path="folgas" element={<TimeOffPage />} />
          <Route path="configuracoes" element={<SettingsPage />} />
          <Route path="acessos" element={<TeamPage />} />
        </Route>

        <Route
          path="/plataforma"
          element={
            <RequireSuperAdmin>
              <PlatformLayout />
            </RequireSuperAdmin>
          }
        >
          <Route index element={<PlatformPage />} />
          <Route path="lojas/:id" element={<TenantDetailPage />} />
        </Route>

        <Route path="*" element={<p className="p-8 text-center">Página não encontrada.</p>} />
      </Routes>
    </Suspense>
  );
}
