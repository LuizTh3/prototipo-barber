import { createTenantSchema } from '@barber/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Card, Field } from '../../components/ui';
import { api } from '../../lib/api';

/** Área do super admin: criar barbearias. */
export default function PlatformPage() {
  const [form, setForm] = useState({ name: '', slug: '', ownerEmail: '', phone: '' });
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = createTenantSchema.safeParse({ ...form, phone: form.phone || undefined });
    if (!parsed.success) {
      return setMsg({ kind: 'error', text: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(' · ') });
    }
    setBusy(true);
    setMsg(null);
    try {
      const res = await api<{ tenantId: string }>('/admin/tenants', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      setMsg({ kind: 'success', text: `Barbearia criada (${res.tenantId}). Página pública: /b/${parsed.data.slug}` });
      setForm({ name: '', slug: '', ownerEmail: '', phone: '' });
    } catch (err) {
      setMsg({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-lg space-y-4 p-4">
      <div className="flex items-center justify-between pt-6">
        <h1 className="text-2xl font-bold">Plataforma</h1>
        <Link to="/" className="text-sm text-brand-600">
          Voltar
        </Link>
      </div>
      <Card>
        <h2 className="mb-4 font-semibold">Nova barbearia</h2>
        <form className="space-y-4" onSubmit={onSubmit}>
          <Field label="Nome" required value={form.name} onChange={set('name')} />
          <Field label="Slug (endereço público)" placeholder="barbearia-do-ze" required value={form.slug} onChange={set('slug')} />
          <Field label="E-mail do dono (precisa já ter conta)" type="email" required value={form.ownerEmail} onChange={set('ownerEmail')} />
          <Field label="Telefone" value={form.phone} onChange={set('phone')} />
          {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
          <Button type="submit" disabled={busy}>
            Criar barbearia
          </Button>
        </form>
      </Card>
    </main>
  );
}
