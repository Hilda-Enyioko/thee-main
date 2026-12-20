import { useState } from 'react';
import type { FormEvent } from 'react';
import { useSession } from '../../context/SessionContext';
import { distributorApi } from '../../lib/api';
import { statusOf } from '../../lib/http';
import { useAction, useLoad } from '../../lib/useLoad';
import type { KeyMode, SavedWebhook, WebhookEndpoint } from '../../lib/types';
import { PageHeader } from '../../components/PortalShell';
import { Async, Banner, Button, Card, Field, KeyValues, Modal, PageIntro, Tabs } from '../../components/ui';

const EVENTS: [string, string][] = [
  ['payment.succeeded', 'policyId'],
  ['payment.expired', 'policyId'],
  ['policy.activated', 'policyId, number'],
  ['policy.issue_failed', 'policyId, number'],
];

// One webhook URL per mode. The saved URL is read back; the secret is shown
// only once, after a save or a rotation.
export default function Webhooks() {
  const { org } = useSession();
  const [mode, setMode] = useState<KeyMode>('SANDBOX');
  const [secret, setSecret] = useState<WebhookEndpoint | null>(null);

  if (org?.type !== 'API_PARTNER') {
    return (
      <>
        <PageHeader eyebrow="Developers" title="Webhooks" />
        <Banner tone="info">Webhooks are for API partners.</Banner>
      </>
    );
  }

  return (
    <>
      <PageHeader eyebrow="Developers" title="Webhooks" />
      <PageIntro>
        We send payment and policy events to your server as they happen. Set one URL for sandbox and one for live.
      </PageIntro>
      <div className="ui-toolbar">
        <Tabs value={mode} onChange={setMode} options={[{ value: 'SANDBOX', label: 'Sandbox' }, { value: 'LIVE', label: 'Live' }]} />
      </div>
      <WebhookPanel key={mode} mode={mode} onSecret={setSecret} />
      <Card title="For your developers">
        <p>Each event is a JSON <code>POST</code> like <code>{'{ "id", "type", "createdAt", "data" }'}</code>.</p>
        <table className="portal-table">
          <thead><tr><th>Event</th><th>data</th></tr></thead>
          <tbody>{EVENTS.map(([t, d]) => <tr key={t}><td><code>{t}</code></td><td><code>{d}</code></td></tr>)}</tbody>
        </table>
        <ul className="ui-list">
          <li>Header <code>x-thee-signature: t=&lt;unix seconds&gt;,v1=&lt;hex&gt;</code>. <code>v1</code> is HMAC-SHA256 of <code>"&lt;t&gt;.&lt;raw body&gt;"</code> keyed with the whole secret, including <code>whsec_</code>.</li>
          <li>Verify against the raw body and reject timestamps older than about 5 minutes.</li>
          <li>Reply with any 2xx within 10 seconds. Redirects are not followed. Failures are retried up to 6 times over about half an hour.</li>
          <li>Events can repeat or arrive out of order. Deduplicate on <code>id</code> and read the policy for its current state.</li>
        </ul>
      </Card>
      {secret ? <SecretDialog endpoint={secret} onClose={() => setSecret(null)} /> : null}
    </>
  );
}

function WebhookPanel({ mode, onSecret }: { mode: KeyMode; onSecret: (ep: WebhookEndpoint) => void }) {
  const current = useLoad(
    () => distributorApi.webhook(mode).catch((e) => { if (statusOf(e) === 404) return null; throw e; }),
    [mode],
  );
  const title = `${mode === 'LIVE' ? 'Live' : 'Sandbox'} endpoint`;
  if ((current.loading && current.data === undefined) || (current.error && current.data === undefined)) {
    return <Card title={title}><Async loading={current.loading} error={current.error} onRetry={current.reload}>{null}</Async></Card>;
  }
  const saved = current.data ?? null;
  return (
    <WebhookForm
      key={saved?.url ?? ''}
      title={title}
      mode={mode}
      saved={saved}
      onSaved={(ep) => { current.setData((prev) => ({ ...prev, url: ep.url, mode: ep.mode })); onSecret(ep); current.reload(); }}
    />
  );
}

function WebhookForm({ title, mode, saved, onSaved }: { title: string; mode: KeyMode; saved: SavedWebhook | null; onSaved: (ep: WebhookEndpoint) => void }) {
  const savedUrl = saved?.url;
  const [url, setUrl] = useState(savedUrl ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const save = useAction();
  const rotate = useAction();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setProblem(null);
    const u = url.trim();
    let parsed: URL | null = null;
    try { parsed = new URL(u); } catch { /* handled below */ }
    if (!parsed || parsed.protocol !== 'https:') { setProblem('Enter a public https:// URL.'); return; }
    const ep = await save.run(() => distributorApi.saveWebhook(mode, u));
    if (ep) onSaved(ep);
  };

  const doRotate = async () => {
    const ep = await rotate.run(() => distributorApi.rotateWebhook(mode));
    setConfirmRotate(false);
    if (ep) onSaved(ep);
  };

  return (
    <Card title={title}>
      <form onSubmit={submit} noValidate>
        {problem || save.error || rotate.error ? <Banner tone="error">{problem ?? save.error ?? rotate.error}</Banner> : null}
        {savedUrl ? (
          <KeyValues rows={[
            ['Saved URL', <code>{savedUrl}</code>],
            ...(saved?.secretVersion ? [['Secret version', String(saved.secretVersion)] as [string, string]] : []),
          ]} />
        ) : (
          <p className="ui-hint">No endpoint saved for {mode === 'LIVE' ? 'live' : 'sandbox'} yet. Events are not sent until you add one.</p>
        )}
        <Field label="Endpoint URL" full>
          <input type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://partner.example.com/webhooks/thee" spellCheck={false} />
        </Field>
        <div className="portal-actions">
          <Button type="submit" busy={save.busy}>{savedUrl ? 'Update endpoint' : 'Save endpoint'}</Button>
          {savedUrl ? <Button variant="secondary" onClick={() => setConfirmRotate(true)}>Rotate secret</Button> : null}
        </div>
      </form>
      {confirmRotate ? (
        <Modal title="Rotate the signing secret?" onClose={() => setConfirmRotate(false)} footer={<>
          <Button variant="secondary" onClick={() => setConfirmRotate(false)}>Cancel</Button>
          <Button variant="danger" busy={rotate.busy} onClick={doRotate}>Rotate secret</Button>
        </>}>
          <p>The current secret stops working at once. Deploy the new one to your server straight away, or signature checks will fail.</p>
        </Modal>
      ) : null}
    </Card>
  );
}

function SecretDialog({ endpoint, onClose }: { endpoint: WebhookEndpoint; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(endpoint.secret); setCopied(true); } catch { setCopied(false); }
  };
  return (
    <Modal title={`${endpoint.mode === 'LIVE' ? 'Live' : 'Sandbox'} signing secret`} onClose={onClose} footer={<Button onClick={onClose}>Done</Button>}>
      <Banner tone="warn">Copy this secret now and store it on your server. Use it to verify the <code>x-thee-signature</code> header.</Banner>
      <div className="ui-toolbar">
        <input className="ui-search" readOnly value={endpoint.secret} aria-label="Signing secret" onFocus={(e) => e.currentTarget.select()} spellCheck={false} />
        <Button variant="secondary" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
      </div>
      <p className="ui-hint">Endpoint: <code>{endpoint.url}</code></p>
    </Modal>
  );
}
