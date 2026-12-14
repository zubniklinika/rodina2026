import { useState } from 'react';
import { dateTime } from '../../lib/format';
import { connect, disconnect, syncNow, useSyncStatus } from '../../sync/engine';
import { Banner, Button, Field, Group, Input, KV, Segmented, Toggle, useConfirm, useToast } from '../../ui';

export function SyncSection() {
  const st = useSyncStatus();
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
        Změny se odesílají automaticky pár sekund po úpravě a při každém otevření aplikace. Na dalším zařízení
        (iPhone, iPad) otevřete Nastavení → Synchronizace a přihlaste se stejným e-mailem a heslem.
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
  const [mode, setMode] = useState<'login' | 'create'>('login');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();

  const submit = async () => {
    setErr(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('Zadejte platný e-mail');
    if (pw.length < 10) return setErr('Heslo musí mít alespoň 10 znaků');
    if (mode === 'create' && pw !== pw2) return setErr('Hesla se neshodují');
    if (mode === 'create' && !ack) return setErr('Potvrďte, že si heslo bezpečně uložíte');
    setBusy(true);
    try {
      await connect(email, pw, mode === 'create');
      toast.show(mode === 'create' ? 'Rodinný účet vytvořen, data se synchronizují' : 'Přihlášeno, data se synchronizují');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Banner tone="info">
        Synchronizace přenáší data mezi vašimi zařízeními (iPad, iPhone) přes internet. Vše se <b>šifruje přímo v zařízení</b> vaším
        heslem – na server odchází jen nečitelná data a heslo nikdy neopustí zařízení. Stávající data se jen sloučí, nic se nepřepíše.
      </Banner>
      <div className="px-1 pb-3 pt-3">
        <Segmented className="w-full" value={mode} onChange={(v) => { setMode(v); setErr(null); }}
          options={[{ value: 'login', label: 'Mám účet' }, { value: 'create', label: 'Nový rodinný účet' }]} />
      </div>
      <Group title={mode === 'create' ? 'Vytvořit rodinný účet' : 'Přihlásit toto zařízení'}>
        <div className="space-y-3 px-4 py-3">
          <Field label="E-mail">
            <Input type="email" autoComplete="username" inputMode="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Heslo" hint={mode === 'create' ? 'Alespoň 10 znaků. Stejné heslo zadáte na každém zařízení.' : undefined}>
            <Input type="password" autoComplete={mode === 'create' ? 'new-password' : 'current-password'} value={pw} onChange={(e) => setPw(e.target.value)} />
          </Field>
          {mode === 'create' && (
            <>
              <Field label="Heslo znovu">
                <Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
              </Field>
              <Toggle checked={ack} onChange={setAck} label="Heslo si bezpečně uložím"
                description="Zapomenuté heslo nelze obnovit – data v cloudu by nešla rozšifrovat. Data v zařízeních zůstanou." />
            </>
          )}
          {err && <Banner tone="warning">{err}</Banner>}
          <Button block onClick={submit} disabled={busy}>
            {busy ? 'Připojuji…' : mode === 'create' ? 'Vytvořit a synchronizovat' : 'Přihlásit a synchronizovat'}
          </Button>
        </div>
      </Group>
      <p className="px-4 text-[13px] text-secondary">
        Nejde o iCloud – data se ukládají šifrovaně ve službě Supabase (EU, Frankfurt). Pravidelné zálohy doporučujeme dál.
      </p>
    </>
  );
}
