export const CONSENT_VERSION = '2027-01';

export const consentText = (privacyEmail: string): string =>
  [
    'I agree that TheeInsurance and my insurer may collect and use my personal details, details of the insured item, and any claim information and documents to quote, issue and service my policy, take payment, handle claims and send me policy messages.',
    'My data is shared with the insurer, the seller, and payment and technology providers, some of which store or process it outside Nigeria.',
    'Claim documents are checked for inconsistencies by a third-party AI service. The AI does not decide claims; a person does.',
    `I can ask to see, correct or delete my data, or withdraw this consent, by writing to ${privacyEmail}. Withdrawal may affect how my policy can be serviced.`,
  ].join('\n\n');
