import { Scissors } from 'lucide-react';
import { motion } from 'motion/react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';

export function HomePage() {
  const { user, claims } = useAuth();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-6 text-center">
      <motion.div
        initial={{ rotate: -30, scale: 0.6, opacity: 0 }}
        animate={{ rotate: 0, scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 14 }}
        className="flex size-16 items-center justify-center rounded-2xl bg-primary text-primary-foreground"
      >
        <Scissors className="size-7" />
      </motion.div>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
        <h1 className="font-heading text-3xl font-bold tracking-tight">Barber SaaS</h1>
        <p className="mt-2 text-muted-foreground">Agendamento online e gestão para barbearias.</p>
      </motion.div>
      <div className="flex gap-3">
        {user ? (
          <>
            {claims.tenantId && <Button size="lg" render={<Link to="/admin" />}>Ir para o painel</Button>}
            {claims.superAdmin && (
              <Button size="lg" variant="outline" render={<Link to="/plataforma" />}>
                Plataforma
              </Button>
            )}
          </>
        ) : (
          <Button size="lg" render={<Link to="/login" />}>
            Entrar
          </Button>
        )}
      </div>
    </main>
  );
}
