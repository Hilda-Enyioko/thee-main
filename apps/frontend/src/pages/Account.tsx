import { useState } from 'react';
import type { FormEvent } from 'react';
import { useSession } from '../context/SessionContext';
import { authApi } from '../lib/api';
import { label } from '../lib/format';
import { PASSWORD_MAX, PASSWORD_MIN, passwordProblem } from '../lib/password';
import { setTokens } from '../lib/session';
import { useAction } from '../lib/useLoad';
import { PageHeader } from '../components/PortalShell';
import { Banner, Button, Card, Field, KeyValues } from '../components/ui';
import PasswordInput from '../components/PasswordInput';

export default function Account() {
  const { viewer } = useSession();
  return (
    <>
      <PageHeader eyebrow="Your account" title={viewer?.fullName ?? 'Account'} />
      <div className="dashboard-grid two-col">
        <Card title="Details">
          <KeyValues rows={[
            ['Name', viewer?.fullName ?? '—'],
            ['Email', viewer?.email ?? '—'],
            ['Role', viewer?.role ? label(viewer.role) : '—'],
          ]} />
        </Card>
        <ChangePassword />
      </div>
    </>
  );
}

function ChangePassword() {
  const [f, setF] = useState({ current: '', next: '', confirm: '' });
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const action = useAction();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setDone(false);
    if (!f.current) { setProblem('Enter your current password.'); return; }
    const p = passwordProblem(f.next, f.confirm);
    if (p) { setProblem(p); return; }
    if (f.next === f.current) { setProblem('Choose a password different from your current one.'); return; }
    setProblem(null);
    const tokens = await action.run(() => authApi.changePassword(f.current, f.next));
    if (tokens) {
      // Every older token stops working, so swap both at once.
      setTokens(tokens.accessToken, tokens.refreshToken);
      setF({ current: '', next: '', confirm: '' });
      setDone(true);
    }
  };

  return (
    <Card title="Change password">
      <form onSubmit={submit} noValidate>
        {done ? <Banner tone="ok">Password changed. You were signed out everywhere else.</Banner> : null}
        {problem || action.error ? <Banner tone="error">{problem ?? action.error}</Banner> : null}
        <div className="portal-form-grid">
          <Field label="Current password" full>
            <PasswordInput autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} />
          </Field>
          <Field label="New password" hint={`${PASSWORD_MIN} to ${PASSWORD_MAX} characters`}>
            <PasswordInput autoComplete="new-password" maxLength={PASSWORD_MAX} value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} />
          </Field>
          <Field label="Confirm new password">
            <PasswordInput autoComplete="new-password" maxLength={PASSWORD_MAX} value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} />
          </Field>
        </div>
        <div className="portal-actions"><Button type="submit" busy={action.busy}>Change password</Button></div>
      </form>
    </Card>
  );
}
