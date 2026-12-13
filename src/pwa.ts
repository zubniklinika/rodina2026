import { registerSW } from 'virtual:pwa-register';

type PwaEvent = 'need-refresh' | 'offline-ready';
const listeners = new Set<(e: PwaEvent) => void>();
let pending: PwaEvent[] = [];
let update: ((reload?: boolean) => Promise<void>) | null = null;

function emit(e: PwaEvent) {
  if (!listeners.size) pending.push(e);
  listeners.forEach((l) => l(e));
}

export function onPwaEvent(fn: (e: PwaEvent) => void) {
  listeners.add(fn);
  pending.forEach(fn);
  pending = [];
  return () => { listeners.delete(fn); };
}

export function updateApp() {
  return update?.(true);
}

export function initPwa() {
  if (!('serviceWorker' in navigator)) return;
  update = registerSW({
    immediate: true,
    onNeedRefresh: () => emit('need-refresh'),
    onOfflineReady: () => emit('offline-ready'),
    onRegisteredSW(_url, reg) {
      // kontrola aktualizací každou hodinu
      if (reg) setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    },
  });
}
