import { formatBRL, serviceSchema, type Service } from '@barber/shared';
import { Clock, Pencil, Plus, Scissors, Trash2 } from 'lucide-react';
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { services } from '@/data/tenantData';
import { imageUrl } from '@/lib/images';
import { centsToInput, parseBRL } from '@/lib/money';

type Row = Service & { id: string };

export default function ServicesPage() {
  const { data, isLoading } = services.useList();
  const save = services.useSave();
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const [removing, setRemoving] = useState<Row | null>(null);
  const remove = services.useRemove();

  const toggleActive = (s: Row, active: boolean) => {
    const { id, ...rest } = s;
    save.mutate({ id, data: { ...rest, active } }, { onSuccess: () => toast.success(active ? 'Serviço ativado' : 'Serviço ocultado') });
  };

  return (
    <>
      <PageHeader
        title="Serviços"
        description="O que a sua barbearia oferece. Serviços inativos não aparecem na página de agendamento."
        action={
          <Button onClick={() => setEditing('new')}>
            <Plus /> Novo serviço
          </Button>
        }
      />

      {isLoading ? (
        <div className="grid gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
      ) : !data?.length ? (
        <EmptyState
          icon={<Scissors />}
          title="Nenhum serviço ainda"
          description="Cadastre o primeiro para começar a receber agendamentos."
          action={<Button onClick={() => setEditing('new')}>Cadastrar serviço</Button>}
        />
      ) : (
        <div className="grid gap-3">
          <AnimatePresence initial={false}>
            {data.map((s) => (
              <motion.div key={s.id} layout {...listItemMotion}>
                <Card size="sm" className={s.active ? '' : 'opacity-60'}>
                  <CardContent className="flex items-center gap-4">
                    {s.imageUrl ? (
                      <img src={imageUrl(s.imageUrl, 56)} alt="" className="size-14 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <div className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                        <Scissors className="size-5" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate font-medium">{s.name}</p>
                        {s.category && <Badge variant="secondary">{s.category}</Badge>}
                      </div>
                      <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                        <Clock className="size-3" /> {s.durationMin} min
                        {s.description && <span className="truncate"> · {s.description}</span>}
                      </p>
                    </div>
                    <span className="font-heading text-lg font-semibold">{formatBRL(s.priceCents)}</span>
                    <Switch checked={s.active} onCheckedChange={(v) => toggleActive(s, v)} aria-label="Ativo" />
                    <Button variant="ghost" size="icon-sm" onClick={() => setEditing(s)} aria-label="Editar">
                      <Pencil />
                    </Button>
                    <Button variant="ghost" size="icon-sm" onClick={() => setRemoving(s)} aria-label="Excluir">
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
        <DialogContent className="sm:max-w-md">
          {editing !== null && (
            <ServiceForm
              initial={editing === 'new' ? null : editing}
              nextOrder={data?.length ?? 0}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir “{removing?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Agendamentos já feitos continuam no histórico. Se quiser só esconder da página pública, desative o serviço.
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
                    toast.success('Serviço excluído');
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

function ServiceForm({ initial, nextOrder, onDone }: { initial: Row | null; nextOrder: number; onDone: () => void }) {
  const save = services.useSave();
  const newId = services.useNewId();
  const id = initial?.id ?? newId;
  const [image, setImage] = useState(initial?.imageUrl);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState({
    name: initial?.name ?? '',
    description: initial?.description ?? '',
    category: initial?.category ?? '',
    durationMin: String(initial?.durationMin ?? 30),
    price: initial ? centsToInput(initial.priceCents) : '',
    active: initial?.active ?? true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const priceCents = parseBRL(form.price);
    const parsed = serviceSchema.safeParse({
      name: form.name,
      description: form.description || undefined,
      category: form.category || undefined,
      durationMin: Number(form.durationMin),
      priceCents: priceCents ?? -1,
      active: form.active,
      order: initial?.order ?? nextOrder,
      imageUrl: image,
    });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    save.mutate(
      { id, data: parsed.data },
      {
        onSuccess: () => {
          toast.success(initial ? 'Serviço atualizado' : 'Serviço cadastrado');
          onDone();
        },
        onError: (err) => toast.error(err.message),
      },
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{initial ? 'Editar serviço' : 'Novo serviço'}</DialogTitle>
      </DialogHeader>
      <ImageUpload
        label="Foto do serviço"
        hint="Aparece na página de agendamento."
        shape="wide"
        value={image}
        onChange={setImage}
        onBusyChange={setUploading}
        target={{ kind: 'services', entityId: id }}
      />
      <TextField label="Nome" name="name" value={form.name} onChange={set('name')} error={errors.name} autoFocus />
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Preço (R$)"
          name="price"
          inputMode="decimal"
          placeholder="45,00"
          value={form.price}
          onChange={set('price')}
          error={errors.priceCents}
        />
        <TextField
          label="Duração (min)"
          name="durationMin"
          type="number"
          min={5}
          step={5}
          value={form.durationMin}
          onChange={set('durationMin')}
          error={errors.durationMin}
        />
      </div>
      <TextField label="Categoria (opcional)" name="category" placeholder="Cabelo, Barba..." value={form.category} onChange={set('category')} />
      <FormField label="Descrição (opcional)" htmlFor="description">
        <Textarea id="description" rows={2} value={form.description} onChange={set('description')} />
      </FormField>
      <label className="flex items-center gap-3 text-sm">
        <Switch checked={form.active} onCheckedChange={(v) => setForm((f) => ({ ...f, active: v }))} />
        Disponível para agendamento online
      </label>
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
