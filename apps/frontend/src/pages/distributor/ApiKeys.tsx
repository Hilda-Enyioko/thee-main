import { useState } from 'react';
import { useSession } from '../../context/SessionContext';
import { distributorApi } from '../../lib/api';
import { statusOf } from '../../lib/http';
import { dateTime } from '../../lib/format';
import { useAction, useLoad } from '../../lib/useLoad';
import type { ApiKey, CreatedApiKey, KeyMode } from '../../lib/types';
import { PageHeader } from '../../components/PortalShell';
import { Async, Banner, Button, Card, Empty, Modal, PageIntro, Pill } from '../../components/ui';

const MAX_ACTIVE = 5;

export default function ApiKeys() {
  const { org } = useSession();
  const keys = useLoad(() => distributorApi.apiKeys(), []);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<CreatedApiKey | null>(null);
  const [revoking, setRevoking] = useState<ApiKey | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (org?.type !== 'API_PARTNER') {
    return (
      <>
        <PageHeader eyebrow="Developers" title="API keys" />
        <Banner tone="info">API keys are for API partners. Dealers and shops sell from this dashboard.</Banner>
      </>
    );
  }

  const list = keys.data ?? [];
  const active = (m: KeyMode) => list.filter((k) => k.mode === m && !k.revokedAt).length;

  return (
    <>
      <PageHeader eyebrow="Developers" title="API keys" actions={<Button onClick={() => { setNotice(null); setCreating(true); }}>Create key</Button>} />
      <PageIntro>
        Your servers send a key in the <code>x-api-key</code> header to add customers, quote, sell policies and create payment links. Start with a sandbox key;
        sandbox data is separate from live data. Never put a key in a website or mobile app.
      </PageIntro>
      {notice ? <Banner tone="ok">{notice}</Banner> : null}
      <Card>
        <Async loading={keys.loading && !keys.data} error={keys.status === 403 ? 'Only admins of an approved API partner can manage keys.' : keys.error} onRetry={keys.reload}>
          {list.length === 0 ? <Empty title="No keys yet">Create a sandbox key to start building.</Empty> : (
            <table className="portal-table">
              <thead><tr><th>Key</th><th>Mode</th><th>Status</th><th>Last used</th><th>Created</th><th /></tr></thead>
              <tbody>
                {list.map((k) => (
                  <tr key={k.id}>
                    <td><code>{k.prefix}…</code></td>
                    <td><Pill value={k.mode === 'LIVE' ? 'ACTIVE' : 'DRAFT'} text={k.mode === 'LIVE' ? 'Live' : 'Sandbox'} /></td>
                    <td>{k.revokedAt ? <Pill value="REVOKED" /> : <Pill value="ACTIVE" />}{k.revokedAt ? <small className="ui-sub">{dateTime(k.revokedAt)}</small> : null}</td>
                    <td>{k.lastUsedAt ? dateTime(k.lastUsedAt) : 'Never'}</td>
                    <td>{dateTime(k.createdAt)}</td>
                    <td className="ui-row-actions">
                      {k.revokedAt ? null : <Button variant="danger" onClick={() => { setNotice(null); setRevoking(k); }}>Revoke</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Async>
        <p className="ui-hint">Up to {MAX_ACTIVE} active keys per mode. “Last used” can lag by a few minutes. Every key can read the catalogue, read and write customers, create and read quotes, sell and read policies, create payment links, and file and read claims.</p>
      </Card>

      {creating ? (
        <CreateKey
          sandboxFull={active('SANDBOX') >= MAX_ACTIVE}
          liveFull={active('LIVE') >= MAX_ACTIVE}
          onClose={() => setCreating(false)}
          onCreated={(k) => {
            setCreating(false);
            setCreated(k);
            // The list never holds the secret.
            const view: ApiKey = { id: k.id, prefix: k.prefix, mode: k.mode, scopes: k.scopes, revokedAt: k.revokedAt, lastUsedAt: k.lastUsedAt, createdAt: k.createdAt };
            keys.setData((l) => [view, ...(l ?? [])]);
          }}
        />
      ) : null}
      {created ? <RevealKey created={created} onClose={() => setCreated(null)} /> : null}
      {revoking ? (
        <RevokeKey
          apiKey={revoking}
          onClose={() => setRevoking(null)}
          onRevoked={() => {
            setRevoking(null);
            setNotice(`Key ${revoking.prefix}… revoked. Requests using it now fail.`);
            keys.reload();
          }}
        />
      ) : null}
    </>
  );
}

function CreateKey({ sandboxFull, liveFull, onClose, onCreated }:
  { sandboxFull: boolean; liveFull: boolean; onClose: () => void; onCreated: (k: CreatedApiKey) => void }) {
  const [mode, setMode] = useState<KeyMode>('SANDBOX');
  const [problem, setProblem] = useState<string | null>(null);
  const action = useAction();
  const full = mode === 'SANDBOX' ? sandboxFull : liveFull;

  const submit = async () => {
    setProblem(null);
    const k = await action.run(async () => {
      try {
        return await distributorApi.createApiKey(mode);
      } catch (e) {
        if (statusOf(e) === 409) { setProblem(`You already have ${MAX_ACTIVE} active ${mode.toLowerCase()} keys. Revoke one first.`); return undefined; }
        throw e;
      }
    });
    if (k) onCreated(k);
  };

  return (
    <Modal title="Create an API key" onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button busy={action.busy} disabled={full} onClick={submit}>Create key</Button>
    </>}>
      {problem || action.error ? <Banner tone="error">{problem ?? action.error}</Banner> : null}
      <div className="sell-options" role="radiogroup" aria-label="Key mode">
        {(['SANDBOX', 'LIVE'] as KeyMode[]).map((m) => (
          <label key={m} className={`sell-option ${mode === m ? 'selected' : ''}`}>
            <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setMode(m)} />
            <strong>{m === 'SANDBOX' ? 'Sandbox' : 'Live'}</strong>
            <span>{m === 'SANDBOX' ? 'Test data and sandbox pricing. Safe for development.' : 'Real customers and real quotes.'}</span>
          </label>
        ))}
      </div>
      {full ? <Banner tone="warn">You already have {MAX_ACTIVE} active {mode.toLowerCase()} keys. Revoke one first.</Banner> : null}
    </Modal>
  );
}

// The full key is shown once. It is kept only in this component's props and
// dropped when the dialog closes; it is never stored or logged.
function RevealKey({ created, onClose }: { created: CreatedApiKey; onClose: () => void }) {
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(created.key);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  };

  return (
    <Modal title={`Your new ${created.mode === 'LIVE' ? 'live' : 'sandbox'} key`} onClose={() => { if (confirmed) onClose(); }} footer={
      <Button disabled={!confirmed} onClick={onClose}>Done</Button>
    }>
      <Banner tone="warn"><strong>Copy this key now.</strong> You will not be able to see it again. If you lose it, revoke it and create a new one.</Banner>
      <div className="ui-toolbar">
        <input className="ui-search" readOnly value={created.key} aria-label="API key" onFocus={(e) => e.currentTarget.select()} spellCheck={false} />
        <Button variant="secondary" onClick={copy}>{copied === 'yes' ? 'Copied' : 'Copy'}</Button>
      </div>
      {copied === 'failed' ? <p className="ui-hint">Copying was blocked. Select the key and copy it manually.</p> : null}
      <label className="ui-check">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        I have stored this key somewhere safe
      </label>
    </Modal>
  );
}

function RevokeKey({ apiKey, onClose, onRevoked }: { apiKey: ApiKey; onClose: () => void; onRevoked: () => void }) {
  const action = useAction();
  const submit = async () => {
    const ok = await action.run(async () => {
      try {
        await distributorApi.revokeApiKey(apiKey.id);
        return true;
      } catch (e) {
        if (statusOf(e) === 404) return true; // already revoked
        throw e;
      }
    });
    if (ok) onRevoked();
  };
  return (
    <Modal title="Revoke this key?" onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button variant="danger" busy={action.busy} onClick={submit}>Revoke key</Button>
    </>}>
      {action.error ? <Banner tone="error">{action.error}</Banner> : null}
      <p>
        <code>{apiKey.prefix}…</code> ({apiKey.mode === 'LIVE' ? 'live' : 'sandbox'}) stops working immediately. Any server using it
        will get <code>401</code> errors. This cannot be undone.
      </p>
    </Modal>
  );
}
