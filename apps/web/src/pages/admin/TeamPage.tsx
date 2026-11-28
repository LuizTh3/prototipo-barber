import { setRoleSchema, type Role } from '@barber/shared';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { FormField, NativeSelect, PageHeader, Spinner, TextField } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api';

export default function TeamPage() {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('barber');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = setRoleSchema.safeParse({ email, role });
    if (!parsed.success) return toast.error('E-mail inválido.');
    setBusy(true);
    try {
      await api('/team/role', { method: 'POST', body: JSON.stringify(parsed.data) });
      toast.success(`${email} agora acessa o painel como ${role === 'owner' ? 'dono' : 'barbeiro'}.`);
      setEmail('');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Acessos ao painel" description="Quem pode entrar no sistema desta barbearia." />
      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle>Dar acesso</CardTitle>
          <CardDescription>A pessoa precisa criar uma conta antes. Depois, informe o e-mail dela aqui.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="grid gap-4" onSubmit={onSubmit}>
            <TextField label="E-mail" name="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            <FormField label="Papel" htmlFor="role">
              <NativeSelect id="role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                <option value="barber">Barbeiro (vê a agenda)</option>
                <option value="owner">Dono / gerente (acesso total)</option>
              </NativeSelect>
            </FormField>
            <Button type="submit" disabled={busy} className="justify-self-start">
              {busy && <Spinner />} Dar acesso
            </Button>
          </form>
        </CardContent>
      </Card>
    </>
  );
}
