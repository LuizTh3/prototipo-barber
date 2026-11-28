import { FirebaseError } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
} from 'firebase/auth';
import { Scissors } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/auth/AuthProvider';
import { Spinner, TextField } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { auth } from '@/lib/firebase';

const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/email-already-in-use': 'Este e-mail já tem conta. Use "Entrar".',
  'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
  'auth/invalid-email': 'E-mail inválido.',
  'auth/popup-closed-by-user': 'Login cancelado.',
};

export function LoginPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/admin';

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!loading && user) return <Navigate to={from} replace />;

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      navigate(from, { replace: true });
    } catch (e) {
      const code = e instanceof FirebaseError ? e.code : '';
      setError(MESSAGES[code] ?? 'Não foi possível entrar. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void run(() =>
      mode === 'login'
        ? signInWithEmailAndPassword(auth, email, password)
        : createUserWithEmailAndPassword(auth, email, password),
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-sm">
        <div className="mb-6 flex justify-center">
          <motion.div
            initial={{ rotate: -20, scale: 0.8 }}
            animate={{ rotate: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 300, damping: 15 }}
            className="flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground"
          >
            <Scissors />
          </motion.div>
        </div>
        <Card>
          <CardHeader>
            <AnimatePresence mode="wait">
              <motion.div key={mode} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }}>
                <CardTitle>{mode === 'login' ? 'Entrar no painel' : 'Criar conta'}</CardTitle>
                <CardDescription>{mode === 'login' ? 'Bem-vindo de volta.' : 'Leva menos de um minuto.'}</CardDescription>
              </motion.div>
            </AnimatePresence>
          </CardHeader>
          <CardContent className="grid gap-4">
            <form className="grid gap-4" onSubmit={onSubmit}>
              <TextField label="E-mail" name="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              <TextField
                label="Senha"
                name="password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {error && <p className="text-sm text-destructive">{error}</p>}
              <Button type="submit" disabled={busy} size="lg">
                {busy && <Spinner />} {mode === 'login' ? 'Entrar' : 'Criar conta'}
              </Button>
            </form>
            <Separator />
            <Button
              variant="outline"
              size="lg"
              disabled={busy}
              onClick={() => void run(() => signInWithPopup(auth, new GoogleAuthProvider()))}
            >
              Continuar com Google
            </Button>
            <p className="text-center text-sm text-muted-foreground">
              {mode === 'login' ? 'Ainda não tem conta?' : 'Já tem conta?'}{' '}
              <button
                type="button"
                className="font-medium text-primary hover:underline"
                onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}
              >
                {mode === 'login' ? 'Criar conta' : 'Entrar'}
              </button>
            </p>
          </CardContent>
        </Card>
      </motion.div>
    </main>
  );
}
