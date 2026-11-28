import type { SignUploadInput } from '@barber/shared';
import { Camera, ImagePlus, Trash2 } from 'lucide-react';
import { useId, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Spinner } from '@/components/common';
import { Button } from '@/components/ui/button';
import { imageUrl, uploadImage } from '@/lib/images';
import { cn } from '@/lib/utils';

type Props = {
  value: string | undefined;
  onChange: (url: string | undefined) => void;
  /** Para onde vai a foto (o Worker monta a pasta a partir disso). */
  target: SignUploadInput;
  label: string;
  hint?: string;
  /** circle = foto de perfil/logo; wide = foto de serviço (16:9). */
  shape?: 'circle' | 'wide';
  /** Mostrado quando não há foto (ex.: iniciais do barbeiro). */
  fallback?: ReactNode;
  /** Avisa o formulário para não salvar enquanto o envio não termina. */
  onBusyChange?: (busy: boolean) => void;
};

/** Escolhe uma foto, envia na hora para o Cloudinary e devolve a URL pelo onChange. */
export function ImageUpload({ value, onChange, target, label, hint, shape = 'circle', fallback, onBusyChange }: Props) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    const local = URL.createObjectURL(file);
    setPreview(local);
    setBusy(true);
    onBusyChange?.(true);
    try {
      onChange(await uploadImage(file, target));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Não foi possível enviar a imagem');
    } finally {
      URL.revokeObjectURL(local);
      setPreview(null);
      setBusy(false);
      onBusyChange?.(false);
      if (input.current) input.current.value = '';
    }
  }

  const src = preview ?? (shape === 'circle' ? imageUrl(value, 80) : imageUrl(value, 160, 16 / 9));
  const Icon = shape === 'circle' ? Camera : ImagePlus;

  return (
    <div className="flex items-center gap-4">
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        aria-label={value ? `Trocar ${label.toLowerCase()}` : `Adicionar ${label.toLowerCase()}`}
        className={cn(
          'group relative flex shrink-0 items-center justify-center overflow-hidden border border-dashed border-border bg-muted text-muted-foreground transition-colors hover:border-primary hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
          shape === 'circle' ? 'size-20 rounded-full' : 'aspect-video w-36 rounded-xl',
          src && 'border-solid',
        )}
      >
        {src ? (
          <img src={src} alt="" className={cn('size-full object-cover', busy && 'opacity-50')} />
        ) : (
          (fallback ?? <Icon className="size-6" />)
        )}
        {busy ? (
          <span className="absolute inset-0 flex items-center justify-center bg-background/40">
            <Spinner />
          </span>
        ) : (
          src && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-white opacity-0 transition-opacity group-hover:opacity-100">
              <Icon className="size-5" />
            </span>
          )
        )}
      </button>

      <div className="grid min-w-0 gap-1.5">
        <label htmlFor={inputId} className="text-sm font-medium">
          {label}
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? 'Enviando...' : value ? 'Trocar' : 'Escolher foto'}
          </Button>
          {value && !busy && (
            <Button type="button" size="sm" variant="ghost" onClick={() => onChange(undefined)}>
              <Trash2 /> Remover
            </Button>
          )}
        </div>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>

      <input
        ref={input}
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
        className="sr-only"
        onChange={(e) => void pick(e.target.files?.[0])}
      />
    </div>
  );
}
