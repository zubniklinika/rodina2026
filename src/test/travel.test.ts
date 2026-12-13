import { describe, expect, it } from 'vitest';
import { appleDirectionsUrl, countriesAlong, presetSuggestions, PRESETS, straightLine, PRAGUE } from '../features/travel/geo';
import { cheapestVignette, computeTolls, mergeTolls, tollsTotal, VIGNETTES } from '../features/travel/tolls';
import { buildChecklist, docKindOf, travelDocNeeds } from '../features/travel/prep';
import { summarize } from '../features/travel/weather';
import { fuelEstimate, parseDecimal } from '../features/travel/fuel';
import { ageLabel, memberDocGaps } from '../features/members/docCheck';
import type { DocumentRecord, Member } from '../db/types';

const place = (name: string) => PRESETS.find((p) => p.name.startsWith(name))!;
const member = (id: string, birthDate: string, role = ''): Member => ({ id, firstName: id, lastName: 'Novák', birthDate, role, color: '#000', attachments: [], createdAt: '', updatedAt: '', archived: 0 });
const doc = (id: string, title: string, memberId: string, expiryDate?: string): DocumentRecord => ({ id, title, memberIds: [memberId], expiryDate, attachments: [], createdAt: '', updatedAt: '', archived: 0 });

describe('průjezdné země', () => {
  it('Praha → Makarska vede přes Rakousko a Slovinsko', async () => {
    const c = await countriesAlong(straightLine(PRAGUE, place('Makarska')), 1.25);
    expect(c.map((x) => x.code)).toEqual(['CZ', 'AT', 'SI', 'HR']);
    expect(c.reduce((s, x) => s + x.km, 0)).toBeGreaterThan(850);
  });
  it('Praha → Schladming jen Česko a Rakousko', async () => {
    const c = await countriesAlong(straightLine(PRAGUE, place('Schladming')));
    expect(c.map((x) => x.code)).toEqual(['CZ', 'AT']);
  });
  it('našeptávání bez internetu', () => {
    expect(presetSuggestions('mak')[0].name).toBe('Makarska');
    expect(presetSuggestions('', 'ski').every((p) => p.kinds?.includes('ski'))).toBe(true);
    expect(presetSuggestions('chorv').some((p) => p.countryCode === 'HR')).toBe(true);
  });
});

describe('dálniční poplatky', () => {
  it('nejlevnější známka', () => {
    expect(cheapestVignette(VIGNETTES.AT, 7, true)).toMatchObject({ price: 12.8, label: '10denní' });
    expect(cheapestVignette(VIGNETTES.AT, 14, true).label).toBe('2× 1denní (tam a zpět)');
    expect(cheapestVignette(VIGNETTES.AT, 14, false).label).toBe('2měsíční');
    expect(cheapestVignette(VIGNETTES.CH, 7, true).label).toBe('roční');
  });
  it('trasa do Chorvatska', () => {
    const tolls = computeTolls({ source: 'estimate', countries: [{ code: 'CZ', km: 170 }, { code: 'AT', km: 330 }, { code: 'SI', km: 150 }, { code: 'HR', km: 420 }] },
      { startDate: '2027-07-10', endDate: '2027-07-17', destCode: 'HR', homeCode: 'CZ' });
    expect(tolls.map((t) => t.key)).toEqual(['vignette:CZ', 'vignette:AT', 'vignette:SI', 'distance:HR']);
    expect(tolls[0].included).toBe(false); // česká – pravděpodobně roční
    const hr = tolls.find((t) => t.key === 'distance:HR')!;
    expect(hr.amount).toBeGreaterThan(1000);
    expect(hr.amount).toBeLessThan(1700);
    expect(tollsTotal(tolls)).toBe(tolls.filter((t) => t.included).reduce((s, t) => s + t.amount, 0));
  });
  it('úsekové mýto podle skutečné trasy', () => {
    const tolls = computeTolls({ source: 'route', countries: [{ code: 'AT', km: 300 }, { code: 'IT', km: 200 }], line: [[47.5, 12.2], [47.188, 11.405], [46.9, 11.4]] },
      { startDate: '2027-02-01', endDate: '2027-02-07', destCode: 'IT' });
    expect(tolls.some((t) => t.key === 'section:A13')).toBe(true);
  });
  it('přepočet zachová ruční volby', () => {
    const a = computeTolls({ source: 'estimate', countries: [{ code: 'AT', km: 100 }] }, { startDate: '2027-02-01', endDate: '2027-02-07' });
    const old = [{ ...a[0], included: false }, { id: 'm', key: 'manual:1', kind: 'manual' as const, title: 'Trajekt', amount: 900, included: true }];
    const merged = mergeTolls(a, old);
    expect(merged[0].included).toBe(false);
    expect(merged.some((t) => t.title === 'Trajekt')).toBe(true);
  });
});

describe('příprava a doklady', () => {
  const dad = member('Petr', '1985-03-01', 'otec');
  const kid = member('Ema', '2016-05-05', 'dcera');
  it('lyže autem s dětmi', () => {
    const list = buildChecklist({ kind: 'ski', transportMode: 'car', place: place('Schladming'), startDate: '2027-02-01' }, [dad, kid],
      [{ id: 'x', key: 'vignette:AT', countryCode: 'AT', kind: 'vignette', title: 'Rakousko – dálniční známka', amount: 300, included: true, url: 'https://shop.asfinag.at' }]);
    const keys = list.map((c) => c.key);
    for (const k of ['a-ski-pass', 'a-car-winter', 'a-ski-school', 'p-car-seats', 'p-ski-boots', 'a-vignette-AT', 'a-insurance-winter']) expect(keys).toContain(k);
    expect(keys).not.toContain('p-sum-swim');
    expect(list.find((c) => c.key === 'a-vignette-AT')?.url).toBe('https://shop.asfinag.at');
  });
  it('změna typu cesty zachová hotové a vlastní položky', () => {
    const first = buildChecklist({ kind: 'ski', transportMode: 'car', startDate: '2027-02-01' }, [dad]);
    first.find((c) => c.key === 'a-ski-pass')!.done = true;
    first.push({ id: 'own', text: 'Vlastní', group: 'pack', done: false });
    const next = buildChecklist({ kind: 'summer', transportMode: 'plane', place: place('Hurghada'), startDate: '2027-07-01', checklist: first }, [dad]);
    const keys = next.map((c) => c.key);
    expect(keys).toContain('a-ski-pass'); // hotové zůstává
    expect(keys).not.toContain('p-ski-boots');
    expect(keys).toContain('a-entry');
    expect(keys).toContain('p-plane-liquids');
    expect(next.some((c) => c.id === 'own')).toBe(true);
  });
  it('doklady v EU a mimo EU', () => {
    expect(docKindOf({ title: 'Cestovní pas – Ema' })).toBe('passport');
    expect(docKindOf({ title: 'Občanský průkaz' })).toBe('id');
    const docs = [doc('op', 'Občanský průkaz – Petr', 'Petr', '2030-01-01'), doc('pas', 'Pas Petr', 'Petr', '2027-09-01'), doc('pasE', 'Cestovní pas', 'Ema', '2026-01-01')];
    const eu = travelDocNeeds({ place: place('Makarska'), startDate: '2027-07-01', endDate: '2027-07-10' }, [dad, kid], docs);
    expect(eu[0]).toMatchObject({ need: 'id', status: 'ok' });
    expect(eu[0].doc?.id).toBe('op');
    expect(eu[1]).toMatchObject({ need: 'passport', child: true, status: 'expired' });
    const egypt = travelDocNeeds({ place: place('Hurghada'), startDate: '2027-07-01', endDate: '2027-07-10' }, [dad], docs);
    expect(egypt[0]).toMatchObject({ need: 'passport', status: 'expiring' });
    const none = travelDocNeeds({ place: place('Antalya'), startDate: '2027-07-01', endDate: '2027-07-10' }, [kid], []);
    expect(none[0].status).toBe('missing');
  });
});

describe('kolo a kite', () => {
  it('návrhy a příprava', () => {
    expect(presetSuggestions('', 'kite').map((p) => p.name)).toContain('Tarifa');
    expect(presetSuggestions('', 'bike').every((p) => p.kinds?.includes('bike'))).toBe(true);
    const bike = buildChecklist({ kind: 'bike', transportMode: 'car', startDate: '2027-05-01' }, []).map((c) => c.key);
    expect(bike).toEqual(expect.arrayContaining(['a-bike-service', 'a-bike-carry', 'p-bike-repair', 'a-insurance-bike']));
    expect(bike).not.toContain('a-insurance');
    const kite = buildChecklist({ kind: 'kite', transportMode: 'plane', place: place('Tarifa'), startDate: '2027-05-01' }, []).map((c) => c.key);
    expect(kite).toEqual(expect.arrayContaining(['a-kite-wind', 'a-kite-plane', 'p-kite-harness', 'a-insurance-kite']));
  });
  it('navigace z domova podle adresy', () => {
    const url = appleDirectionsUrl({ ...PRAGUE, name: 'Domov', address: 'Ulice 1, Praha' }, place('Tarifa'));
    expect(url).toContain('saddr=Ulice%201%2C%20Praha');
  });
});

describe('počasí', () => {
  it('průměr z let', () => {
    const c = summarize({ time: ['2025-07-01', '2025-07-02', '2025-08-01'], temperature_2m_max: [30, 28, 10], temperature_2m_min: [20, 18, 0], precipitation_sum: [0, 4, 0], snowfall_sum: [0, 0, 0], wind_speed_10m_max: [20, 8, 30] }, [['2025-07-01', '2025-07-02']]);
    expect(c).toMatchObject({ tmax: 29, tmin: 19, rainyShare: 0.5, days: 2, wind: 14, windyShare: 0.5 });
  });
});

describe('palivo', () => {
  const route = { km: 500, hours: 5, source: 'route' as const, countries: [], sig: '', computedAt: '' };
  it('počítá cestu tam i zpět', () => {
    const f = fuelEstimate({ transportMode: 'car', route, car: { fuel: 'diesel', consumption: 6, price: 35 } });
    expect(f).toEqual({ km: 1000, amount: 60, cost: 2100, unit: 'l' });
  });
  it('bez spotřeby nebo mimo auto nic', () => {
    expect(fuelEstimate({ transportMode: 'car', route, car: { fuel: 'petrol' } })).toBeNull();
    expect(fuelEstimate({ transportMode: 'plane', route, car: { fuel: 'petrol', consumption: 6 } })).toBeNull();
  });
  it('čte českou čárku', () => {
    expect(parseDecimal('6,5')).toBe(6.5);
    expect(parseDecimal('')).toBeUndefined();
    expect(parseDecimal('abc')).toBeUndefined();
  });
});

describe('osobní doklady člena', () => {
  const base = { createdAt: '', updatedAt: '', archived: 0 as const, attachments: [] as string[] };
  const kid = { ...base, id: 'k', firstName: 'A', lastName: 'B', color: '', birthDate: '2018-05-01' };
  const adult = { ...base, id: 'a', firstName: 'C', lastName: 'D', color: '', birthDate: '1980-05-01' };
  it('dítě nepotřebuje občanku, dospělý ano', () => {
    expect(memberDocGaps(kid, [], '2026-12-13').map((g) => g.key)).toEqual(['passport', 'insurance', 'birth']);
    expect(memberDocGaps(adult, [], '2026-12-13').map((g) => g.key)).toEqual(['id', 'passport', 'insurance', 'birth']);
  });
  it('prošlý, končící a neúplný doklad; cestovní pojištění není kartička', () => {
    const d = (id: string, title: string, extra = {}) => ({ ...base, id, title, memberIds: ['a'], ...extra });
    const g = memberDocGaps(adult, [
      d('1', 'Občanský průkaz', { expiryDate: '2026-01-01', number: '1', attachments: ['f'] }),
      d('2', 'Cestovní pas', { expiryDate: '2027-03-01', number: '1', attachments: ['f'] }),
      d('3', 'Cestovní pojištění'),
      d('4', 'Rodný list', { number: '5', attachments: ['f'] }),
    ], '2026-12-13');
    expect(g.map((x) => `${x.key}:${x.tone}`)).toEqual(['id:expired', 'passport:expiring', 'insurance:missing']);
  });
  it('věk česky', () => {
    expect(ageLabel('2025-01-01')).toMatch(/rok|měsí/);
    expect(ageLabel(undefined)).toBeNull();
  });
});
