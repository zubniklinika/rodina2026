import type { FuelType, Trip, TripCar } from '../../db/types';

/** Výchozí auto (poslední použitá spotřeba a cena) – ukládá se jen v zařízení. */
export const CAR_KEY = 'travel.car';

/** Orientační ceny v Kč za litr / kWh – uživatel je u cesty upraví. */
export const FUELS: Record<FuelType, { label: string; unit: 'l' | 'kWh'; price: number }> = {
  petrol: { label: 'Benzín', unit: 'l', price: 36 },
  diesel: { label: 'Nafta', unit: 'l', price: 35 },
  lpg: { label: 'LPG', unit: 'l', price: 17 },
  electric: { label: 'Elektřina', unit: 'kWh', price: 7 },
};

export const DEFAULT_CAR: TripCar = { fuel: 'petrol', price: FUELS.petrol.price };

/** Spotřeba a cena paliva na cestu tam i zpět; null, když chybí trasa nebo spotřeba. */
export function fuelEstimate(t: Pick<Trip, 'transportMode' | 'route' | 'car'>): { km: number; amount: number; cost: number; unit: 'l' | 'kWh' } | null {
  const c = t.car;
  if (t.transportMode !== 'car' || !t.route || !c?.consumption || c.consumption <= 0) return null;
  const km = t.route.km * 2;
  const amount = (km * c.consumption) / 100;
  const price = c.price ?? FUELS[c.fuel].price;
  return { km, amount, cost: Math.round(amount * price), unit: FUELS[c.fuel].unit };
}

export const fuelCost = (t: Pick<Trip, 'transportMode' | 'route' | 'car'>) => fuelEstimate(t)?.cost ?? 0;

/** „6,5“ → 6.5; prázdné nebo nesmysl → undefined. */
export function parseDecimal(s: string): number | undefined {
  const n = Number(s.replace(/\s/g, '').replace(',', '.'));
  return s.trim() && Number.isFinite(n) && n >= 0 ? n : undefined;
}
