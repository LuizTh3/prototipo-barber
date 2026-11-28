import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/auth/AuthProvider';
import { Spinner } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

/** Usuário logado, mas ainda sem vínculo com uma barbearia. */
export function NoTenantPage() {
  const { user, claims, refreshClaims, logout } = useAuth();
  const [checking, setChecking] = useState(false);

  if (!user) return <Navigate to="/login" replace />;
  if (claims.tenantId) return <Navigate to="/admin" replace />;
  if (claims.superAdmin) return <Navigate to="/plataforma" replace />;

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <Card className="max-w-md text-center">
        <CardHeader>
          <CardTitle>Conta sem barbearia vinculada</CardTitle>
          <CardDescription>
            Você entrou como <strong>{user.email}</strong>. Peça ao dono da barbearia (ou ao suporte) para vincular este
            e-mail e clique em “Verificar novamente”.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center gap-3">
          <Button
            disabled={checking}
            onClick={async () => {
              setChecking(true);
              await refreshClaims();
              setChecking(false);
            }}
          >
            {checking && <Spinner />} Verificar novamente
          </Button>
          <Button variant="outline" onClick={() => void logout()}>
            Sair
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
