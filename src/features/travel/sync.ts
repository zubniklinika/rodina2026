/** Dopočet trasy, poplatků a přípravy po uložení cesty. */
import { useSyncExternalStore } from 'react';
import { db } from '../../db/db';
import { updateRecord } from '../../db/repo';
import type { Member, Trip, TripPlace } from '../../db/types';
import { routeByCar } from './geo';
import { buildChecklist } from './prep';
import { computeTolls, mergeTolls } from './tolls';

const pending = new Set<string>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export function useTripSyncing(id: string) {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => pending.has(id));
}

const pt = (p?: TripPlace) => (p ? `${p.lat.toFixed(3)},${p.lon.toFixed(3)}` : '');
export function routeSig(t: Pick<Trip, 'origin' | 'place' | 'startDate' | 'endDate'>) {
  return [pt(t.origin), pt(t.place), t.startDate, t.endDate].join('|');
}

export async function syncTrip(id: string, opts: { force?: boolean } = {}) {
  if (pending.has(id)) return;
  pending.add(id); emit();
  try {
    const t = await db.trips.get(id);
    if (!t) return;
    const members = (await db.members.bulkGet(t.memberIds)).filter(Boolean) as Member[];
    let route = t.route;
    let tolls = t.tolls ?? [];
    if (t.transportMode === 'car' && t.place && t.origin) {
      const sig = routeSig(t);
      if (opts.force || !route || route.sig !== sig) {
        const r = await routeByCar(t.origin, t.place);
        route = { km: r.km, hours: r.hours, source: r.source, countries: r.countries, line: r.line, sig, computedAt: new Date().toISOString() };
        tolls = mergeTolls(computeTolls(route, { startDate: t.startDate, endDate: t.endDate, destCode: t.place.countryCode, homeCode: t.origin.countryCode }), t.tolls);
      }
    } else {
      route = undefined;
      tolls = tolls.filter((x) => x.kind === 'manual');
    }
    // znovu načíst – uživatel mohl mezitím odškrtávat
    const fresh = await db.trips.get(id);
    if (!fresh) return;
    const checklist = buildChecklist({ ...fresh, checklist: fresh.checklist }, members, tolls);
    await updateRecord<Trip>('trips', id, { route, tolls, checklist });
  } finally {
    pending.delete(id); emit();
  }
}
