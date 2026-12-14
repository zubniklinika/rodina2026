import { lazy, Suspense, useEffect, useState, Component, type ReactNode } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { db } from './db/db';
import { garbageCollectFiles } from './db/repo';
import { startAutoSync } from './sync/engine';
import { requestPersistence } from './lib/files';
import { useSetting } from './lib/hooks';
import { AppShell } from './layout/AppShell';
import { FileViewerHost } from './components/FileViewer';
import { Banner, Button, FeedbackProvider, useToast } from './ui';
import { onPwaEvent, updateApp } from './pwa';

const Dashboard = lazy(() => import('./features/dashboard/Dashboard'));
const FinancePage = lazy(() => import('./features/finance/FinancePage'));
const AssetsPage = lazy(() => import('./features/assets/AssetsPage'));
const AssetDetail = lazy(() => import('./features/assets/AssetDetail'));
const DocumentsPage = lazy(() => import('./features/documents/DocumentsPage'));
const DocumentDetail = lazy(() => import('./features/documents/DocumentDetail'));
const TravelPage = lazy(() => import('./features/travel/TravelPage'));
const TripDetail = lazy(() => import('./features/travel/TripDetail'));
const MembersPage = lazy(() => import('./features/members/MembersPage'));
const MemberDetail = lazy(() => import('./features/members/MemberDetail'));
const ReceiptsPage = lazy(() => import('./features/receipts/ReceiptsPage'));
const ReceiptDetail = lazy(() => import('./features/receipts/ReceiptDetail'));
const InboxPage = lazy(() => import('./features/inbox/InboxPage'));
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'));

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-lg p-6 pt-16 text-center">
        <h1 className="text-[22px] font-semibold">Něco se pokazilo</h1>
        <p className="mt-2 text-secondary">Vaše data jsou v bezpečí – chyba nastala jen při zobrazení.</p>
        <pre className="mt-4 overflow-auto rounded-[10px] bg-fill p-3 text-left text-[12px]">{this.state.error.message}</pre>
        <div className="mt-4 flex justify-center gap-2">
          <Button onClick={() => { this.setState({ error: null }); window.location.hash = '#/'; }}>Na přehled</Button>
          <Button variant="primary" onClick={() => window.location.reload()}>Načíst znovu</Button>
        </div>
      </div>
    );
  }
}

function ThemeSync() {
  const [theme] = useSetting<'system' | 'light' | 'dark'>('theme', 'system');
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', theme);
    const bg = getComputedStyle(root).getPropertyValue('--ds-bg').trim();
    document.querySelectorAll('meta[name=theme-color]').forEach((m) => m.setAttribute('content', bg || '#f2f2f7'));
  }, [theme]);
  return null;
}

function PwaStatus() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [offline, setOffline] = useState(typeof navigator !== 'undefined' && !navigator.onLine);
  const toast = useToast();
  useEffect(() => onPwaEvent((e) => {
    if (e === 'need-refresh') setNeedRefresh(true);
    if (e === 'offline-ready') toast.show('Aplikace je připravena pro offline použití', 'info');
  }), [toast]);
  useEffect(() => {
    const on = () => setOffline(false), off = () => setOffline(true);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  if (!needRefresh && !offline) return null;
  return (
    <div className="mb-4 space-y-2">
      {needRefresh && <Banner action={<Button size="sm" variant="primary" onClick={() => updateApp()}>Aktualizovat</Button>}>Je k dispozici nová verze aplikace. Data zůstanou zachována.</Banner>}
      {offline && <Banner tone="info">Jste offline – vše funguje, data se ukládají do zařízení.</Banner>}
    </div>
  );
}

function DbGuard({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'loading' | 'ok' | { error: string }>('loading');
  useEffect(() => {
    db.open()
      .then(() => { setState('ok'); void startAutoSync(); })
      .catch((e: Error) => setState({ error: e.name === 'VersionError' ? 'Databáze pochází z novější verze aplikace. Aktualizujte aplikaci (obnovte stránku).' : e.message }));
    // Údržba na pozadí: úklid nepoužívaných souborů a žádost o trvalé úložiště.
    const t = setTimeout(() => { garbageCollectFiles().catch(() => {}); requestPersistence(); }, 3000);
    db.on('blocked', () => setState({ error: 'Aplikace je otevřena v jiném okně se starší verzí. Zavřete ostatní okna.' }));
    return () => clearTimeout(t);
  }, []);
  if (state === 'loading') return null;
  if (state !== 'ok') return <div className="mx-auto max-w-lg p-6 pt-16"><Banner tone="danger"><b>Databázi nelze otevřít.</b><br />{state.error}</Banner></div>;
  return <>{children}</>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <FeedbackProvider>
        <DbGuard>
          <ThemeSync />
          <FileViewerHost />
          <HashRouter>
            <AppShell>
              <PwaStatus />
              <ErrorBoundary>
                <Suspense fallback={<div className="py-20" />}>
                  <Routes>
                    <Route path="/" element={<Dashboard />} />
                    <Route path="/finance" element={<FinancePage />} />
                    <Route path="/finance/:tab" element={<FinancePage />} />
                    <Route path="/majetek" element={<AssetsPage />} />
                    <Route path="/majetek/:id" element={<AssetDetail />} />
                    <Route path="/dokumenty" element={<DocumentsPage />} />
                    <Route path="/dokumenty/:id" element={<DocumentDetail />} />
                    <Route path="/uctenky" element={<ReceiptsPage />} />
                    <Route path="/uctenky/:id" element={<ReceiptDetail />} />
                    <Route path="/cestovani" element={<TravelPage />} />
                    <Route path="/cestovani/:id" element={<TripDetail />} />
                    <Route path="/clenove" element={<MembersPage />} />
                    <Route path="/clenove/:id" element={<MemberDetail />} />
                    <Route path="/prijem" element={<InboxPage />} />
                    <Route path="/nastaveni" element={<SettingsPage />} />
                    <Route path="/nastaveni/:section" element={<SettingsPage />} />
                    <Route path="*" element={<Dashboard />} />
                  </Routes>
                </Suspense>
              </ErrorBoundary>
            </AppShell>
          </HashRouter>
        </DbGuard>
      </FeedbackProvider>
    </ErrorBoundary>
  );
}
