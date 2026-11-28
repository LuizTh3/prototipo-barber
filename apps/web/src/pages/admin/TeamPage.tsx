import { setRoleSchema, type Role } from '@barber/shared';
import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, Field } from '../../components/ui';
import { api } from '../../lib/api';

export default function TeamPage() {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('barber');
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = setRoleSchema.safeParse({ email, role });
    if (!parsed.success) return setMsg({ kind: 'error', text: 'E-mail inválido.' });
    setBusy(true);
    setMsg(null);
    try {
      await api('/team/role', { method: 'POST', body: JSON.stringify(parsed.data) });
      setMsg({ kind: 'success', text: `${email} agora tem acesso como ${role === 'owner' ? 'dono' : 'barbeiro'}.` });
      setEmail('');
    } catch (err) {
      setMsg({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-lg space-y-4">
      <h1 className="text-2xl font-bold">Equipe</h1>
      <Card>
        <h2 className="mb-1 font-semibold">Dar acesso ao painel</h2>
        <p className="mb-4 text-sm text-zinc-600">
          A pessoa precisa criar uma conta antes. Depois, informe o e-mail dela aqui.
        </p>
        <form className="space-y-4" onSubmit={onSubmit}>
          <Field label="E-mail" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-zinc-700">Papel</span>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2"
            >
              <option value="barber">Barbeiro</option>
              <option value="owner">Dono / gerente</option>
            </select>
          </label>
          {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
          <Button type="submit" disabled={busy}>
            Dar acesso
          </Button>
        </form>
      </Card>
    </div>
  );
}
