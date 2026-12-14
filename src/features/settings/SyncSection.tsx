import { useState } from 'react';
import { dateTime } from '../../lib/format';
import { connect, connectWithCode, disconnect, syncNow, useSyncStatus } from '../../sync/engine';
import { Banner, Button, Field, Group, Input, KV, useConfirm, useToast } from '../../ui';

export function SyncSection() {
  const st = useSyncStatus();
  if (st.phase === 'loading') return null;
  return st.phase === 'off' ? <ConnectForm /> : <Connected />;
}

function Connected() {
  const st = useSyncStatus();
  const confirm = useConfirm();
  const toast = useToast();
  const state = st.phase === 'syncing' ? 'Probíhá…' : st.phase === 'error' ? 'Chyba' : 'Zapnuto';
  return (
    <>
      <Group title="Šifrovaná synchronizace">
        <KV label="Rodinný účet">{st.email}</KV>
        <KV label="Stav">{state}</KV>
        <KV label="Naposledy">{st.lastAt ? dateTime(st.lastAt) : '—'}</KV>
        {st.detail && <p className="px-4 py-2 text-[14px] text-secondary">{st.detail}</p>}
        <div className="px-4 py-3">
          <Button block onClick={() => void syncNow()} disabled={st.phase === 'syncing'}>{st.phase === 'syncing' ? 'Synchronizuji…' : 'Synchronizovat nyní'}</Button>
        </div>
      </Group>
      {st.phase === 'error' && st.message && <Banner tone="warning">{st.message}</Banner>}
      <Banner tone="info">
        Změny se odesílají automaticky pár sekund po úpravě a při každém otevření aplikace.
      </Banner>
      <Group className="mt-6" footer="Data v tomto zařízení i v cloudu zůstanou zachována.">
        <div className="px-4 py-3">
          <Button variant="tinted" block onClick={async () => {
            if (!(await confirm({ title: 'Odpojit toto zařízení?', message: 'Synchronizace se v tomto zařízení vypne. Data zůstanou v zařízení i v cloudu.', confirmLabel: 'Odpojit' }))) return;
            await disconnect();
            toast.show('Zařízení odpojeno');
          }}>Odpojit toto zařízení</Button>
        </div>
      </Group>
    </>
  );
}

function ConnectForm() {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();

  const submit = async () => {
    setErr(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('Zadejte platný e-mail');
    setBusy(true);
    try {
      await connect(email, pw, false);
      toast.show('Přihlášeno, data se synchronizují');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PairCard />
      <Group title="Jiný účet (e-mail a heslo)" className="mt-6">
        <div className="space-y-3 px-4 py-3">
          <Field label="E-mail">
            <Input type="email" autoComplete="username" inputMode="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Heslo">
            <Input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          </Field>
          {err && <Banner tone="warning">{err}</Banner>}
          <Button variant="tinted" block onClick={submit} disabled={busy}>{busy ? 'Připojuji…' : 'Přihlásit'}</Button>
        </div>
      </Group>
      <p className="px-4 text-[13px] text-secondary">
        Nejde o iCloud – data se ukládají šifrovaně ve službě Supabase (EU, Frankfurt). Pravidelné zálohy doporučujeme dál.
      </p>
    </>
  );
}

/** Propojení zařízení jedním kódem – stačí vložit kód a klepnout. */
export function PairCard({ compact = false }: { compact?: boolean }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  const submit = async () => {
    setErr(null);
    setBusy(true);
    try {
      await connectWithCode(code);
      toast.show('Propojeno – data se slučují s ostatními zařízeními');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Group title={compact ? undefined : 'Propojit s ostatními zařízeními'}>
      <div className="space-y-3 px-4 py-3">
        <div>
          <p className="text-[17px] font-semibold">Propojit iPad a iPhone</p>
          <p className="mt-0.5 text-[14px] text-secondary">
            Vložte kód rodiny a klepněte na Propojit. Data se sloučí – nic se nepřepíše ani nesmaže. Vše se šifruje přímo v zařízení.
          </p>
        </div>
        <Input aria-label="Kód rodiny" placeholder="Kód rodiny" autoCapitalize="characters" autoCorrect="off" spellCheck={false}
          value={code} onChange={(e) => setCode(e.target.value)} className="font-mono" />
        {err && <Banner tone="warning">{err}</Banner>}
        <Button block onClick={submit} disabled={busy || !code.trim()}>{busy ? 'Propojuji…' : 'Propojit'}</Button>
      </div>
    </Group>
  );
}
