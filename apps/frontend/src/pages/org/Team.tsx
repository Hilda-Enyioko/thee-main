import { useState } from 'react';
import { useOrgKind, useSession } from '../../context/SessionContext';
import { orgApi } from '../../lib/api';
import { statusOf } from '../../lib/http';
import { date } from '../../lib/format';
import { useAction, useLoad } from '../../lib/useLoad';
import type { Member, OrgRole } from '../../lib/types';
import { PageHeader } from '../../components/PortalShell';
import { Async, Banner, Button, Card, Field, Modal, PageIntro, Pill } from '../../components/ui';

export default function Team() {
  const kind = useOrgKind();
  const { viewer } = useSession();
  const team = useLoad(() => orgApi.team(kind), [kind]);
  const [adding, setAdding] = useState(false);
  const action = useAction();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const replace = (m: Member) => team.setData((list) => list?.map((x) => (x.id === m.id ? m : x)));

  // Invited people can be deactivated too, which cancels their invite.
  const toggle = async (m: Member) => {
    setPendingId(m.id);
    setNotice(null);
    const deactivating = m.status === 'ACTIVE' || m.status === 'INVITED';
    const updated = await action.run(() => (deactivating ? orgApi.deactivate(kind, m.id) : orgApi.reactivate(kind, m.id)));
    if (updated) {
      replace(updated);
      if (!deactivating) setNotice(`${updated.fullName} is reactivated. If they never set a password, ask them to use “Forgot password” on the sign-in page.`);
    }
    setPendingId(null);
  };

  const resend = async (m: Member) => {
    setPendingId(m.id);
    setNotice(null);
    action.setError(null);
    try {
      await orgApi.resendInvite(kind, m.id);
      setNotice(`A new invite is on its way to ${m.email}.`);
    } catch (e) {
      const s = statusOf(e);
      if (s === 409) { setNotice(`${m.fullName} has already accepted their invite.`); team.reload(); }
      else if (s === 404) action.setError('Resending invites is not available on the server yet. Ask them to use “Forgot password” on the sign-in page instead.');
      else action.setError('Could not resend the invite. Please try again.');
    }
    setPendingId(null);
  };

  return (
    <>
      <PageHeader eyebrow="Organisation" title="Team" actions={<Button onClick={() => setAdding(true)}>Invite member</Button>} />
      <PageIntro>Admins can change things; members can view. New members get an email invite and set their own password. Deactivating someone signs them out immediately.</PageIntro>
      {notice ? <Banner tone="ok">{notice}</Banner> : null}
      {action.error ? <Banner tone="error">{action.error}</Banner> : null}
      <Card>
        <Async loading={team.loading && !team.data} error={team.error} onRetry={team.reload}>
          <table className="portal-table">
            <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Added</th><th /></tr></thead>
            <tbody>
              {(team.data ?? []).map((m) => {
                const self = m.id === viewer?.id;
                return (
                  <tr key={m.id}>
                    <td>{m.fullName}{self ? <span className="ui-you">You</span> : null}</td>
                    <td>{m.email}</td>
                    <td>{m.role === 'ADMIN' ? 'Admin' : 'Member'}</td>
                    <td><Pill value={m.status} /></td>
                    <td>{date(m.createdAt)}</td>
                    <td className="ui-row-actions">
                      {self ? null : m.status === 'INVITED' ? (
                        <>
                          <Button variant="secondary" busy={pendingId === m.id} onClick={() => resend(m)}>Resend invite</Button>
                          <Button variant="danger" disabled={pendingId === m.id} onClick={() => toggle(m)}>Deactivate</Button>
                        </>
                      ) : m.status === 'ACTIVE' ? (
                        <Button variant="danger" busy={pendingId === m.id} onClick={() => toggle(m)}>Deactivate</Button>
                      ) : m.status === 'DEACTIVATED' ? (
                        <Button variant="secondary" busy={pendingId === m.id} onClick={() => toggle(m)}>Reactivate</Button>
                      ) : <span className="ui-hint">Suspended by TheeInsurance</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Async>
      </Card>
      {adding ? <AddMember onClose={() => setAdding(false)} onAdded={(m) => { team.setData((l) => [...(l ?? []), m]); setAdding(false); setNotice(`Invite sent to ${m.email}. The link lasts 7 days.`); }} /> : null}
    </>
  );
}

function AddMember({ onClose, onAdded }: { onClose: () => void; onAdded: (m: Member) => void }) {
  const kind = useOrgKind();
  const [f, setF] = useState({ fullName: '', email: '', role: 'MEMBER' as OrgRole });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const action = useAction();

  const submit = async () => {
    const e: Record<string, string> = {};
    if (f.fullName.trim().length < 2) e.fullName = 'Enter their full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) e.email = 'Enter a valid email.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const m = await action.run(() => orgApi.addMember(kind, { ...f, fullName: f.fullName.trim(), email: f.email.trim() }));
    if (m) onAdded(m);
  };

  return (
    <Modal title="Invite a team member" onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button busy={action.busy} onClick={submit}>Send invite</Button>
    </>}>
      <p className="ui-hint">We email them a link to set their own password. The link lasts 7 days and works once.</p>
      {action.error ? <Banner tone="error">{action.error}</Banner> : null}
      <div className="portal-form-grid">
        <Field label="Full name" error={errors.fullName}><input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} maxLength={120} /></Field>
        <Field label="Email" error={errors.email}><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Role">
          <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as OrgRole })}>
            <option value="MEMBER">Member (view only)</option>
            <option value="ADMIN">Admin</option>
          </select>
        </Field>
      </div>
    </Modal>
  );
}
