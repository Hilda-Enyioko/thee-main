import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { distributorApi } from '../../lib/api';
import { errorText, statusOf } from '../../lib/http';
import { label, money } from '../../lib/format';
import { newIdempotencyKey } from '../../lib/idempotency';
import { assetRows, CHASSIS_RE, REG_RE, SERIAL_RE, validImei } from '../../lib/policy';
import { useAction } from '../../lib/useLoad';
import type { DistributorQuote, PolicyAsset, ProductType } from '../../lib/types';
import { Banner, Button, Card, Field, KeyValues, Modal } from '../../components/ui';

// Item details for a quote, then a confirmation step. A sale cannot be edited
// or cancelled afterwards, and one quote makes one policy.
export default function SellPolicy({ quote, type, customerName }: { quote: DistributorQuote; type: ProductType; customerName?: string }) {
  const motor = type === 'MOTOR';
  const [f, setF] = useState({ make: '', model: '', chassisNumber: '', registrationNumber: '', imei: '', serialNumber: '' });
  // The quote says which identifier the device needs. A phone must use its
  // IMEI; other gadgets default to a serial number but may use an IMEI.
  const imeiOnly = quote.identifierRequired === 'IMEI';
  const [idChoice, setIdChoice] = useState<'imei' | 'serial'>(quote.identifierRequired === 'SERIAL' ? 'serial' : 'imei');
  const idKind = imeiOnly ? 'imei' : idChoice;
  const device = quote.deviceCategory ? label(quote.deviceCategory).toLowerCase() : null;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [review, setReview] = useState<{ asset: PolicyAsset; key: string } | null>(null);

  const build = (): PolicyAsset | null => {
    const e: Record<string, string> = {};
    const make = f.make.trim();
    const model = f.model.trim();
    if (!make || make.length > 60) e.make = 'Enter the make (up to 60 characters).';
    if (!model || model.length > 60) e.model = 'Enter the model (up to 60 characters).';
    const asset: PolicyAsset = { make, model };
    if (motor) {
      const vin = f.chassisNumber.trim().toUpperCase();
      const reg = f.registrationNumber.trim().toUpperCase();
      if (!CHASSIS_RE.test(vin)) e.chassisNumber = '17 letters and digits. VINs never use I, O or Q.';
      if (!REG_RE.test(reg)) e.registrationNumber = '5 to 15 letters, digits, spaces or hyphens.';
      asset.chassisNumber = vin;
      asset.registrationNumber = reg;
    } else if (idKind === 'imei') {
      const imei = f.imei.replace(/\s/g, '');
      if (!validImei(imei)) e.imei = 'Enter the 15-digit IMEI (dial *#06# on the phone). This one does not check out.';
      asset.imei = imei;
    } else {
      const sn = f.serialNumber.trim().toUpperCase();
      if (!SERIAL_RE.test(sn)) e.serialNumber = '5 to 40 letters, digits or hyphens.';
      asset.serialNumber = sn;
    }
    setErrors(e);
    return Object.keys(e).length ? null : asset;
  };

  // The key is made when the user starts this sale and kept for its retries.
  const openReview = () => {
    const asset = build();
    if (asset) setReview({ asset, key: newIdempotencyKey() });
  };

  return (
    <Card title="Sell this policy">
      <p className="ui-hint">Enter what is being insured, exactly as it appears on the {motor ? 'vehicle papers' : 'device or its receipt'}. After you confirm, the sale cannot be edited.</p>
      <div className="portal-form-grid">
        <Field label="Make" error={errors.make}><input value={f.make} maxLength={60} onChange={(e) => setF({ ...f, make: e.target.value })} placeholder={motor ? 'Toyota' : 'Samsung'} /></Field>
        <Field label="Model" error={errors.model}><input value={f.model} maxLength={60} onChange={(e) => setF({ ...f, model: e.target.value })} placeholder={motor ? 'Corolla' : 'Galaxy S24'} /></Field>
        {motor ? (
          <>
            <Field label="Chassis number (VIN)" error={errors.chassisNumber}>
              <input value={f.chassisNumber} maxLength={17} autoCapitalize="characters" spellCheck={false} onChange={(e) => setF({ ...f, chassisNumber: e.target.value })} placeholder="1HGCM82633A004352" />
            </Field>
            <Field label="Registration number" error={errors.registrationNumber}>
              <input value={f.registrationNumber} maxLength={15} autoCapitalize="characters" onChange={(e) => setF({ ...f, registrationNumber: e.target.value })} placeholder="LND 123 AB" />
            </Field>
          </>
        ) : (
          <>
            {imeiOnly ? (
              <p className="ui-hint">This quote is for a phone, so the IMEI is required.</p>
            ) : (
              <Field label="Identify the device by" hint={device ? `Quoted as: ${device}` : undefined}>
                <select value={idKind} onChange={(e) => setIdChoice(e.target.value as 'imei' | 'serial')}>
                  {quote.identifierRequired === 'SERIAL' ? (
                    <>
                      <option value="serial">Serial number</option>
                      <option value="imei">IMEI (if it has one)</option>
                    </>
                  ) : (
                    <>
                      <option value="imei">IMEI (required for phones)</option>
                      <option value="serial">Serial number (laptops, tablets, other)</option>
                    </>
                  )}
                </select>
              </Field>
            )}
            {idKind === 'imei' ? (
              <Field label="IMEI" error={errors.imei}>
                <input inputMode="numeric" value={f.imei} maxLength={17} onChange={(e) => setF({ ...f, imei: e.target.value })} placeholder="15 digits" />
              </Field>
            ) : (
              <Field label="Serial number" error={errors.serialNumber}>
                <input value={f.serialNumber} maxLength={40} autoCapitalize="characters" spellCheck={false} onChange={(e) => setF({ ...f, serialNumber: e.target.value })} />
              </Field>
            )}
          </>
        )}
      </div>
      <div className="portal-actions"><Button onClick={openReview}>Review sale</Button></div>
      {review ? <ConfirmSale quote={quote} asset={review.asset} idemKey={review.key} customerName={customerName} onClose={() => setReview(null)} /> : null}
    </Card>
  );
}

function ConfirmSale({ quote, asset, idemKey, customerName, onClose }:
  { quote: DistributorQuote; asset: PolicyAsset; idemKey: string; customerName?: string; onClose: () => void }) {
  const navigate = useNavigate();
  const action = useAction();
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async () => {
    setProblem(null);
    const policy = await action.run(async () => {
      try {
        return await distributorApi.createPolicy({ quoteId: quote.id, asset }, idemKey);
      } catch (e) {
        const s = statusOf(e);
        // 409: quote expired or used, plan withdrawn, or the item is already covered.
        if (s === 409 || s === 404 || s === 403 || s === 422) { setProblem(errorText(e)); return undefined; }
        throw e;
      }
    });
    if (policy) navigate(`/distributor/policies/${policy.id}`, { replace: true });
  };

  return (
    <Modal title="Confirm this sale" onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onClose}>Go back</Button>
      <Button busy={action.busy} onClick={submit}>Confirm sale</Button>
    </>}>
      {problem || action.error ? <Banner tone="error">{problem ?? action.error}</Banner> : null}
      <Banner tone="warn">Check every detail. A sale cannot be edited or cancelled after you confirm.</Banner>
      <KeyValues rows={[
        ['Customer', customerName ?? '—'],
        ['Premium', money(quote.premium)],
        ['Cover', money(quote.coverAmount)],
        ['Cover length', `${quote.durationMonths} months`],
        ...assetRows(asset),
      ]} />
      <p className="ui-hint">Next you will get a payment link and QR code for the customer.</p>
    </Modal>
  );
}
