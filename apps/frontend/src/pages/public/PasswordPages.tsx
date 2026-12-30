import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { authApi } from '../../lib/api';
import { errorText, statusOf } from '../../lib/http';
import type { Kind } from '../../lib/session';
import { PASSWORD_MAX, PASSWORD_MIN, passwordProblem } from '../../lib/password';
import { SiteFooter, SiteNav } from '../../components/SiteChrome';
import '../Login.css';
import '../../styles/portal.css';
import PasswordInput from '../../components/PasswordInput';

// Pages reached from emailed links (accept invite, reset password) and the
// "forgot password" form. They share the sign-in page's layout.

const KIND_TEXT: Record<Kind, string> = { staff: 'staff', provider: 'provider', distributor: 'distributor' };
const asKind = (v: string | null): Kind | null => (v === 'staff' || v === 'provider' || v === 'distributor' ? v : null);
const loginPath = (k: Kind | null) => (k ? `/${k}/login` : '/login');

function AuthFrame({ overline, title, sub, children }: { overline: string; title: string; sub: string; children: ReactNode }) {
  return (
    <div className="login-page auth-page">
      <SiteNav />
      <main className="auth-shell">
        <section className="auth-intro" aria-hidden="true">
          <span className="auth-index">Account access</span>
          <div><p>Welcome to</p><h2>Insurance that<br /><em>moves with you.</em></h2></div>
          <div className="auth-orbit"><i /><i /><i /><b>✦</b></div>
          <small>Secure access for providers and distributors</small>
        </section>
        <div className="login-card auth-card">
          <p className="onboarding-overline">{overline}</p>
          <h1>{title}</h1>
          <p className="form-subtext">{sub}</p>
          {children}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

// Sets a password from an emailed token. Used by both the invite and the
// reset links; only the endpoint and the wording differ.
function SetPasswordForm({ mode }: { mode: 'invite' | 'reset' }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const kind = asKind(params.get('kind'));
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const invite = mode === 'invite';

  if (token.length < 20) {
    return (
      <>
        <div className="form-error-banner" role="alert">This link is incomplete. Open it again from your email, or ask for a new one.</div>
        <p className="form-footer-link"><Link to={invite ? loginPath(kind) : kind ? `/${kind}/forgot-password` : '/login'}>{invite ? 'Go to sign in' : 'Request a new link'}</Link></p>
      </>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const problem = passwordProblem(password, confirm);
    if (problem) { setError(problem); return; }
    setBusy(true);
    setError(null);
    try {
      const { message } = invite ? await authApi.acceptInvite(token, password) : await authApi.resetPassword(token, password);
      navigate(loginPath(kind), { replace: true, state: { notice: message } });
    } catch (err) {
      setError(statusOf(err) === 400 && !/password/i.test(errorText(err, ''))
        ? `This link has expired or was already used. ${invite ? 'Ask your admin to resend your invite.' : 'Request a new reset link.'}`
        : errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {error ? <div className="form-error-banner" role="alert">{error}</div> : null}
      <form onSubmit={submit} className="login-form" noValidate>
        <label>New password
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" maxLength={PASSWORD_MAX} required />
        </label>
        <label>Confirm password
          <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" maxLength={PASSWORD_MAX} required />
        </label>
        <p className="field-hint">{PASSWORD_MIN} to {PASSWORD_MAX} characters.</p>
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : invite ? 'Set password and continue' : 'Update password'}</button>
      </form>
      {!invite && kind ? <p className="form-footer-link"><Link to={`/${kind}/forgot-password`}>Request a new link</Link></p> : null}
    </>
  );
}

export function AcceptInvite() {
  return (
    <AuthFrame overline="Invitation" title="Set your password." sub="Choose a password to activate your account. You will sign in with your email and this password.">
      <SetPasswordForm mode="invite" />
    </AuthFrame>
  );
}

export function ResetPassword() {
  return (
    <AuthFrame overline="Password reset" title="Choose a new password." sub="After this, all your other sessions are signed out.">
      <SetPasswordForm mode="reset" />
    </AuthFrame>
  );
}

export function ForgotPassword({ kind }: { kind: Kind }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Enter a valid email.'); return; }
    setBusy(true);
    setError(null);
    try {
      const { message } = await authApi.forgotPassword(kind, email.trim());
      setSent(message);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame overline={`${KIND_TEXT[kind].charAt(0).toUpperCase()}${KIND_TEXT[kind].slice(1)} account`} title="Forgot your password?" sub="Enter the email you sign in with and we will send you a reset link. The link lasts one hour.">
      {sent ? (
        <div className="form-info-banner">{sent}. Check your inbox and spam folder.</div>
      ) : (
        <>
          {error ? <div className="form-error-banner" role="alert">{error}</div> : null}
          <form onSubmit={submit} className="login-form" noValidate>
            <label>Email
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            </label>
            <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
          </form>
        </>
      )}
      <p className="form-footer-link"><Link to={`/${kind}/login`}>Back to sign in</Link></p>
    </AuthFrame>
  );
}
