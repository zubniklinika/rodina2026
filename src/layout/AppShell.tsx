import { clsx } from 'clsx';
import { useLiveQuery } from 'dexie-react-hooks';
import { MoreHorizontal } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { db } from '../db/db';
import { useSetting } from '../lib/hooks';
import { Row, Sheet, IconTile } from '../ui';
import { MOBILE_PRIMARY, NAV, SETTINGS_NAV, type NavItem } from './nav';
import { GlobalSearchButton } from '../features/search/GlobalSearch';

export function useNavLabels() {
  const [names] = useSetting<Record<string, string>>('sectionNames', {});
  return (item: NavItem, short = false) => names[item.key]?.trim() || (short ? item.short ?? item.label : item.label);
}

function isActive(path: string, pathname: string) {
  return path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(path + '/');
}

export function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const label = useNavLabels();
  const [more, setMore] = useState(false);
  const inboxCount = useLiveQuery(() => db.inbox.where('status').equals('new').filter((i) => !i.archived).count(), []) ?? 0;

  useEffect(() => { window.scrollTo(0, 0); setMore(false); }, [pathname]);

  const badge = (key: string) => (key === 'inbox' && inboxCount > 0 ? inboxCount : null);
  const primary = NAV.filter((n) => MOBILE_PRIMARY.includes(n.key));
  const secondary = [...NAV.filter((n) => !MOBILE_PRIMARY.includes(n.key)), SETTINGS_NAV];
  const moreActive = secondary.some((n) => isActive(n.path, pathname));

  return (
    <div className="min-h-dvh md:flex">
      {/* Postranní panel – iPad a počítač */}
      <aside className="sticky top-0 hidden h-dvh w-[240px] shrink-0 flex-col border-r border-separator bg-surface-2/70 px-3 pb-4 pt-5 backdrop-blur md:flex lg:w-[264px]">
        <div className="mb-4 flex items-center gap-2.5 px-2">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-8 w-8" />
          <span className="text-[20px] font-bold tracking-tight">RODINA</span>
        </div>
        <GlobalSearchButton className="mb-3" />
        <nav className="flex-1 space-y-0.5 overflow-y-auto" aria-label="Hlavní navigace">
          {NAV.map((n) => <SideLink key={n.key} item={n} label={label(n)} badge={badge(n.key)} />)}
        </nav>
        <div className="border-t border-separator pt-2">
          <SideLink item={SETTINGS_NAV} label={SETTINGS_NAV.label} />
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-[1180px] px-4 pb-28 pt-[max(env(safe-area-inset-top),12px)] sm:px-6 md:pb-12 lg:px-10">
          {children}
        </div>
      </main>

      {/* Spodní lišta – iPhone */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-separator bg-surface/85 backdrop-blur-xl safe-bottom md:hidden" aria-label="Hlavní navigace">
        <div className="grid grid-cols-5">
          {primary.map((n) => (
            <NavLink key={n.key} to={n.path} end={n.path === '/'}
              className={({ isActive: a }) => clsx('relative flex flex-col items-center gap-0.5 pb-1 pt-2 text-[10px] font-medium', a ? 'text-accent' : 'text-secondary')}>
              <n.icon size={24} strokeWidth={1.8} />
              <span className="max-w-full truncate px-1">{label(n, true)}</span>
              {badge(n.key) && <span className="absolute left-1/2 top-1 ml-2 min-w-[18px] rounded-full bg-danger px-1 text-center text-[11px] leading-[18px] text-white">{badge(n.key)}</span>}
            </NavLink>
          ))}
          <button type="button" onClick={() => setMore(true)} className={clsx('flex flex-col items-center gap-0.5 pb-1 pt-2 text-[10px] font-medium', moreActive ? 'text-accent' : 'text-secondary')}>
            <MoreHorizontal size={24} strokeWidth={1.8} />
            <span>Více</span>
          </button>
        </div>
      </nav>

      <Sheet open={more} onClose={() => setMore(false)} title="Další sekce" size="sm">
        <GlobalSearchButton className="mb-4" onOpen={() => setMore(false)} />
        <div className="overflow-hidden rounded-card bg-surface shadow-card [&>*+*]:border-t [&>*+*]:border-separator">
          {secondary.map((n) => (
            <Row key={n.key} to={n.path} title={label(n)} icon={<IconTile color={n.color}><n.icon size={17} /></IconTile>} />
          ))}
        </div>
      </Sheet>
    </div>
  );
}

function SideLink({ item, label, badge }: { item: NavItem; label: string; badge?: number | null }) {
  const { pathname } = useLocation();
  const active = isActive(item.path, pathname);
  return (
    <NavLink to={item.path} end={item.path === '/'}
      className={clsx('flex h-10 items-center gap-3 rounded-[10px] px-2 text-[15px] transition', active ? 'bg-accent text-white' : 'text-label hover:bg-fill-2')}>
      <span className={clsx('flex h-7 w-7 items-center justify-center rounded-[7px]', active ? 'bg-white/20' : '')} style={active ? undefined : { color: item.color }}>
        <item.icon size={18} strokeWidth={2} />
      </span>
      <span className="flex-1 truncate">{label}</span>
      {badge ? <span className={clsx('rounded-full px-2 text-[12px] font-semibold', active ? 'bg-white/25' : 'bg-fill text-secondary')}>{badge}</span> : null}
    </NavLink>
  );
}
