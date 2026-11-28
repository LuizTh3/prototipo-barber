import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthProvider';
import { FullPageSpinner } from '@/components/common';

/** Exige login e vínculo com uma barbearia (claim tenantId). */
export function RequireTenant({ children }: { children: ReactNode }) {
  const { user, claims, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullPageSpinner />;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  if (!claims.tenantId) return <Navigate to="/sem-loja" replace />;
  return <>{children}</>;
}

/** Exige o papel de super admin da plataforma. */
export function RequireSuperAdmin({ children }: { children: ReactNode }) {
  const { user, claims, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (!claims.superAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}
