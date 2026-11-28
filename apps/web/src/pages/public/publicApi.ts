import type { Appointment, BookingRules, Service, ThemeName, TimeOff, WeeklySchedule } from '@barber/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface PublicProfessional {
  id: string;
  name: string;
  photoUrl?: string;
  serviceIds: string[];
  weekly: WeeklySchedule;
  active: boolean;
}

export interface PublicProfile {
  tenantId: string;
  slug: string;
  name: string;
  phone?: string;
  address?: string;
  logoUrl?: string;
  theme: ThemeName;
  timezone: string;
  bookingRules: BookingRules;
  services: (Service & { id: string })[];
  professionals: PublicProfessional[];
  timeOffs: TimeOff[];
}

export interface BookingDetails extends Omit<Appointment, 'clientId' | 'slotKeys'> {
  tenant: { name: string; phone?: string; address?: string; slug: string; timezone: string; theme: ThemeName };
  canCancel: boolean;
  canConfirm: boolean;
  cancelDeadline: string;
}

export function usePublicProfile(slug: string) {
  return useQuery({
    queryKey: ['public', slug],
    queryFn: () => api<PublicProfile>(`/public/${slug}`),
    retry: false,
  });
}

/** Blocos ocupados dos barbeiros numa data (sem cache: precisa estar sempre atualizado). */
export function useBusy(tenantId: string | undefined, date: string | null, proIds: string[]) {
  return useQuery({
    queryKey: ['busy', tenantId, date, proIds.join(',')],
    enabled: Boolean(tenantId && date && proIds.length),
    staleTime: 15_000,
    queryFn: () =>
      api<{ busy: Record<string, string[]> }>(
        `/public/t/${tenantId}/busy?date=${date}&pros=${encodeURIComponent(proIds.join(','))}`,
      ).then((r) => r.busy),
  });
}

// ---------- Memória local do cliente (neste aparelho) ----------

const CLIENT_KEY = 'barber:client';
const bookingsKey = (slug: string) => `barber:bookings:${slug}`;

export interface SavedClient {
  name: string;
  phone: string;
}

export interface SavedBooking {
  id: string;
  token: string;
  start: string; // ISO
  label: string;
}

export function loadClient(): SavedClient | null {
  try {
    return JSON.parse(localStorage.getItem(CLIENT_KEY) ?? 'null');
  } catch {
    return null;
  }
}

export function saveClient(c: SavedClient) {
  localStorage.setItem(CLIENT_KEY, JSON.stringify(c));
}

export function loadBookings(slug: string): SavedBooking[] {
  try {
    const all = JSON.parse(localStorage.getItem(bookingsKey(slug)) ?? '[]') as SavedBooking[];
    return all.filter((b) => new Date(b.start).getTime() > Date.now());
  } catch {
    return [];
  }
}

export function saveBooking(slug: string, b: SavedBooking) {
  localStorage.setItem(bookingsKey(slug), JSON.stringify([...loadBookings(slug).filter((x) => x.id !== b.id), b]));
}

export function forgetBooking(slug: string, id: string) {
  localStorage.setItem(bookingsKey(slug), JSON.stringify(loadBookings(slug).filter((x) => x.id !== id)));
}

export const manageLink = (slug: string, id: string, token: string) =>
  `/b/${slug}/agendamento/${id}?token=${encodeURIComponent(token)}`;
