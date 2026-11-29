import {
  addDays,
  dayAvailability,
  formatBRL,
  fromMinutes,
  maskPhoneBR,
  normalizePhoneBR,
  notBeforeMinute,
  nowInTz,
  workRangesOn,
  zonedToUtc,
} from '@barber/shared';
import { ArrowLeft, CalendarCheck, Check, ChevronRight, Clock, MapPin, Phone, Scissors } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { FullPageSpinner, Spinner, TextField } from '@/components/common';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { imageUrl } from '@/lib/images';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { api, ApiError } from '@/lib/api';
import { ModeToggle, useTenantTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import {
  loadBookings,
  loadClient,
  manageLink,
  saveBooking,
  saveClient,
  useBusy,
  usePublicProfile,
  type PublicProfile,
} from './publicApi';

type Step = 'services' | 'time' | 'barber' | 'details' | 'done';

const dayLabel = (date: string) => {
  const d = new Date(`${date}T12:00:00Z`);
  return {
    weekday: d.toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'UTC' }).replace('.', ''),
    day: d.toLocaleDateString('pt-BR', { day: '2-digit', timeZone: 'UTC' }),
    month: d.toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' }).replace('.', ''),
    long: d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', timeZone: 'UTC' }),
  };
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

const stepMotion = {
  initial: { opacity: 0, x: 24 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -24 },
  transition: { type: 'spring', stiffness: 380, damping: 34 },
} as const;

export default function PublicBookingPage() {
  const { slug = '' } = useParams();
  const { data, isLoading, error } = usePublicProfile(slug);

  if (isLoading) return <FullPageSpinner />;
  if (error || !data) {
    const notFound = error instanceof ApiError && error.status === 404;
    return (
      <p className="p-8 text-center text-muted-foreground">
        {notFound ? 'Barbearia não encontrada.' : (error as Error | null)?.message ?? 'Não foi possível carregar a página.'}
      </p>
    );
  }
  return <BookingFlow profile={data} />;
}

function BookingFlow({ profile }: { profile: PublicProfile }) {
  useTenantTheme(profile.theme);
  const rules = profile.bookingRules;
  const tz = profile.timezone;
  const activePros = profile.professionals.filter((p) => p.active);
  const singleBarber = activePros.length === 1;

  const [step, setStep] = useState<Step>('services');
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [date, setDate] = useState<string | null>(null);
  const [startMin, setStartMin] = useState<number | null>(null);
  const [proId, setProId] = useState<string | null>(null);
  const [result, setResult] = useState<{ id: string; token: string } | null>(null);

  const chosen = profile.services.filter((s) => serviceIds.includes(s.id));
  const durationMin = chosen.reduce((s, x) => s + x.durationMin, 0);
  const totalCents = chosen.reduce((s, x) => s + x.priceCents, 0);
  const capable = activePros.filter((p) => serviceIds.every((id) => p.serviceIds.includes(id)));
  const capableIds = capable.map((p) => p.id);

  // Datas que têm pelo menos um barbeiro capaz trabalhando
  const today = nowInTz(tz).date;
  const dates = useMemo(() => {
    const list: string[] = [];
    for (let i = 0; i <= rules.maxAdvanceDays; i++) {
      const d = addDays(today, i);
      if (notBeforeMinute(d, tz, rules.minAdvanceMin) < 0) continue;
      if (capable.some((p) => workRangesOn(p, d, profile.timeOffs).length > 0)) list.push(d);
    }
    return list;
  }, [today, tz, rules, capable, profile.timeOffs]);

  const busy = useBusy(profile.tenantId, step === 'time' || step === 'barber' ? date : null, capableIds);
  const availability = useMemo(() => {
    if (!date || !busy.data) return new Map<number, string[]>();
    return dayAvailability({
      date,
      professionals: capable,
      timeOffs: profile.timeOffs,
      serviceIds,
      durationMin,
      stepMin: rules.slotStepMin,
      busyByPro: busy.data,
      notBeforeMin: notBeforeMinute(date, tz, rules.minAdvanceMin),
    });
  }, [date, busy.data, capable, profile.timeOffs, serviceIds, durationMin, rules, tz]);

  // Proteção: um toque duplo durante a animação pode desmarcar o serviço; sem serviço, volta ao início.
  useEffect(() => {
    if (serviceIds.length === 0 && (step === 'time' || step === 'barber' || step === 'details')) setStep('services');
  }, [serviceIds.length, step]);

  const myBookings = loadBookings(profile.slug);
  const pro = activePros.find((p) => p.id === proId);

  function chooseTime(min: number) {
    setStartMin(min);
    const free = availability.get(min) ?? [];
    if (singleBarber || free.length === 1) {
      setProId(free[0] ?? null);
      setStep(singleBarber ? 'details' : 'barber');
    } else {
      setProId(null);
      setStep('barber');
    }
  }

  const back: Partial<Record<Step, Step>> = {
    time: 'services',
    barber: 'time',
    details: singleBarber ? 'time' : 'barber',
  };

  return (
    <div className="min-h-screen bg-muted/30 pb-32">
      <header className="relative overflow-hidden bg-gradient-to-br from-primary/90 to-primary text-primary-foreground">
        <motion.div
          aria-hidden
          className="absolute -top-16 -right-16 size-56 rounded-full bg-white/10"
          animate={{ scale: [1, 1.08, 1] }}
          transition={{ duration: 6, repeat: Infinity }}
        />
        <ModeToggle className="absolute top-3 right-3 bg-black/15 [&_button]:text-primary-foreground/80" />
        <div className="relative mx-auto flex max-w-xl items-center gap-4 px-4 pt-10 pb-16">
          {profile.logoUrl ? (
            <img src={imageUrl(profile.logoUrl, 64)} alt="" className="size-16 rounded-2xl object-cover ring-2 ring-white/40" />
          ) : (
            <div className="flex size-16 items-center justify-center rounded-2xl bg-white/15">
              <Scissors className="size-7" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="font-heading text-2xl font-bold">{profile.name}</h1>
            {profile.address && (
              <p className="mt-1 flex items-center gap-1 text-sm opacity-90">
                <MapPin className="size-3.5 shrink-0" /> <span className="truncate">{profile.address}</span>
              </p>
            )}
            {profile.phone && (
              <p className="flex items-center gap-1 text-sm opacity-90">
                <Phone className="size-3.5" /> {profile.phone}
              </p>
            )}
          </div>
        </div>
      </header>

      {/* Conteúdo sobe sobre o cabeçalho de propósito (z-10 o mantém na frente) */}
      <main className="relative z-10 mx-auto -mt-8 max-w-xl px-4">
        {myBookings.length > 0 && step === 'services' && (
          <Card size="sm" className="mb-4 shadow-lg shadow-black/10">
            <CardContent>
              <p className="mb-2 text-sm font-medium">Seus próximos horários</p>
              {myBookings.map((b) => (
                <Link
                  key={b.id}
                  to={manageLink(profile.slug, b.id, b.token)}
                  className="flex items-center justify-between rounded-lg py-1.5 text-sm hover:text-primary"
                >
                  <span className="flex items-center gap-2">
                    <CalendarCheck className="size-4 text-primary" /> {b.label}
                  </span>
                  <ChevronRight className="size-4" />
                </Link>
              ))}
            </CardContent>
          </Card>
        )}

        <Card className="overflow-visible shadow-xl shadow-black/10">
          <CardContent>
            {back[step] && (
              <Button variant="ghost" size="sm" className="mb-2 -ml-2" onClick={() => setStep(back[step]!)}>
                <ArrowLeft /> Voltar
              </Button>
            )}

            <AnimatePresence mode="wait">
              {step === 'services' && (
                <motion.section key="services" {...stepMotion}>
                  <h2 className="mb-1 font-heading text-lg font-semibold">Escolha o(s) serviço(s)</h2>
                  <p className="mb-4 text-sm text-muted-foreground">Você pode combinar mais de um.</p>
                  {profile.services.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Esta barbearia ainda não cadastrou serviços.</p>
                  ) : (
                    <div className="grid gap-2">
                      {profile.services.map((s) => {
                        const on = serviceIds.includes(s.id);
                        const offered = activePros.some((p) => p.serviceIds.includes(s.id));
                        return (
                          <motion.button
                            key={s.id}
                            type="button"
                            whileTap={{ scale: 0.98 }}
                            disabled={!offered}
                            onClick={() => setServiceIds((ids) => (on ? ids.filter((x) => x !== s.id) : [...ids, s.id]))}
                            className={cn(
                              'flex items-center gap-3 rounded-xl border p-3 text-left transition-colors disabled:opacity-40',
                              on ? 'border-primary bg-primary/5' : 'hover:border-primary/40',
                            )}
                          >
                            <span
                              className={cn(
                                'flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors',
                                on && 'border-primary bg-primary text-primary-foreground',
                              )}
                            >
                              <AnimatePresence>
                                {on && (
                                  <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
                                    <Check className="size-3.5" />
                                  </motion.span>
                                )}
                              </AnimatePresence>
                            </span>
                            {s.imageUrl && (
                              <img
                                src={imageUrl(s.imageUrl, 56)}
                                alt=""
                                loading="lazy"
                                className="size-14 shrink-0 rounded-lg object-cover"
                              />
                            )}
                            <span className="min-w-0 flex-1">
                              <span className="block font-medium">{s.name}</span>
                              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                                <Clock className="size-3" /> {s.durationMin} min
                                {s.description && <> · {s.description}</>}
                              </span>
                            </span>
                            <span className="font-semibold">{formatBRL(s.priceCents)}</span>
                          </motion.button>
                        );
                      })}
                    </div>
                  )}
                </motion.section>
              )}

              {step === 'time' && (
                <motion.section key="time" {...stepMotion}>
                  <h2 className="mb-4 font-heading text-lg font-semibold">Escolha o dia e o horário</h2>
                  {capable.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Nenhum barbeiro faz todos esses serviços juntos. Volte e escolha uma combinação diferente.
                    </p>
                  ) : dates.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Não há dias disponíveis no momento.</p>
                  ) : (
                    <>
                      <div className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-2">
                        {dates.map((d) => {
                          const l = dayLabel(d);
                          const on = d === date;
                          return (
                            <motion.button
                              key={d}
                              type="button"
                              whileTap={{ scale: 0.95 }}
                              onClick={() => {
                                setDate(d);
                                setStartMin(null);
                              }}
                              className={cn(
                                'relative flex w-14 shrink-0 flex-col items-center rounded-xl border py-2 text-xs transition-colors',
                                on ? 'border-primary text-primary-foreground' : 'hover:border-primary/40',
                              )}
                            >
                              {on && (
                                <motion.span layoutId="day-active" className="absolute inset-0 rounded-xl bg-primary" />
                              )}
                              <span className="relative capitalize opacity-80">{l.weekday}</span>
                              <span className="relative font-heading text-lg font-semibold">{l.day}</span>
                              <span className="relative capitalize opacity-80">{l.month}</span>
                            </motion.button>
                          );
                        })}
                      </div>

                      {!date ? (
                        <p className="text-sm text-muted-foreground">Escolha um dia acima.</p>
                      ) : busy.isLoading ? (
                        <div className="grid grid-cols-4 gap-2">
                          {Array.from({ length: 8 }).map((_, i) => (
                            <Skeleton key={i} className="h-9 rounded-lg" />
                          ))}
                        </div>
                      ) : availability.size === 0 ? (
                        <p className="text-sm text-muted-foreground">Nenhum horário livre neste dia. Tente outro.</p>
                      ) : (
                        <motion.div
                          key={date}
                          className="grid grid-cols-4 gap-2"
                          initial="hidden"
                          animate="show"
                          variants={{ show: { transition: { staggerChildren: 0.015 } } }}
                        >
                          {[...availability.keys()].map((m) => (
                            <motion.div key={m} variants={{ hidden: { opacity: 0, y: 6 }, show: { opacity: 1, y: 0 } }}>
                              <Button
                                variant={m === startMin ? 'default' : 'outline'}
                                className="w-full"
                                onClick={() => chooseTime(m)}
                              >
                                {fromMinutes(m)}
                              </Button>
                            </motion.div>
                          ))}
                        </motion.div>
                      )}
                    </>
                  )}
                </motion.section>
              )}

              {step === 'barber' && startMin !== null && (
                <motion.section key="barber" {...stepMotion}>
                  <h2 className="mb-1 font-heading text-lg font-semibold">Com quem?</h2>
                  <p className="mb-4 text-sm text-muted-foreground">
                    Livres às {fromMinutes(startMin)} de {date && dayLabel(date).long}.
                  </p>
                  <div className="grid gap-2">
                    {(availability.get(startMin) ?? []).map((id, i) => {
                      const p = activePros.find((x) => x.id === id)!;
                      return (
                        <motion.button
                          key={id}
                          type="button"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: i * 0.05 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => {
                            setProId(id);
                            setStep('details');
                          }}
                          className="flex items-center gap-3 rounded-xl border p-3 text-left hover:border-primary/50"
                        >
                          <Avatar className="size-11">
                            {p.photoUrl && <AvatarImage src={imageUrl(p.photoUrl, 44)} alt="" />}
                            <AvatarFallback className="bg-primary/10 font-medium text-primary">{initials(p.name)}</AvatarFallback>
                          </Avatar>
                          <span className="flex-1 font-medium">{p.name}</span>
                          <ChevronRight className="size-4 text-muted-foreground" />
                        </motion.button>
                      );
                    })}
                  </div>
                </motion.section>
              )}

              {step === 'details' && date && startMin !== null && pro && (
                <motion.section key="details" {...stepMotion}>
                  <DetailsStep
                    profile={profile}
                    summary={{
                      date,
                      startMin,
                      endMin: startMin + durationMin,
                      proName: pro.name,
                      services: chosen.map((s) => s.name).join(' + '),
                      totalCents,
                    }}
                    onSubmit={async (client) => {
                      try {
                        const res = await api<{ appointmentId: string; token: string }>(
                          `/public/t/${profile.tenantId}/bookings`,
                          {
                            method: 'POST',
                            body: JSON.stringify({ serviceIds, professionalId: pro.id, date, start: fromMinutes(startMin), ...client }),
                          },
                        );
                        saveClient({ name: client.name, phone: normalizePhoneBR(client.phone) ?? client.phone });
                        saveBooking(profile.slug, {
                          id: res.appointmentId,
                          token: res.token,
                          start: zonedToUtc(date, startMin, tz).toISOString(),
                          label: `${dayLabel(date).long}, ${fromMinutes(startMin)} · ${pro.name}`,
                        });
                        setResult({ id: res.appointmentId, token: res.token });
                        setStep('done');
                      } catch (err) {
                        toast.error((err as Error).message);
                        if (err instanceof ApiError && err.status === 409) {
                          await busy.refetch();
                          setStep('time');
                        }
                      }
                    }}
                  />
                </motion.section>
              )}

              {step === 'done' && result && date && startMin !== null && (
                <motion.section key="done" {...stepMotion} className="py-4 text-center">
                  <motion.div
                    initial={{ scale: 0, rotate: -45 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 12 }}
                    className="mx-auto mb-4 flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground"
                  >
                    <Check className="size-8" />
                  </motion.div>
                  <h2 className="font-heading text-xl font-semibold">Horário reservado!</h2>
                  <p className="mt-2 text-muted-foreground">
                    {dayLabel(date).long}, às {fromMinutes(startMin)}, com {pro?.name}.
                  </p>
                  <p className="mt-4 text-sm text-muted-foreground">
                    Guarde o link abaixo para ver, cancelar ou remarcar. Ele também fica salvo neste aparelho.
                  </p>
                  <div className="mt-4 flex flex-col gap-2">
                    <Button render={<Link to={manageLink(profile.slug, result.id, result.token)} />}>Ver meu agendamento</Button>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setStep('services');
                        setServiceIds([]);
                        setDate(null);
                        setStartMin(null);
                        setResult(null);
                      }}
                    >
                      Fazer outro agendamento
                    </Button>
                  </div>
                </motion.section>
              )}
            </AnimatePresence>
          </CardContent>
        </Card>
      </main>

      {/* Barra de resumo fixa no rodapé */}
      <AnimatePresence>
        {step === 'services' && serviceIds.length > 0 && (
          <motion.div
            initial={{ y: 100 }}
            animate={{ y: 0 }}
            exit={{ y: 100 }}
            transition={{ type: 'spring', stiffness: 400, damping: 35 }}
            // z-30: acima do conteúdo (z-10), que sobe sobre o cabeçalho
            className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur"
          >
            <div className="mx-auto flex max-w-xl items-center gap-3 p-4">
              <div className="flex-1 text-sm">
                <p className="font-semibold">{formatBRL(totalCents)}</p>
                <p className="text-muted-foreground">
                  {serviceIds.length} serviço(s) · {durationMin} min
                </p>
              </div>
              <Button size="lg" onClick={() => setStep('time')}>
                Escolher horário <ChevronRight />
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function DetailsStep({
  profile,
  summary,
  onSubmit,
}: {
  profile: PublicProfile;
  summary: { date: string; startMin: number; endMin: number; proName: string; services: string; totalCents: number };
  onSubmit: (c: { name: string; phone: string }) => Promise<void>;
}) {
  const saved = loadClient();
  const [phone, setPhone] = useState(saved ? maskPhoneBR(saved.phone.replace(/^\+55/, '')) : '');
  const [name, setName] = useState(saved?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [lookedUp, setLookedUp] = useState<string | null>(null);

  // Aparelho novo: ao completar o telefone, sugere o primeiro nome já cadastrado nesta loja.
  useEffect(() => {
    const e164 = normalizePhoneBR(phone);
    if (!e164 || name || lookedUp === e164) return;
    setLookedUp(e164);
    api<{ firstName: string | null }>(`/public/t/${profile.tenantId}/client-lookup`, {
      method: 'POST',
      body: JSON.stringify({ phone: e164 }),
    })
      .then((r) => r.firstName && setName((n) => n || r.firstName!))
      .catch(() => undefined);
  }, [phone, name, lookedUp, profile.tenantId]);

  const phoneValid = normalizePhoneBR(phone) !== null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!phoneValid || name.trim().length < 2) return;
    setBusy(true);
    await onSubmit({ name: name.trim(), phone });
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <h2 className="font-heading text-lg font-semibold">Confirme seus dados</h2>

      <div className="rounded-xl bg-muted/60 p-3 text-sm">
        <p className="font-medium first-letter:uppercase">
          {dayLabel(summary.date).long} · {fromMinutes(summary.startMin)}–{fromMinutes(summary.endMin)}
        </p>
        <p className="text-muted-foreground">
          {summary.services} com {summary.proName}
        </p>
        <p className="mt-1 font-semibold">{formatBRL(summary.totalCents)}</p>
      </div>

      <TextField
        label="Celular (WhatsApp)"
        name="phone"
        inputMode="tel"
        autoComplete="tel"
        placeholder="(11) 98765-4321"
        value={phone}
        onChange={(e) => setPhone(maskPhoneBR(e.target.value))}
        error={phone.length >= 14 && !phoneValid ? 'Telefone inválido' : undefined}
      />
      <TextField
        label="Seu nome"
        name="name"
        autoComplete="name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        hint={saved || lookedUp ? 'Pode alterar se quiser.' : undefined}
      />

      <p className="text-xs text-muted-foreground">
        Usamos seu nome e telefone só para identificar o agendamento nesta barbearia.
      </p>

      <Button type="submit" size="lg" disabled={busy || !phoneValid || name.trim().length < 2}>
        {busy && <Spinner />} Confirmar agendamento
      </Button>
    </form>
  );
}
