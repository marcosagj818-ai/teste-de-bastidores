import { useCallback, useEffect, useState, type FormEvent } from 'react';
import * as api from '../lib/adminApi';
import { readConfig } from '../lib/config';
import { ApiError } from '../lib/http';
import { Brand, Button } from '../experience/ui';
import { Field } from '../experience/fields';
import { Compare, Detail, List, Pains, Scope, type Data, type Run } from './views';

const message = (error: unknown) => (error instanceof ApiError ? error.message : 'Algo deu errado. Tente de novo.');

function Login({ onIn }: { onIn: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [state, setState] = useState<{ busy: boolean; error?: string }>({ busy: false });
  const configured = readConfig().ok;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setState({ busy: true });
    try {
      await api.signIn(email.trim(), password);
      onIn();
    } catch (error) {
      setState({ busy: false, error: message(error) });
    }
  }

  return (
    <main className="login">
      <Brand />
      <form onSubmit={submit}>
        <h1>Área da equipe</h1>
        {configured ? (
          <>
            <Field id="email" label="E-mail" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            <Field id="senha" label="Senha" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            {state.error && <p className="error" role="alert">{state.error}</p>}
            <Button type="submit" busy={state.busy} disabled={state.busy}>{state.busy ? 'Entrando…' : 'Entrar'}</Button>
          </>
        ) : (
          <p className="notice">
            O banco de dados ainda não foi configurado. Preencha config.js com o endereço e a chave pública do Supabase (passo a
            passo no arquivo LEIA-ME).
          </p>
        )}
      </form>
    </main>
  );
}

const TABS = [
  ['admin', 'Diagnósticos'],
  ['admin/comparar', 'Comparar respostas'],
  ['admin/dores', 'Dores'],
  ['admin/escopo', 'Escopo'],
] as const;

export default function AdminApp({ route }: { route: string }) {
  const [logged, setLogged] = useState(() => api.currentSession() !== null);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const fail = useCallback((e: unknown) => {
    setError(message(e));
    if (!api.currentSession()) {
      setLogged(false);
      setData(null);
    }
  }, []);

  const reload = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      setData(await api.loadAll());
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }, [fail]);

  useEffect(() => {
    if (logged) void reload();
  }, [logged, reload]);

  // grava no banco e só então atualiza a tela
  const run: Run = useCallback(
    async (action) => {
      setError('');
      try {
        await action();
        setData(await api.loadAll());
        return true;
      } catch (e) {
        fail(e);
        return false;
      }
    },
    [fail],
  );

  if (!logged) return <Login onIn={() => setLogged(true)} />;

  const [, section = '', id = ''] = route.split('/');
  const active = section === 'd' || !section ? 'admin' : `admin/${section}`;

  return (
    <div className="admin">
      <header className="admin__bar">
        <Brand />
        <nav aria-label="Seções">
          {TABS.map(([path, label]) => (
            <a key={path} href={`#/${path}`} aria-current={active === path ? 'page' : undefined}>{label}</a>
          ))}
        </nav>
        <div className="admin__tools">
          <Button variant="text" onClick={() => void reload()} disabled={busy}>{busy ? 'Atualizando…' : 'Atualizar'}</Button>
          <Button variant="text" onClick={async () => { await api.signOut(); setData(null); setLogged(false); }}>Sair</Button>
        </div>
      </header>

      {error && <p className="admin__error" role="alert">{error}</p>}

      <main className="admin__main">
        {!data ? (
          <p className="loading">{busy ? 'Carregando diagnósticos…' : 'Não foi possível carregar. Use Atualizar.'}</p>
        ) : section === 'd' ? (
          <Detail key={id} id={id} data={data} run={run} />
        ) : section === 'comparar' ? (
          <Compare data={data} />
        ) : section === 'dores' ? (
          <Pains data={data} run={run} />
        ) : section === 'escopo' ? (
          <Scope data={data} run={run} />
        ) : (
          <List data={data} />
        )}
      </main>
    </div>
  );
}
