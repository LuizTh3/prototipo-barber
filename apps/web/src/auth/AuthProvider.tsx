import { onIdTokenChanged, signOut, type User } from 'firebase/auth';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AuthClaims } from '@barber/shared';
import { auth } from '../lib/firebase';

interface AuthState {
  user: User | null;
  claims: AuthClaims;
  loading: boolean;
  /** Força a renovação do token para ler claims recém-definidas pelo Worker. */
  refreshClaims: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [claims, setClaims] = useState<AuthClaims>({});
  const [loading, setLoading] = useState(true);

  useEffect(
    () =>
      onIdTokenChanged(auth, async (u) => {
        setUser(u);
        if (u) {
          const token = await u.getIdTokenResult();
          setClaims({
            tenantId: token.claims.tenantId as string | undefined,
            role: token.claims.role as AuthClaims['role'],
            superAdmin: token.claims.superAdmin === true,
          });
        } else {
          setClaims({});
        }
        setLoading(false);
      }),
    [],
  );

  const refreshClaims = useCallback(async () => {
    await auth.currentUser?.getIdToken(true);
  }, []);

  const logout = useCallback(() => signOut(auth), []);

  return (
    <AuthContext.Provider value={{ user, claims, loading, refreshClaims, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth precisa estar dentro de <AuthProvider>');
  return ctx;
}
