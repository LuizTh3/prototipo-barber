import {
  DEFAULT_BOOKING_RULES,
  DEFAULT_CONFIRMATION_TEMPLATE,
  tenantProfileSchema,
  THEMES,
  type BookingRules,
  type ThemeName,
} from '@barber/shared';
import { MessageTemplateEditor } from './MessageTemplateEditor';
import { Check } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ModeToggle, useAppearance } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { FormField, NativeSelect, PageHeader, Spinner, TextField } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ImageUpload } from '@/components/ImageUpload';
import { useSetLogo, useTenant, useUpdateTenant } from '@/data/tenantData';

export default function SettingsPage() {
  const { data: tenant } = useTenant();
  const update = useUpdateTenant();
  const setLogo = useSetLogo();
  const [form, setForm] = useState({ name: '', phone: '', address: '' });
  const [rules, setRules] = useState<BookingRules>(DEFAULT_BOOKING_RULES);
  const [theme, setThemeChoice] = useState<ThemeName>('cobre');
  const [confirmationTpl, setConfirmationTpl] = useState('');
  const { setTheme } = useAppearance();

  // Preenche o formulário só na primeira carga: salvar a logo atualiza o cache e não deve apagar o que foi digitado.
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!tenant || loadedFor.current === tenant.id) return;
    loadedFor.current = tenant.id;
    setForm({ name: tenant.name, phone: tenant.phone ?? '', address: tenant.address ?? '' });
    setRules({ ...DEFAULT_BOOKING_RULES, ...tenant.bookingRules });
    setThemeChoice(tenant.theme ?? 'cobre');
    setConfirmationTpl(tenant.messageTemplates?.confirmation ?? '');
  }, [tenant]);

  // Pré-visualização ao vivo; ao sair sem salvar, volta ao tema salvo.
  useEffect(() => {
    setTheme(theme);
  }, [theme, setTheme]);
  useEffect(() => () => setTheme(tenant?.theme ?? 'cobre'), [tenant?.theme, setTheme]);

  if (!tenant) return <Skeleton className="h-96 rounded-xl" />;

  const setRule = (k: keyof BookingRules, factor = 1) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setRules((r) => ({ ...r, [k]: Math.round(Number(e.target.value) * factor) }));

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = tenantProfileSchema.safeParse({
      name: form.name,
      phone: form.phone || undefined,
      address: form.address || undefined,
      theme,
      bookingRules: rules,
      // Vazio = modelo padrão (assim melhorias no padrão chegam a quem não personalizou)
      messageTemplates: {
        confirmation: confirmationTpl === DEFAULT_CONFIRMATION_TEMPLATE ? '' : confirmationTpl,
      },
    });
    if (!parsed.success) return toast.error(parsed.error.issues[0]!.message);
    update.mutate(parsed.data, {
      onSuccess: () => toast.success('Configurações salvas'),
      onError: (err) => toast.error(err.message),
    });
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-6">
      <PageHeader
        title="Configurações"
        description={`Endereço público: /b/${tenant.slug}`}
        action={
          <Button type="submit" disabled={update.isPending}>
            {update.isPending && <Spinner />} Salvar alterações
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Dados da barbearia</CardTitle>
          <CardDescription>Aparecem na página de agendamento.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <ImageUpload
              label="Logo ou foto de perfil da loja"
              hint="Salva na hora. Quadrada fica melhor."
              value={tenant.logoUrl}
              target={{ kind: 'logo' }}
              onChange={(url) =>
                setLogo.mutate(url, {
                  onSuccess: () => toast.success(url ? 'Logo atualizada' : 'Logo removida'),
                  onError: (err) => toast.error(err.message),
                })
              }
            />
          </div>
          <TextField label="Nome" name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <TextField
            label="Telefone / WhatsApp"
            name="phone"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          <TextField
            label="Endereço"
            name="address"
            className="sm:col-span-2"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Aparência</CardTitle>
          <CardDescription>
            Tema da barbearia, usado no painel e na página de agendamento. Claro/escuro é escolhido por cada pessoa no próprio
            aparelho.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {THEMES.map((t) => {
              const on = theme === t.value;
              return (
                <motion.button
                  key={t.value}
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setThemeChoice(t.value)}
                  aria-pressed={on}
                  className={cn(
                    'relative flex items-center gap-3 rounded-xl border p-3 text-left transition-colors',
                    on ? 'border-primary' : 'hover:border-primary/40',
                  )}
                >
                  {on && (
                    <motion.span
                      layoutId="theme-active"
                      className="absolute inset-0 rounded-xl bg-accent"
                      transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                    />
                  )}
                  <span className="relative size-8 shrink-0 rounded-full ring-2 ring-background" style={{ background: t.swatch }} />
                  <span className="relative min-w-0">
                    <span className="block font-medium">{t.label}</span>
                    <span className="block text-xs text-muted-foreground">{t.hint}</span>
                  </span>
                  {on && <Check className="relative ml-auto size-4 shrink-0 text-primary" />}
                </motion.button>
              );
            })}
          </div>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            Modo neste aparelho: <ModeToggle />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Mensagem de confirmação</CardTitle>
          <CardDescription>
            Enviada pelo WhatsApp a partir da agenda. Os dados de cada atendimento entram sozinhos; o cliente confirma a presença
            pelo link.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <MessageTemplateEditor value={confirmationTpl} onChange={setConfirmationTpl} shop={{ name: form.name || tenant.name, address: form.address }} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Regras do agendamento online</CardTitle>
          <CardDescription>Valem para os clientes que agendam pela página pública.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FormField label="Intervalo entre horários" htmlFor="step" hint="De quanto em quanto tempo os horários são oferecidos.">
            <NativeSelect id="step" value={rules.slotStepMin} onChange={setRule('slotStepMin')}>
              {[10, 15, 20, 30].map((m) => (
                <option key={m} value={m}>
                  A cada {m} min
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <TextField
            label="Antecedência mínima (horas)"
            name="minAdvance"
            type="number"
            min={0}
            step={0.5}
            value={rules.minAdvanceMin / 60}
            onChange={setRule('minAdvanceMin', 60)}
          />
          <TextField
            label="Agendar até quantos dias à frente"
            name="maxAdvance"
            type="number"
            min={1}
            max={180}
            value={rules.maxAdvanceDays}
            onChange={setRule('maxAdvanceDays')}
          />
          <TextField
            label="Cliente pode cancelar até (horas antes)"
            name="cancelUntil"
            type="number"
            min={0}
            step={0.5}
            value={rules.cancelUntilMin / 60}
            onChange={setRule('cancelUntilMin', 60)}
          />
          <TextField
            label="Agendamentos futuros por telefone"
            name="maxUpcoming"
            type="number"
            min={1}
            max={10}
            value={rules.maxUpcomingPerPhone}
            onChange={setRule('maxUpcomingPerPhone')}
            hint="Evita que uma pessoa reserve vários horários."
          />
        </CardContent>
      </Card>
    </form>
  );
}
