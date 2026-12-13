import { useCallback, useEffect, useState } from 'react';
import type { TripPlace } from '../../db/types';
import { cachedWeather, loadWeather, type WeatherResult } from './weather';

/** Počasí pro cestu; s `auto` se načte samo (jen online), jinak až po `load()`. */
export function useWeather(place: TripPlace | undefined, start: string, end: string, auto = false) {
  const [data, setData] = useState<WeatherResult | null>(() => (place ? cachedWeather(place, start, end) : null));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (force = false) => {
    if (!place) return;
    setLoading(true); setError('');
    try { setData(await loadWeather(place, start, end, force)); }
    catch (e) { setError(e instanceof Error && e.name !== 'TypeError' ? e.message : 'Počasí se nepodařilo načíst. Jste připojeni k internetu?'); }
    finally { setLoading(false); }
  }, [place, start, end]);

  useEffect(() => {
    if (!place) { setData(null); return; }
    const c = cachedWeather(place, start, end);
    setData(c);
    if (!c && auto && navigator.onLine) void load();
  }, [place?.lat, place?.lon, start, end, auto]); // eslint-disable-line react-hooks/exhaustive-deps

  return { data, loading, error, load };
}
