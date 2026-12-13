import { BedDouble, Bus, Car, FileText, Plane, ShieldCheck, Ticket, TrainFront, type LucideIcon } from 'lucide-react';
import type { BookingType, Trip } from '../../db/types';
import { todayStr } from '../../lib/id';
import { fuelCost } from './fuel';
import { tollsTotal } from './tolls';

export const BOOKING_TYPES: Record<BookingType, { label: string; plural: string; icon: LucideIcon; color: string }> = {
  flight: { label: 'Letenka', plural: 'Letenky', icon: Plane, color: '#007aff' },
  train: { label: 'Jízdenka – vlak', plural: 'Vlaky', icon: TrainFront, color: '#5856d6' },
  bus: { label: 'Jízdenka – autobus', plural: 'Autobusy', icon: Bus, color: '#30b0c7' },
  hotel: { label: 'Ubytování', plural: 'Ubytování', icon: BedDouble, color: '#ff9500' },
  car: { label: 'Pronájem auta', plural: 'Auta', icon: Car, color: '#34c759' },
  ticket: { label: 'Vstupenka', plural: 'Vstupenky', icon: Ticket, color: '#ff2d55' },
  insurance: { label: 'Cestovní pojištění', plural: 'Pojištění', icon: ShieldCheck, color: '#af52de' },
  other: { label: 'Ostatní', plural: 'Ostatní', icon: FileText, color: '#8e8e93' },
};

export type TripPhase = 'current' | 'upcoming' | 'past';
export function tripPhase(t: Pick<Trip, 'startDate' | 'endDate'>, today = todayStr()): TripPhase {
  if (t.endDate < today) return 'past';
  if (t.startDate > today) return 'upcoming';
  return 'current';
}

export function tripCost(t: Trip) {
  return t.bookings.reduce((s, b) => s + (b.cost ?? 0), 0) + t.expenses.reduce((s, e) => s + e.amount, 0) + (t.transportMode === 'car' ? tollsTotal(t.tolls) + fuelCost(t) : 0);
}

export function tripDays(t: Pick<Trip, 'startDate' | 'endDate'>) {
  const a = new Date(t.startDate), b = new Date(t.endDate);
  return Math.max(1, Math.round((b.getTime() - a.getTime()) / 86400000) + 1);
}
