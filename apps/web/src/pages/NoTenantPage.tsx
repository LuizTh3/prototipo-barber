import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { Button, Card } from '../components/ui';

/** Usuário logado, mas ainda sem vínculo com uma barbearia. */
export function NoTenantPage() {
  const { user, claims, refreshClaims, logout } = useAuth();
  const [checking, setChecking] = useState(false);

  if (!user) return <Navigate to="/login" replace />;
  if (claims.tenantId) return <Navigate to="/admin" replace />;

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="max-w-md space-y-4 text-center">
        <h1 className="text-xl font-semibold">Conta sem barbearia vinculada</h1>
        <p className="text-sm text-zinc-600">
          Você entrou como <strong>{user.email}</strong>. Peça ao dono da barbearia (ou ao suporte) para vincular este
          e-mail. Depois, clique em “Verificar novamente”.
        </p>
        <div className="flex justify-center gap-3">
          <Button
            disabled={checking}
            onClick={async () => {
              setChecking(true);
              await refreshClaims();
              setChecking(false);
            }}
          >
            Verificar novamente
          </Button>
          <button className="rounded-lg border border-zinc-300 px-4 py-2 text-sm" onClick={() => void logout()}>
            Sair
          </button>
        </div>
      </Card>
    </main>
  );
}
