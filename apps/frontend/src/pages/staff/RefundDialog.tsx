import { useState } from 'react';
import { staffApi } from '../../lib/api';
import { errorText, statusOf } from '../../lib/http';
import { money } from '../../lib/format';
import { useAction } from '../../lib/useLoad';
import { Banner, Button, Field, Modal } from '../../components/ui';

// Records a refund that staff have ALREADY made in the Bachs dashboard.
export default function RefundDialog({ policyId, label, amount, onClose, onDone }:
  { policyId: string; label: string; amount?: string; onClose: () => void; onDone: () => void }) {
  const [reference, setReference] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const action = useAction();

  const submit = async () => {
    setProblem(null);
    const ref = reference.trim();
    if (ref.length < 4 || ref.length > 100) { setProblem('Enter the Bachs refund reference (4 to 100 characters).'); return; }
    if (!confirmed) { setProblem('Confirm the refund has already been made in Bachs.'); return; }
    const ok = await action.run(async () => {
      try {
        await staffApi.recordRefund(policyId, ref);
        return true;
      } catch (e) {
        // 409: issuance running, nothing held, or reference already used.
        if (statusOf(e) === 409) { setProblem(errorText(e)); return undefined; }
        throw e;
      }
    });
    if (ok) onDone();
  };

  return (
    <Modal title="Record a refund" onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button variant="danger" busy={action.busy} onClick={submit}>Record refund</Button>
    </>}>
      <Banner tone="warn"><strong>Refund in the Bachs dashboard first.</strong> This only records a refund that has already been made. It cancels the policy.</Banner>
      {problem || action.error ? <Banner tone="error">{problem ?? action.error}</Banner> : null}
      <p>{label}{amount ? ` · ${money(amount)}` : ''}</p>
      <Field label="Bachs refund reference" full>
        <input value={reference} maxLength={100} onChange={(e) => setReference(e.target.value)} placeholder="re_…" />
      </Field>
      <label className="ui-check">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        I have already refunded this payment in the Bachs dashboard
      </label>
    </Modal>
  );
}
