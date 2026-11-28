import type { AppointmentStatus } from '@barber/shared';
import type { AppointmentDoc } from '@/data/agenda';

/** Cores dos cartões da agenda por status (tokens do tema ativo). */
export function cardClass(a: AppointmentDoc): string {
  if (a.source === 'block') {
    return 'border-dashed border-border bg-[repeating-linear-gradient(45deg,var(--muted),var(--muted)_6px,transparent_6px,transparent_12px)] text-muted-foreground';
  }
  const byStatus: Record<AppointmentStatus, string> = {
    scheduled: 'border-primary/40 bg-accent text-foreground',
    confirmed: 'border-primary bg-primary text-primary-foreground',
    completed: 'border-positive/50 bg-positive-bg text-foreground',
    no_show: 'border-attention/50 bg-attention-bg text-foreground',
    canceled: 'border-border bg-muted text-muted-foreground line-through opacity-70',
  };
  return byStatus[a.status];
}

export const statusDot: Record<AppointmentStatus, string> = {
  scheduled: 'bg-primary/50',
  confirmed: 'bg-primary',
  completed: 'bg-positive',
  no_show: 'bg-attention',
  canceled: 'bg-muted-foreground/40',
};
