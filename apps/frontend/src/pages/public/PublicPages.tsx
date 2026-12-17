import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { publicApi } from '../../lib/api';
import { date, label } from '../../lib/format';
import { useLoad } from '../../lib/useLoad';
import type { PublicPolicy } from '../../lib/types';
import { SiteFooter, SiteNav } from '../../components/SiteChrome';
import '../Login.css';
import '../Public.css';

// Pages for the public: no login. The customer usually opens these on their
// own phone (payment redirects) or by scanning a certificate QR (verify).

function PublicFrame({ children }: { children: ReactNode }) {
  return (
    <div className="login-page auth-page">
      <SiteNav />
      <main className="public-shell">{children}</main>
      <SiteFooter />
    </div>
  );
}

// ── Policy verification ──

export function VerifyPolicy() {
  const { number = '' } = useParams();
  const wanted = number.trim().toUpperCase();
  const result = useLoad(() => (wanted ? publicApi.verify(wanted) : Promise.resolve(null)), [wanted]);

  return (
    <PublicFrame>
      <section className="public-card">
        <p className="onboarding-overline">Policy check</p>
        <h1>Verify a TheeInsurance policy</h1>
        {wanted ? (
          result.loading ? <p className="form-subtext">Checking {wanted}…</p>
            : result.status === 404 || (result.status === 400 && !result.data) ? <NotFound number={wanted} />
              : result.error ? <div className="form-error-banner" role="alert">{result.error}</div>
                : result.data ? <VerifyResult policy={result.data} /> : null
        ) : <p className="form-subtext">Enter the policy number printed on the certificate.</p>}
        <VerifyBox initial={wanted} />
      </section>
    </PublicFrame>
  );
}

function NotFound({ number }: { number: string }) {
  return (
    <div className="verify-result verify-none" role="status">
      <strong>No policy found with this number</strong>
      <span>{number}</span>
      <p>Check the number and try again. A policy only appears here once its cover has been issued.</p>
    </div>
  );
}

const VERDICT: Record<string, { cls: string; title: string; text: string }> = {
  ACTIVE: { cls: 'verify-valid', title: 'Valid cover', text: 'This policy is active.' },
  EXPIRED: { cls: 'verify-expired', title: 'Expired. Not valid cover', text: 'The cover period for this policy has ended.' },
  CANCELLED: { cls: 'verify-cancelled', title: 'Cancelled. Not valid cover', text: 'This policy was cancelled.' },
};

function VerifyResult({ policy: p }: { policy: PublicPolicy }) {
  const v = VERDICT[p.status] ?? { cls: 'verify-cancelled', title: 'Not valid cover', text: `Status: ${label(p.status)}.` };
  return (
    <>
      {p.isTest ? <div className="verify-test" role="note">Test policy. This is a sandbox document and is not real cover.</div> : null}
      <div className={`verify-result ${v.cls}`} role="status">
        <strong>{p.isTest ? `${v.title} (test)` : v.title}</strong>
        <span>{p.number}</span>
        <p>{v.text}</p>
      </div>
      <dl className="verify-details">
        <div><dt>Product</dt><dd>{p.productName} ({label(p.productType)})</dd></div>
        <div><dt>Insurer</dt><dd>{p.providerName}</dd></div>
        <div><dt>Policyholder</dt><dd>{p.holder}</dd></div>
        <div><dt>Insured item</dt><dd>{p.item}</dd></div>
        <div><dt>Cover from</dt><dd>{date(p.startsAt)}</dd></div>
        <div><dt>Cover until</dt><dd>{date(p.endsAt)}</dd></div>
      </dl>
    </>
  );
}

function VerifyBox({ initial }: { initial: string }) {
  const navigate = useNavigate();
  const [value, setValue] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = value.trim().toUpperCase();
    if (n.length < 4) { setProblem('Enter the full policy number, e.g. TI-2026-9F2C4A1B7D3E.'); return; }
    setProblem(null);
    navigate(`/verify/${encodeURIComponent(n)}`);
  };
  return (
    <form className="login-form verify-form" onSubmit={submit} noValidate>
      <label>Policy number
        <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="TI-2026-…" autoCapitalize="characters" spellCheck={false} />
      </label>
      {problem ? <div className="form-error-banner" role="alert">{problem}</div> : null}
      <button type="submit" className="btn-primary">Check policy</button>
    </form>
  );
}

// ── Payment redirects ──
// Reaching these pages proves nothing about the payment; only the policy
// status does. So the copy never says cover is active.

export function PaymentComplete() {
  return (
    <PublicFrame>
      <section className="public-card">
        <p className="onboarding-overline">Payment</p>
        <h1>Thank you.</h1>
        <p className="form-subtext">We are confirming your payment. Your certificate will be emailed to you once your cover is active.</p>
        <p className="form-subtext">You can close this page. Please do not pay again.</p>
        <p className="form-footer-link"><Link to="/verify">Check a policy number</Link></p>
      </section>
    </PublicFrame>
  );
}

export function PaymentCancelled() {
  return (
    <PublicFrame>
      <section className="public-card">
        <p className="onboarding-overline">Payment</p>
        <h1>Payment not completed.</h1>
        <p className="form-subtext">No cover has been bought. Ask your seller for the payment link to try again.</p>
      </section>
    </PublicFrame>
  );
}
