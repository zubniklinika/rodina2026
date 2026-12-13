import { Home, Loader2, MapPin } from 'lucide-react';
import { useState } from 'react';
import type { TripPlace } from '../../db/types';
import { useSetting } from '../../lib/hooks';
import { Banner, Button, Field, Group, Input, useToast } from '../../ui';
import { geocodeAddress, HOME_KEY, PRAGUE } from './geo';
import { MapPreview } from './MapPreview';

/** Nastavení domova – výchozí bod cest autem. Ukládá se jen v zařízení (a v záloze). */
export function HomeSetting() {
  const [home, setHome] = useSetting<TripPlace | null>(HOME_KEY, null);
  const [address, setAddress] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const value = address ?? home?.address ?? '';

  const save = async () => {
    if (!value.trim()) return;
    setBusy(true); setError('');
    try {
      const place = await geocodeAddress(value);
      if (!place) { setError('Adresu se nepodařilo najít. Zkuste ji napsat jinak, např. „Ulice 12, Praha“.'); return; }
      await setHome(place); setAddress(null);
      toast.show('Domov uložen');
    } catch {
      // bez internetu: uložit adresu s polohou Prahy, poloha se upřesní později
      await setHome({ ...PRAGUE, name: 'Domov', address: value.trim() }); setAddress(null);
      setError('Bez internetu nelze najít přesnou polohu – zatím se použije Praha. Uložte znovu, až budete online.');
    } finally { setBusy(false); }
  };

  return (
    <>
      <Group title="Domov – výchozí bod cest" footer="Adresa se ukládá jen v tomto zařízení a v zálohách. Pro nalezení polohy se jednorázově pošle do vyhledávače OpenStreetMap.">
        <div className="space-y-3 p-4">
          <Field label="Adresa domova">
            <Input value={value} onChange={(e) => setAddress(e.target.value)} placeholder="Ulice a číslo, město" autoComplete="street-address" />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={save} disabled={busy || !value.trim() || (address === null && !!home)} icon={busy ? <Loader2 size={15} className="animate-spin" /> : <MapPin size={15} />}>
              {busy ? 'Hledám polohu…' : 'Uložit a najít polohu'}
            </Button>
            {home && <Button size="sm" variant="plain" onClick={() => { void setHome(null); setAddress(''); }}>Odebrat</Button>}
          </div>
          {error && <Banner tone="warning">{error}</Banner>}
        </div>
      </Group>
      {home && (
        <div className="mb-6">
          <p className="mb-1 flex items-center gap-1.5 px-1 text-[13px] font-medium text-secondary"><Home size={14} />{home.address}</p>
          <MapPreview place={home} height={160} />
        </div>
      )}
    </>
  );
}
