import { CloudSun, Loader2, RefreshCw } from 'lucide-react';
import type { Trip, TripPlace } from '../../db/types';
import { date } from '../../lib/format';
import { Button, Card } from '../../ui';
import { KITE_KN, weatherInfo } from './weather';
import { useWeather } from './useWeather';

const t = (n: number) => `${Math.round(n)}°`;

/** Počasí v destinaci v době cesty – načte se samo, když je internet (s mezipamětí). */
export function WeatherCard({ trip, place }: { trip: Pick<Trip, 'startDate' | 'endDate' | 'kind'>; place: TripPlace }) {
  const { data, loading, error, load: reload } = useWeather(place, trip.startDate, trip.endDate, true);
  const load = () => reload(!!data);
  const winter = trip.kind === 'ski' || trip.kind === 'xc';
  const kite = trip.kind === 'kite';

  return (
    <Card>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-semibold"><CloudSun size={18} className="text-accent" />Počasí – {place.name}</p>
        {data && <Button size="sm" variant="plain" icon={<RefreshCw size={14} />} onClick={load} disabled={loading}>Obnovit</Button>}
      </div>
      {!data && (
        <div className="flex flex-col items-start gap-2">
          <p className="text-[14px] text-secondary">Předpověď na dny cesty (až 16 dní dopředu), jinak obvyklé počasí v tomto období podle posledních let.</p>
          <Button size="sm" onClick={load} disabled={loading} icon={loading ? <Loader2 size={15} className="animate-spin" /> : <CloudSun size={15} />}>{loading ? 'Načítám…' : 'Zobrazit počasí'}</Button>
        </div>
      )}
      {error && <p className="mt-2 text-[14px] text-danger" role="alert">{error}</p>}
      {data?.type === 'forecast' && (
        <>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {data.days.map((d) => {
              const w = weatherInfo(d.code);
              return (
                <div key={d.date} className="min-w-[68px] rounded-[12px] bg-fill-2 px-2 py-2 text-center" title={w.label}>
                  <p className="text-[12px] text-secondary">{date(d.date, { weekday: 'short', day: 'numeric', month: 'numeric' })}</p>
                  <p className="my-1 text-[22px]" aria-label={w.label}>{w.icon}</p>
                  <p className="tabular text-[14px] font-semibold">{t(d.tmax)}</p>
                  <p className="tabular text-[12px] text-secondary">{t(d.tmin)}</p>
                  {kite && <p className={'mt-0.5 text-[11px] font-semibold ' + (d.wind >= KITE_KN ? 'text-success' : 'text-tertiary')}>💨 {Math.round(d.wind)} kn</p>}
                  {(winter ? d.snow > 0 : d.precip >= 0.5) && <p className="mt-0.5 text-[11px] text-accent">{winter && d.snow > 0 ? `${d.snow.toFixed(0)} cm` : `${d.precip.toFixed(0)} mm`}</p>}
                </div>
              );
            })}
          </div>
          <p className="mt-1 text-[12px] text-tertiary">{data.partial ? 'Předpověď zatím pokrývá jen začátek cesty. ' : ''}Zdroj: Open-Meteo</p>
        </>
      )}
      {data?.type === 'climate' && (
        <>
          <p className="mb-3 text-[13px] text-secondary">Obvyklé počasí v termínu cesty (průměr {data.climate.years} let)</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div><p className="text-[12px] text-secondary">Přes den</p><p className="tabular text-[20px] font-semibold">{t(data.climate.tmax)}</p></div>
            <div><p className="text-[12px] text-secondary">V noci</p><p className="tabular text-[20px] font-semibold">{t(data.climate.tmin)}</p></div>
            <div><p className="text-[12px] text-secondary">Dny se srážkami</p><p className="tabular text-[20px] font-semibold">{Math.round(data.climate.rainyShare * 100)} %</p></div>
            {kite && <div><p className="text-[12px] text-secondary">Průměrný max. vítr</p><p className="tabular text-[20px] font-semibold">{Math.round(data.climate.wind)} kn</p></div>}
            {kite && <div><p className="text-[12px] text-secondary">Dny s větrem ≥ {KITE_KN} kn</p><p className="tabular text-[20px] font-semibold">{Math.round(data.climate.windyShare * 100)} %</p></div>}
            {winter
              ? <div><p className="text-[12px] text-secondary">Nový sníh za týden</p><p className="tabular text-[20px] font-semibold">{Math.round(data.climate.snowPerDay * 7)} cm</p></div>
              : <div><p className="text-[12px] text-secondary">Srážky za den</p><p className="tabular text-[20px] font-semibold">{data.climate.precipPerDay.toFixed(1)} mm</p></div>}
          </div>
          <p className="mt-2 text-[12px] text-tertiary">Přesná předpověď bude k dispozici 16 dní před odjezdem. Zdroj: Open-Meteo</p>
        </>
      )}
    </Card>
  );
}

/** Kompaktní náhled počasí do seznamu cest. */
export function WeatherStrip({ trip }: { trip: Pick<Trip, 'startDate' | 'endDate' | 'kind' | 'place'> }) {
  const { data, loading, error } = useWeather(trip.place, trip.startDate, trip.endDate, true);
  if (!trip.place) return null;
  const winter = trip.kind === 'ski' || trip.kind === 'xc';
  const kite = trip.kind === 'kite';
  if (!data) {
    return (
      <p className="flex items-center gap-1.5 text-[13px] text-tertiary">
        {loading ? <><Loader2 size={13} className="animate-spin" />Načítám počasí…</> : error ? 'Počasí teď není k dispozici' : <><CloudSun size={14} />Počasí se načte s internetem</>}
      </p>
    );
  }
  if (data.type === 'forecast') {
    return (
      <div>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" aria-label="Předpověď počasí">
          {data.days.map((d) => {
            const w = weatherInfo(d.code);
            return (
              <div key={d.date} className="min-w-[54px] rounded-[10px] bg-fill-2 px-1.5 py-1.5 text-center" title={w.label}>
                <p className="text-[11px] text-secondary">{date(d.date, { weekday: 'short', day: 'numeric' })}</p>
                <p className="text-[18px] leading-tight" aria-label={w.label}>{w.icon}</p>
                <p className="tabular text-[12px]"><span className="font-semibold">{t(d.tmax)}</span> <span className="text-secondary">{t(d.tmin)}</span></p>
                {kite && <p className={'text-[10px] font-semibold ' + (d.wind >= KITE_KN ? 'text-success' : 'text-tertiary')}>{Math.round(d.wind)} kn</p>}
                {winter && d.snow > 0 && <p className="text-[10px] text-accent">{d.snow.toFixed(0)} cm</p>}
              </div>
            );
          })}
        </div>
        {data.partial && <p className="mt-1 text-[11px] text-tertiary">Předpověď zatím jen na začátek cesty</p>}
      </div>
    );
  }
  const c = data.climate;
  return (
    <div className="rounded-[10px] bg-fill-2 px-3 py-2">
      <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-[13px]">
        <span>🌡️ <span className="tabular font-semibold">{t(c.tmax)}</span> <span className="tabular text-secondary">/ {t(c.tmin)}</span></span>
        <span>🌧️ <span className="tabular">{Math.round(c.rainyShare * 100)} %</span> <span className="text-secondary">dní se srážkami</span></span>
        {winter && <span>❄️ <span className="tabular">{Math.round(c.snowPerDay * 7)} cm</span> <span className="text-secondary">sněhu za týden</span></span>}
        {kite && <span>💨 <span className="tabular">{Math.round(c.windyShare * 100)} %</span> <span className="text-secondary">dní s větrem ≥ {KITE_KN} kn</span></span>}
      </p>
      <p className="mt-0.5 text-[11px] text-tertiary">Obvyklé počasí (průměr {c.years} let) – předpověď 16 dní před odjezdem</p>
    </div>
  );
}
