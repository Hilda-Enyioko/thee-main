import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { distributorApi } from '../../lib/api';
import { errorText, statusOf } from '../../lib/http';
import { label, money, pct, pricingText, toMoney } from '../../lib/format';
import { useAction, useLoad } from '../../lib/useLoad';
import type { Customer, GadgetRisk, MotorRisk, ProductType } from '../../lib/types';
import { PageHeader } from '../../components/PortalShell';
import { Async, Banner, Button, Card, Empty, Field, KeyValues, Loading, PageIntro } from '../../components/ui';
import CustomerForm from './CustomerForm';

const MOTOR_CATEGORIES: MotorRisk['vehicleCategory'][] = ['PRIVATE', 'COMMERCIAL', 'MOTORCYCLE'];
const GADGET_CATEGORIES: GadgetRisk['deviceCategory'][] = ['PHONE', 'LAPTOP', 'TABLET', 'OTHER'];

// New sale: product → plan → customer → risk details → quote. The query
// string (?product=&plan=&customer=) pre-fills the steps, so "Get a new
// quote" and "New quote" from the customer list land part-way through.
export default function Sell() {
  const [params, setParams] = useSearchParams();
  const productId = params.get('product') ?? '';
  const planId = params.get('plan') ?? '';
  const customerId = params.get('customer') ?? '';

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };

  const catalogue = useLoad(() => distributorApi.catalogue(), []);
  const sellable = (catalogue.data ?? []).filter((i) => i.accessStatus === 'APPROVED');

  return (
    <>
      <PageHeader eyebrow="Selling" title="New quote" />
      <PageIntro>Pick a product and plan, choose the customer, then enter what is being insured. The premium comes from the provider; nothing is sold yet.</PageIntro>

      <Card title="1. Product">
        <Async loading={catalogue.loading} error={catalogue.error} onRetry={catalogue.reload}>
          {sellable.length === 0 ? (
            <Empty title="No products approved for you yet">
              <Link className="portal-button secondary" to="/distributor/catalogue">Browse the catalogue</Link>
            </Empty>
          ) : (
            <Field label="Product">
              <select value={productId} onChange={(e) => set({ product: e.target.value, plan: null })}>
                <option value="">Choose a product…</option>
                {sellable.map((i) => <option key={i.id} value={i.id}>{i.name} · {i.provider.name} ({label(i.type)})</option>)}
              </select>
            </Field>
          )}
        </Async>
      </Card>

      {productId ? (
        <ProductSteps
          key={productId}
          productId={productId}
          planId={planId}
          customerId={customerId}
          onPlan={(id) => set({ plan: id })}
          onCustomer={(id) => set({ customer: id })}
        />
      ) : null}
    </>
  );
}

function ProductSteps({ productId, planId, customerId, onPlan, onCustomer }: {
  productId: string;
  planId: string;
  customerId: string;
  onPlan: (id: string) => void;
  onCustomer: (id: string | null) => void;
}) {
  const product = useLoad(() => distributorApi.sellableProduct(productId), [productId]);
  const p = product.data;
  const plan = p?.plans.find((x) => x.id === planId);
  const productError = product.status === 403
    ? 'You do not have approved access to this product. Check My requests.'
    : product.status === 404 ? 'This product is no longer available.' : product.error;

  return (
    <>
      <Card title="2. Plan">
        <Async loading={product.loading && !p} error={productError} onRetry={product.reload}>
          {p ? (
            <>
              <KeyValues rows={[
                ['Cover length', p.terms.durationMonths ? `${p.terms.durationMonths} months` : '—'],
                ...(p.terms.summary ? [['Summary', p.terms.summary] as [string, string]] : []),
                ...(p.terms.excessBps !== undefined ? [['Excess', pct(p.terms.excessBps)] as [string, string]] : []),
                ...(p.terms.exclusions?.length ? [['Exclusions', p.terms.exclusions.join(', ')] as [string, string]] : []),
                ...(p.terms.claimSlaHours !== undefined ? [['Claim decision within', `${p.terms.claimSlaHours} hours`] as [string, string]] : []),
              ]} />
              <h3 className="ui-subhead">Choose a plan</h3>
              {p.plans.length === 0 ? <Empty title="This product has no active plans right now" /> : (
                <div className="sell-options" role="radiogroup" aria-label="Plan">
                  {p.plans.map((x) => (
                    <label key={x.id} className={`sell-option ${x.id === planId ? 'selected' : ''}`}>
                      <input type="radio" name="plan" value={x.id} checked={x.id === planId} onChange={() => onPlan(x.id)} />
                      <strong>{x.name}</strong>
                      <b>{money(x.coverAmount)} cover</b>
                      <span>{pricingText(x.pricingRule)}</span>
                      {x.installmentsOk ? <span>Instalments available</span> : null}
                    </label>
                  ))}
                </div>
              )}
              {planId && !plan && !product.loading ? <Banner tone="warn">The plan you picked is no longer offered. Choose another.</Banner> : null}
            </>
          ) : null}
        </Async>
      </Card>

      <CustomerStep customerId={customerId} onCustomer={onCustomer} />

      {p && plan ? (
        <RiskStep
          type={p.type}
          productId={p.id}
          planId={plan.id}
          customerId={customerId}
          onPlanGone={() => { onPlan(''); product.reload(); }}
        />
      ) : (
        <Card title="4. What is being insured" className="sell-step-off"><p className="ui-hint">Choose a plan first.</p></Card>
      )}
    </>
  );
}

function CustomerStep({ customerId, onCustomer }: { customerId: string; onCustomer: (id: string | null) => void }) {
  const chosen = useLoad(() => (customerId ? distributorApi.customer(customerId) : Promise.resolve(null)), [customerId]);
  const [email, setEmail] = useState('');
  const [result, setResult] = useState<{ email: string; customer: Customer | null } | null>(null);
  const [adding, setAdding] = useState(false);
  const search = useAction();

  const find = async (e: FormEvent) => {
    e.preventDefault();
    const q = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(q)) { search.setError('Enter the customer’s full email address.'); return; }
    const page = await search.run(() => distributorApi.customers({ email: q, limit: 1 }));
    if (page) setResult({ email: q, customer: page.items[0] ?? null });
  };

  const pick = (c: Customer) => { setResult(null); setEmail(''); onCustomer(c.id); };

  return (
    <Card title="3. Customer">
      {customerId ? (
        chosen.loading && !chosen.data ? <Loading /> : chosen.data ? (
          <div className="sell-customer">
            <div><strong>{chosen.data.fullName}</strong><small className="ui-sub">{chosen.data.email}{chosen.data.phone ? ` · ${chosen.data.phone}` : ''}</small></div>
            <Button variant="secondary" onClick={() => onCustomer(null)}>Change customer</Button>
          </div>
        ) : (
          <Banner tone="error">
            {chosen.status === 404 ? 'That customer could not be found.' : chosen.error}
            <Button variant="ghost" className="ui-inline-btn" onClick={() => onCustomer(null)}>Choose another</Button>
          </Banner>
        )
      ) : (
        <>
          <form className="ui-toolbar" onSubmit={find}>
            <input className="ui-search" type="email" placeholder="Customer email" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Customer email" />
            <Button type="submit" variant="secondary" busy={search.busy}>Find customer</Button>
            <Button variant="ghost" onClick={() => setAdding(true)}>Add new customer</Button>
          </form>
          {search.error ? <Banner tone="error">{search.error}</Banner> : null}
          {result ? (
            result.customer ? (
              <div className="sell-customer">
                <div><strong>{result.customer.fullName}</strong><small className="ui-sub">{result.customer.email}</small></div>
                <Button onClick={() => pick(result.customer!)}>Use this customer</Button>
              </div>
            ) : (
              <Empty title={`No customer with the email ${result.email}`}>
                <Button onClick={() => setAdding(true)}>Add this customer</Button>
              </Empty>
            )
          ) : null}
        </>
      )}
      {adding ? (
        <CustomerForm
          initialEmail={result?.customer === null ? result.email : email.trim()}
          onClose={() => setAdding(false)}
          onSaved={(c) => { setAdding(false); pick(c); }}
        />
      ) : null}
    </Card>
  );
}

function RiskStep({ type, productId, planId, customerId, onPlanGone }: {
  type: ProductType;
  productId: string;
  planId: string;
  customerId: string;
  onPlanGone: () => void;
}) {
  const navigate = useNavigate();
  const motor = type === 'MOTOR';
  const [f, setF] = useState({ category: motor ? 'PRIVATE' : 'PHONE', value: '', year: String(new Date().getFullYear() - 2) });
  const [problem, setProblem] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(false);
  const action = useAction();

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    setProblem(null);
    setRetryable(false);
    if (!customerId) { setProblem('Choose the customer first.'); return; }
    const value = toMoney(f.value);
    if (!value || Number(value) <= 0) { setProblem(`Enter the ${motor ? 'vehicle' : 'device'} value, e.g. ${motor ? '3000000' : '450000'}.`); return; }
    let risk: MotorRisk | GadgetRisk;
    if (motor) {
      const year = Number(f.year);
      if (!Number.isInteger(year) || year < 1980 || year > 2100) { setProblem('Enter a year of manufacture between 1980 and 2100.'); return; }
      risk = { vehicleCategory: f.category as MotorRisk['vehicleCategory'], vehicleValue: value, yearOfManufacture: year };
    } else {
      risk = { deviceCategory: f.category as GadgetRisk['deviceCategory'], deviceValue: value };
    }
    // Each POST creates a new quote; useAction blocks double submits.
    const q = await action.run(async () => {
      try {
        return await distributorApi.createQuote({ productId, planId, customerId, risk });
      } catch (err) {
        const s = statusOf(err);
        if (s === 409) { setProblem('This plan was just withdrawn by the provider. Choose another plan.'); onPlanGone(); return undefined; }
        if (s === 503) { setProblem('The provider’s pricing service is not responding right now.'); setRetryable(true); return undefined; }
        if (s === 404) { setProblem(errorText(err, 'The customer, product or plan could not be found.')); return undefined; }
        throw err;
      }
    });
    if (q) navigate(`/distributor/quotes/${q.id}`);
  };

  return (
    <Card title="4. What is being insured">
      <form onSubmit={submit} noValidate>
        {problem || action.error ? (
          <Banner tone="error">
            {problem ?? action.error}
            {retryable ? <Button variant="ghost" className="ui-inline-btn" onClick={() => submit()}>Try again</Button> : null}
          </Banner>
        ) : null}
        <div className="portal-form-grid">
          <Field label={motor ? 'Vehicle category' : 'Device category'}>
            <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              {(motor ? MOTOR_CATEGORIES : GADGET_CATEGORIES).map((c) => <option key={c} value={c}>{label(c)}</option>)}
            </select>
          </Field>
          <Field label={motor ? 'Vehicle value (₦)' : 'Device value (₦)'}>
            <input inputMode="decimal" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} placeholder={motor ? '3,000,000' : '450,000'} />
          </Field>
          {motor ? (
            <Field label="Year of manufacture">
              <input type="number" min={1980} max={2100} value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })} />
            </Field>
          ) : null}
        </div>
        <div className="portal-actions">
          <Button type="submit" busy={action.busy} disabled={!customerId}>Get quote</Button>
          {!customerId ? <span className="ui-hint">Choose the customer above first.</span> : null}
        </div>
      </form>
    </Card>
  );
}
