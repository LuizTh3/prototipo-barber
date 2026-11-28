import { createTenantSchema } from '@barber/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { PageHeader, Spinner, TextField } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/auth/AuthProvider';
import { api } from '@/lib/api';

/** Área do super admin: criar barbearias. */
export default function PlatformPage() {
  const { logout } = useAuth();
  const [form, setForm] = useState({ name: '', slug: '', ownerEmail: '', phone: '' });
  const [busy, setBusy] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = createTenantSchema.safeParse({ ...form, phone: form.phone || undefined });
    if (!parsed.success) return toast.error(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(' · '));
    setBusy(true);
    try {
      await api<{ tenantId: string }>('/admin/tenants', { method: 'POST', body: JSON.stringify(parsed.data) });
      toast.success(`Barbearia criada! Página pública: /b/${parsed.data.slug}`);
      setForm({ name: '', slug: '', ownerEmail: '', phone: '' });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-lg p-4 pt-10">
      <PageHeader
        title="Plataforma"
        description="Área do administrador."
        action={
          <div className="flex gap-2">
            <Button variant="ghost" render={<Link to="/" />}>
              Início
            </Button>
            <Button variant="outline" onClick={() => void logout()}>
              Sair
            </Button>
          </div>
        }
      />
      <Card>
        <CardHeader>
          <CardTitle>Nova barbearia</CardTitle>
          <CardDescription>O dono precisa ter criado uma conta antes.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="grid gap-4" onSubmit={onSubmit}>
            <TextField label="Nome" name="name" required value={form.name} onChange={set('name')} />
            <TextField
              label="Slug (endereço público)"
              name="slug"
              placeholder="barbearia-do-ze"
              required
              value={form.slug}
              onChange={set('slug')}
            />
            <TextField label="E-mail do dono" name="ownerEmail" type="email" required value={form.ownerEmail} onChange={set('ownerEmail')} />
            <TextField label="Telefone" name="phone" value={form.phone} onChange={set('phone')} />
            <Button type="submit" disabled={busy} className="justify-self-start">
              {busy && <Spinner />} Criar barbearia
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
