import { useState } from 'react';
import { distributorApi } from '../../lib/api';
import { statusOf } from '../../lib/http';
import { useAction } from '../../lib/useLoad';
import { CONSENT_NOTICE_VERSION, CONSENT_TEXT } from '../../config/consent';
import type { Customer, UpsertCustomerBody } from '../../lib/types';
import { Banner, Button, Field, Modal } from '../../components/ui';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Adds a customer, or updates one when `existing` is given. The email
// identifies the customer, so it is read-only when editing: a different email
// would create a different customer.
export default function CustomerForm({ existing, initialEmail, onClose, onSaved }: {
  existing?: Customer;
  initialEmail?: string;
  onClose: () => void;
  onSaved: (c: Customer) => void;
}) {
  const [f, setF] = useState({
    email: existing?.email ?? initialEmail ?? '',
    fullName: existing?.fullName ?? '',
    phone: existing?.phone ?? '',
    externalId: existing?.externalId ?? '',
  });
  // Always starts unticked: whoever enters the data confirms the customer agreed.
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const action = useAction();

  const submit = async () => {
    const e: Record<string, string> = {};
    const email = f.email.trim();
    const fullName = f.fullName.trim();
    const phone = f.phone.trim();
    const externalId = f.externalId.trim();
    if (!EMAIL_RE.test(email)) e.email = 'Enter a valid email.';
    if (fullName.length < 2 || fullName.length > 120) e.fullName = 'Enter their full name (2 to 120 characters).';
    if (phone && (phone.length < 7 || phone.length > 20)) e.phone = 'Use 7 to 20 characters.';
    if (externalId.length > 100) e.externalId = 'Use at most 100 characters.';
    if (!consent) e.consent = 'Confirm the customer has given consent.';
    setErrors(e);
    if (Object.keys(e).length) return;

    // Unknown or empty fields are rejected, so only send what has a value.
    const body: UpsertCustomerBody = {
      email,
      fullName,
      ...(phone ? { phone } : {}),
      ...(externalId ? { externalId } : {}),
      consent: { accepted: true, noticeVersion: CONSENT_NOTICE_VERSION },
    };
    const saved = await action.run(async () => {
      try {
        return await distributorApi.upsertCustomer(body);
      } catch (err) {
        if (statusOf(err) === 409) {
          setErrors({ externalId: 'This reference already belongs to another customer.' });
          return undefined;
        }
        throw err;
      }
    });
    if (saved) onSaved(saved);
  };

  return (
    <Modal title={existing ? 'Edit customer' : 'Add a customer'} onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button busy={action.busy} onClick={submit}>{existing ? 'Save changes' : 'Add customer'}</Button>
    </>}>
      {action.error ? <Banner tone="error">{action.error}</Banner> : null}
      <div className="portal-form-grid">
        <Field label="Email" error={errors.email} hint={existing ? 'The email identifies this customer and cannot be changed.' : undefined}>
          <input type="email" value={f.email} readOnly={!!existing} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </Field>
        <Field label="Full name" error={errors.fullName}>
          <input value={f.fullName} maxLength={120} onChange={(e) => setF({ ...f, fullName: e.target.value })} />
        </Field>
        <Field label="Phone (optional)" error={errors.phone}>
          <input type="tel" value={f.phone} maxLength={20} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="08012345678" />
        </Field>
        <Field label="Your reference (optional)" error={errors.externalId} hint="Your own customer ID. Unique among your customers.">
          <input value={f.externalId} maxLength={100} onChange={(e) => setF({ ...f, externalId: e.target.value })} placeholder="CUST-0042" />
        </Field>
        <label className="ui-check portal-field-full">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>{CONSENT_TEXT}</span>
        </label>
        {errors.consent ? <small className="ui-field-error portal-field-full">{errors.consent}</small> : null}
      </div>
    </Modal>
  );
}
