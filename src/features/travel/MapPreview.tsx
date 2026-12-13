import { ExternalLink, Navigation } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import type { TripPlace } from '../../db/types';
import { appleDirectionsUrl, appleMapsUrl } from './geo';

const TILE = 256;
const project = (lat: number, lon: number, z: number) => {
  const s = TILE * 2 ** z;
  const x = ((lon + 180) / 360) * s;
  const r = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * s;
  return [x, y] as const;
};

/**
 * Náhled mapy (podklad © OpenStreetMap) s trasou; klepnutím se otevřou Apple Mapy.
 * Dlaždice se načítají jen při zobrazení.
 */
export function MapPreview({ place, origin, line, height = 200, showRoute }: { place: TripPlace; origin?: TripPlace; line?: [number, number][]; height?: number; showRoute?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el); setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const pts: [number, number][] = showRoute && origin ? (line?.length ? line : [[origin.lat, origin.lon], [place.lat, place.lon]]) : [[place.lat, place.lon]];
  let z = 11;
  if (pts.length > 1) {
    for (z = 12; z > 2; z--) {
      const p = pts.map(([la, lo]) => project(la, lo, z));
      const dx = Math.max(...p.map((q) => q[0])) - Math.min(...p.map((q) => q[0]));
      const dy = Math.max(...p.map((q) => q[1])) - Math.min(...p.map((q) => q[1]));
      if (dx < w - 48 && dy < height - 48) break;
    }
  }
  const proj = pts.map(([la, lo]) => project(la, lo, z));
  const cx = (Math.min(...proj.map((q) => q[0])) + Math.max(...proj.map((q) => q[0]))) / 2;
  const cy = (Math.min(...proj.map((q) => q[1])) + Math.max(...proj.map((q) => q[1]))) / 2;
  const left = cx - w / 2, top = cy - height / 2;
  const n = 2 ** z;
  const tiles: { x: number; y: number; key: string }[] = [];
  if (w > 0) {
    for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + w) / TILE); tx++)
      for (let ty = Math.max(0, Math.floor(top / TILE)); ty <= Math.min(n - 1, Math.floor((top + height) / TILE)); ty++)
        tiles.push({ x: tx, y: ty, key: `${z}/${((tx % n) + n) % n}/${ty}` });
  }
  const [px, py] = project(place.lat, place.lon, z);
  const o = origin ? project(origin.lat, origin.lon, z) : null;
  const href = showRoute && origin ? appleDirectionsUrl(origin, place) : appleMapsUrl(place);

  return (
    <div className="overflow-hidden rounded-card bg-surface shadow-card">
      <a href={href} target="_blank" rel="noopener noreferrer" aria-label="Otevřít v Apple Mapách" className="relative block overflow-hidden bg-fill" style={{ height }} ref={ref as never}>
        {tiles.map((t) => (
          <img key={t.key + t.x} src={`https://tile.openstreetmap.org/${t.key}.png`} alt="" loading="lazy" draggable={false} referrerPolicy="strict-origin-when-cross-origin"
            className="absolute max-w-none select-none" style={{ left: t.x * TILE - left, top: t.y * TILE - top, width: TILE, height: TILE }} />
        ))}
        {w > 0 && (
          <svg className="pointer-events-none absolute inset-0" width={w} height={height}>
            {showRoute && proj.length > 1 && (
              <polyline points={proj.map(([x, y]) => `${x - left},${y - top}`).join(' ')} fill="none" stroke="#007aff" strokeWidth={4} strokeLinejoin="round" strokeLinecap="round"
                strokeDasharray={line?.length ? undefined : '8 6'} opacity={0.9} />
            )}
            {showRoute && o && <circle cx={o[0] - left} cy={o[1] - top} r={6} fill="#fff" stroke="#007aff" strokeWidth={3} />}
            <g transform={`translate(${px - left},${py - top})`}>
              <path d="M0 0 C -4 -10 -12 -14 -12 -22 A 12 12 0 1 1 12 -22 C 12 -14 4 -10 0 0 Z" fill="#ff3b30" stroke="#fff" strokeWidth={2} />
              <circle cx={0} cy={-22} r={4.5} fill="#fff" />
            </g>
          </svg>
        )}
        <span className="absolute bottom-1 right-1 rounded bg-white/80 px-1 text-[10px] text-black/70">© OpenStreetMap</span>
      </a>
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-[14px]">
        <a href={appleMapsUrl(place)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 font-medium text-accent"><ExternalLink size={15} />Otevřít v Apple Mapách</a>
        <a href={appleDirectionsUrl(origin, place)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 font-medium text-accent"><Navigation size={15} />Navigovat</a>
      </div>
    </div>
  );
}
