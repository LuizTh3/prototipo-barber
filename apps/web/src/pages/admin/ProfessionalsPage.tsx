import {
  DEFAULT_WEEKLY,
  professionalSchema,
  WEEKDAYS,
  WEEKDAY_LABELS,
  type Professional,
  type WeeklySchedule,
} from '@barber/shared';
import { Pencil, Plus, Trash2, Users } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { ImageUpload } from '@/components/ImageUpload';
import { EmptyState, FormField, listItemMotion, PageHeader, Spinner, TextField } from '@/components/common';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { professionals, services } from '@/data/tenantData';
import { imageUrl } from '@/lib/images';
import { WeeklyEditor } from './WeeklyEditor';

type Row = Professional & { id: string };

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

function weeklySummary(w: WeeklySchedule): string {
  const days = WEEKDAYS.filter((d) => w[d]?.length).map((d) => WEEKDAY_LABELS[d].slice(0, 3));
  return days.length ? days.join(', ') : 'Sem expediente';
}

export default function ProfessionalsPage() {
  const { data, isLoading } = professionals.useList();
  const { data: serviceList } = services.useList();
  const remove = professionals.useRemove();
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const [removing, setRemoving] = useState<Row | null>(null);

  return (
    <>
      <PageHeader
        title="Barbeiros"
        description="Quem atende, quais serviços faz e em quais horários. O barbeiro não precisa ter login."
        action={
          <Button onClick={() => setEditing('new')}>
            <Plus /> Novo barbeiro
          </Button>
        }
      />

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : !data?.length ? (
        <EmptyState
          icon={<Users />}
          title="Nenhum barbeiro cadastrado"
          description="Cadastre quem atende (inclusive você, se corta cabelo) para liberar horários."
          action={<Button onClick={() => setEditing('new')}>Cadastrar barbeiro</Button>}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <AnimatePresence initial={false}>
            {data.map((p) => (
              <motion.div key={p.id} layout {...listItemMotion}>
                <Card className={p.active ? '' : 'opacity-60'}>
                  <CardContent className="flex items-start gap-3">
                    <Avatar className="size-11">
                      {p.photoUrl && <AvatarImage src={imageUrl(p.photoUrl, 44)} alt="" />}
                      <AvatarFallback className="bg-primary/10 font-medium text-primary">{initials(p.name)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate font-medium">{p.name}</p>
                        {!p.active && <Badge variant="outline">Inativo</Badge>}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">{weeklySummary(p.weekly)}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {p.serviceIds.length} serviço(s) · comissão {p.commissionPct}%
                      </p>
                    </div>
                    <Button variant="ghost" size="icon-sm" onClick={() => setEditing(p)} aria-label="Editar">
                      <Pencil />
                    </Button>
                    <Button variant="ghost" size="icon-sm" onClick={() => setRemoving(p)} aria-label="Excluir">
                      <Trash2 />
                    </Button>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          {editing !== null && (
            <ProfessionalForm
              initial={editing === 'new' ? null : editing}
              nextOrder={data?.length ?? 0}
              services={serviceList ?? []}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir {removing?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Ele deixa de aparecer no agendamento. Os atendimentos anteriores continuam no histórico. Se for algo temporário,
              prefira desativar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() =>
                removing &&
                remove.mutate(removing.id, {
                  onSuccess: () => {
                    toast.success('Barbeiro excluído');
                    setRemoving(null);
                  },
                })
              }
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function ProfessionalForm({
  initial,
  nextOrder,
  services: serviceList,
  onDone,
}: {
  initial: Row | null;
  nextOrder: number;
  services: { id: string; name: string; active: boolean }[];
  onDone: () => void;
}) {
  const save = professionals.useSave();
  const newId = professionals.useNewId();
  const id = initial?.id ?? newId;
  const [photo, setPhoto] = useState(initial?.photoUrl);
  const [uploading, setUploading] = useState(false);
  const [name, setName] = useState(initial?.name ?? '');
  const [commission, setCommission] = useState(String(initial?.commissionPct ?? 40));
  const [active, setActive] = useState(initial?.active ?? true);
  const [serviceIds, setServiceIds] = useState<string[]>(initial?.serviceIds ?? serviceList.map((s) => s.id));
  const [weekly, setWeekly] = useState<WeeklySchedule>(initial?.weekly ?? DEFAULT_WEEKLY);
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = professionalSchema.safeParse({
      name,
      active,
      serviceIds,
      commissionPct: Number(commission),
      weekly,
      order: initial?.order ?? nextOrder,
      photoUrl: photo,
    });
    if (!parsed.success) {
      const first = parsed.error.issues[0]!;
      const day = WEEKDAYS.find((d) => first.path.includes(d));
      setError(day ? `${WEEKDAY_LABELS[day]}: ${first.message}` : first.message);
      return;
    }
    setError(null);
    save.mutate(
      { id, data: { ...parsed.data, ...(initial?.uid && { uid: initial.uid }) } },
      {
        onSuccess: () => {
          toast.success(initial ? 'Barbeiro atualizado' : 'Barbeiro cadastrado');
          onDone();
        },
        onError: (err) => toast.error(err.message),
      },
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{initial ? `Editar ${initial.name}` : 'Novo barbeiro'}</DialogTitle>
      </DialogHeader>

      <Tabs defaultValue="dados">
        <TabsList className="w-full">
          <TabsTrigger value="dados">Dados</TabsTrigger>
          <TabsTrigger value="servicos">Serviços</TabsTrigger>
          <TabsTrigger value="horarios">Horários</TabsTrigger>
        </TabsList>

        <TabsContent value="dados" className="grid gap-4 pt-3">
          <ImageUpload
            label="Foto de perfil"
            hint="Ajuda o cliente a escolher o barbeiro."
            value={photo}
            onChange={setPhoto}
            onBusyChange={setUploading}
            target={{ kind: 'professionals', entityId: id }}
            fallback={name.trim() ? <span className="text-lg font-medium text-primary">{initials(name)}</span> : undefined}
          />
          <TextField label="Nome" name="name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <TextField
            label="Comissão (%)"
            name="commission"
            type="number"
            min={0}
            max={100}
            value={commission}
            onChange={(e) => setCommission(e.target.value)}
            hint="Percentual sobre o valor pago pelo cliente (veja a pendência P08)."
          />
          <label className="flex items-center gap-3 text-sm">
            <Switch checked={active} onCheckedChange={setActive} />
            Atendendo (aparece no agendamento online)
          </label>
        </TabsContent>

        <TabsContent value="servicos" className="pt-3">
          <FormField label="Serviços que este barbeiro faz">
            {serviceList.length === 0 ? (
              <p className="text-sm text-muted-foreground">Cadastre serviços primeiro.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {serviceList.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 rounded-lg border p-2.5 text-sm">
                    <Checkbox
                      checked={serviceIds.includes(s.id)}
                      onCheckedChange={(v) =>
                        setServiceIds((ids) => (v ? [...ids, s.id] : ids.filter((x) => x !== s.id)))
                      }
                    />
                    {s.name}
                    {!s.active && <span className="text-xs text-muted-foreground">(inativo)</span>}
                  </label>
                ))}
              </div>
            )}
          </FormField>
        </TabsContent>

        <TabsContent value="horarios" className="pt-3">
          <WeeklyEditor value={weekly} onChange={setWeekly} />
        </TabsContent>
      </Tabs>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={save.isPending || uploading}>
          {save.isPending && <Spinner />} Salvar
        </Button>
      </DialogFooter>
    </form>
  );
}
