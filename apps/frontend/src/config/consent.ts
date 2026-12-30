// Customer data-protection consent shown on the customer form.
// TODO(Hilda): confirm the final wording and its noticeVersion. Both are
// placeholders until then (Phase 4 adds the AI document check below). Bump the version whenever
// the wording changes; the server records consent again for a new version.
export const CONSENT_NOTICE_VERSION = '2026-12-claims';

export const CONSENT_TEXT =
  'The customer has agreed that TheeInsurance and the insurance provider may store and use these details to quote, ' +
  'issue and service their policy, in line with the privacy notice. If they make a claim, their claim documents are ' +
  'checked by a third-party AI service to help the insurer review it.';
