import { http } from './http';
import type {
  ApiKey, CatalogueItem, Claim, ClaimDocument, ClaimPayee, ClaimStatus, DeliveryStatus, FileClaimBody, LedgerAccount, LedgerEntry, SignedUrl, WebhookDelivery, CreatedApiKey, Customer, KeyMode, LedgerRow, PaymentLink, PaymentStatus, Policy, PolicyAsset,
  PolicyStatus, PublicPolicy, SavedWebhook, StaffPayment, WebhookEndpoint, CursorPage, DistributorQuote, Me, SellableProduct, UpsertCustomerBody, CreatePlanBody, CreateProductBody, GadgetRisk, Grant, GrantStatus, KycDocKind, Member,
  MotorRisk, OnboardBody, OrgForReview, OrgMe, OrgRole, OrgStatus, OrgView, Paginated, Plan, Product,
  ProfileBody, Quote, StaffAccount, StaffRole, TokenPair, UploadTicket, UpdateProductBody, UserStatus,
} from './types';
import type { Kind } from './session';

const data = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export type OrgKind = Exclude<Kind, 'staff'>;
const base = (k: OrgKind) => (k === 'provider' ? '/providers' : '/distributors');

export interface PageQuery { page?: number; limit?: number }
export interface PolicyQuery { status?: PolicyStatus; mode?: KeyMode; cursor?: string; limit?: number; search?: string }
export interface ClaimQuery { status?: ClaimStatus; mode?: KeyMode; cursor?: string; limit?: number }
export interface EntryQuery { mode?: KeyMode; account?: LedgerAccount; partyId?: string; cursor?: string; limit?: number }

// PDFs that need the Authorization header, so a plain link cannot fetch them.
const blob = (url: string) => http.get<Blob>(url, { responseType: 'blob' }).then((r) => r.data);

export const authApi = {
  login: (kind: Kind, email: string, password: string) =>
    data(http.post<TokenPair>(`/auth/${kind}/login`, { email, password })),
  me: () => data(http.get<Me>('/auth/me')),
  // Same reply whether or not the account exists.
  forgotPassword: (kind: Kind, email: string) =>
    data(http.post<{ message: string }>(`/auth/${kind}/forgot-password`, { email })),
  acceptInvite: (token: string, password: string) =>
    data(http.post<{ message: string }>('/auth/accept-invite', { token, password })),
  // A wrong current password is a 400, so it never triggers a token refresh.
  changePassword: (currentPassword: string, newPassword: string) =>
    data(http.post<TokenPair>('/auth/change-password', { currentPassword, newPassword })),
  resetPassword: (token: string, password: string) =>
    data(http.post<{ message: string }>('/auth/reset-password', { token, password })),
};

// Endpoints providers and distributors share, under their own path prefix.
export const orgApi = {
  onboard: (k: OrgKind, body: OnboardBody) => data(http.post<OrgView>(`${base(k)}/onboard`, body)),
  me: (k: OrgKind) => data(http.get<OrgMe>(`${base(k)}/me`)),
  signUpload: (k: OrgKind, kind: KycDocKind) =>
    data(http.post<UploadTicket>(`${base(k)}/uploads/sign`, { kind })),
  submitKyc: (k: OrgKind, body: { details: Record<string, unknown>; documents: { kind: KycDocKind; publicId: string }[] }) =>
    data(http.post<{ status: OrgStatus }>(`${base(k)}/kyc`, body)),
  updateProfile: (k: OrgKind, body: ProfileBody) => data(http.patch<OrgView>(`${base(k)}/profile`, body)),
  team: (k: OrgKind) => data(http.get<Member[]>(`${base(k)}/team`)),
  // The server emails the new member an invite link; they set their own password.
  addMember: (k: OrgKind, body: { fullName: string; email: string; role: OrgRole }) =>
    data(http.post<Member>(`${base(k)}/team`, body)),
  resendInvite: (k: OrgKind, id: string) =>
    data(http.post<{ status: 'INVITED' }>(`${base(k)}/team/${id}/resend-invite`)),
  deactivate: (k: OrgKind, id: string) => data(http.post<Member>(`${base(k)}/team/${id}/deactivate`)),
  reactivate: (k: OrgKind, id: string) => data(http.post<Member>(`${base(k)}/team/${id}/reactivate`)),
};

export const providerApi = {
  products: () => data(http.get<Product[]>('/providers/products')),
  product: (id: string) => data(http.get<Product>(`/providers/products/${id}`)),
  createProduct: (body: CreateProductBody) => data(http.post<Product>('/providers/products', body)),
  updateProduct: (id: string, body: UpdateProductBody) => data(http.patch<Product>(`/providers/products/${id}`, body)),
  addPlan: (id: string, body: CreatePlanBody) => data(http.post<Plan>(`/providers/products/${id}/plans`, body)),
  setPlanActive: (id: string, planId: string, active: boolean) =>
    data(http.patch<Plan>(`/providers/products/${id}/plans/${planId}`, { active })),
  quote: (id: string, planId: string, risk: MotorRisk | GadgetRisk) =>
    data(http.post<Quote>(`/providers/products/${id}/plans/${planId}/quote`, { risk })),
  accessRequests: (q: PageQuery & { status?: GrantStatus }) =>
    data(http.get<Paginated<Grant>>('/providers/access-requests', { params: clean(q) })),
  reviewAccess: (id: string, body: { decision: 'APPROVED' | 'REJECTED'; commissionBps?: number; note?: string }) =>
    data(http.patch<Grant>(`/providers/access-requests/${id}`, body)),
  revokeAccess: (id: string, note: string) =>
    data(http.post<Grant>(`/providers/access-requests/${id}/revoke`, { note })),
};

export const distributorApi = {
  catalogue: () => data(http.get<CatalogueItem[]>('/distributors/catalogue')),
  requestAccess: (productId: string) => data(http.post<Grant>('/distributors/access-requests', { productId })),
  accessRequests: (q: PageQuery & { status?: GrantStatus }) =>
    data(http.get<Paginated<Grant>>('/distributors/access-requests', { params: clean(q) })),
  // Same email updates the customer; omitted phone/externalId keep their values.
  upsertCustomer: (body: UpsertCustomerBody) => data(http.put<Customer>('/distributors/customers', body)),
  customers: (q: { email?: string; externalId?: string; cursor?: string; limit?: number }) =>
    data(http.get<CursorPage<Customer>>('/distributors/customers', { params: clean(q) })),
  customer: (id: string) => data(http.get<Customer>(`/distributors/customers/${id}`)),
  sellableProduct: (id: string) => data(http.get<SellableProduct>(`/distributors/products/${id}`)),
  createQuote: (body: { productId: string; planId: string; customerId: string; risk: MotorRisk | GadgetRisk }) =>
    data(http.post<DistributorQuote>('/distributors/quotes', body)),
  quote: (id: string) => data(http.get<DistributorQuote>(`/distributors/quotes/${id}`)),
  // API keys are managed here with the user's login; the dashboard never calls
  // the API with a key.
  apiKeys: () => data(http.get<ApiKey[]>('/distributors/api-keys')),
  createApiKey: (mode: KeyMode) => data(http.post<CreatedApiKey>('/distributors/api-keys', { mode })),
  revokeApiKey: (id: string) => http.post<void>(`/distributors/api-keys/${id}/revoke`).then(() => undefined),
  // Sales and payment links need an Idempotency-Key: one per user action,
  // reused for retries of that same action (see lib/idempotency.ts).
  createPolicy: (body: { quoteId: string; asset: PolicyAsset }, idemKey: string) =>
    data(http.post<Policy>('/distributors/policies', body, { headers: { 'Idempotency-Key': idemKey } })),
  paymentLink: (policyId: string, idemKey: string) =>
    data(http.post<PaymentLink>(`/distributors/policies/${policyId}/payment`, undefined, { headers: { 'Idempotency-Key': idemKey } })),
  policies: (q: PolicyQuery) => data(http.get<CursorPage<Policy>>('/distributors/policies', { params: clean(q) })),
  policy: (id: string) => data(http.get<Policy>(`/distributors/policies/${id}`)),
  certificate: (id: string) => blob(`/distributors/policies/${id}/certificate`),
  ledger: (mode: KeyMode = 'LIVE') => data(http.get<LedgerRow[]>('/distributors/ledger', { params: { mode } })),
  // No endpoint reads the saved URL back; the secret comes only from these.
  // 404 when nothing is saved for this mode.
  webhook: (mode: KeyMode) => data(http.get<SavedWebhook>('/distributors/webhook', { params: { mode } })),
  saveWebhook: (mode: KeyMode, url: string) => data(http.put<WebhookEndpoint>('/distributors/webhook', { mode, url })),
  rotateWebhook: (mode: KeyMode) => data(http.post<WebhookEndpoint>('/distributors/webhook/rotate', { mode })),
};

export const providerPolicyApi = {
  policies: (q: PolicyQuery) => data(http.get<CursorPage<Policy>>('/providers/policies', { params: clean(q) })),
  policy: (id: string) => data(http.get<Policy>(`/providers/policies/${id}`)),
  certificate: (id: string) => blob(`/providers/policies/${id}/certificate`),
  ledger: (mode: KeyMode = 'LIVE') => data(http.get<LedgerRow[]>('/providers/ledger', { params: { mode } })),
};

export const publicApi = {
  verify: (number: string) => data(http.get<PublicPolicy>(`/public/policies/${encodeURIComponent(number)}`)),
};

export type ReviewTarget = 'providers' | 'distributors';

export const staffApi = {
  kycQueue: (t: ReviewTarget, q: PageQuery & { status?: OrgStatus }) =>
    data(http.get<Paginated<OrgForReview>>(`/staff/kyc/${t}`, { params: clean(q) })),
  decideKyc: (t: ReviewTarget, id: string, body: { decision: 'APPROVED' | 'REJECTED'; note?: string }) =>
    data(http.patch<OrgView>(`/staff/kyc/${t}/${id}`, body)),
  documentUrl: (publicId: string, format: string) =>
    data(http.get<{ url: string; expiresAt: string }>('/staff/kyc/documents/url', { params: { publicId, format } })),
  grants: (q: PageQuery & { status?: GrantStatus; providerId?: string; distributorId?: string }) =>
    data(http.get<Paginated<Grant>>('/staff/distributor-access', { params: clean(q) })),
  revokeGrant: (id: string, note: string) => data(http.post<Grant>(`/staff/distributor-access/${id}/revoke`, { note })),
  // Suspend moves APPROVED → SUSPENDED and reinstate the reverse. kind is
  // 'provider' or 'distributor' (singular).
  suspendOrg: (kind: OrgKind, id: string, note: string) =>
    data(http.post<OrgView>(`/staff/organisations/${kind}/${id}/suspend`, { note })),
  reinstateOrg: (kind: OrgKind, id: string, note?: string) =>
    data(http.post<OrgView>(`/staff/organisations/${kind}/${id}/reinstate`, note ? { note } : {})),
  setProviderAdapter: (id: string, adapterKey: string) =>
    data(http.patch<{ id: string; adapterKey: string }>(`/staff/providers/${id}/adapter`, { adapterKey })),
  accounts: () => data(http.get<StaffAccount[]>('/staff/accounts')),
  policies: (q: PolicyQuery) => data(http.get<CursorPage<Policy>>('/staff/policies', { params: clean(q) })),
  policy: (id: string) => data(http.get<Policy>(`/staff/policies/${id}`)),
  retryIssue: (id: string) => http.post<void>(`/staff/policies/${id}/retry-issue`).then(() => undefined),
  // A plain array of up to 20; the next page's cursor is the last item's id.
  payments: (q: { status?: PaymentStatus; cursor?: string }) =>
    data(http.get<StaffPayment[]>('/staff/payments', { params: clean(q) })),
  recordRefund: (policyId: string, reference: string) =>
    http.post<void>(`/staff/policies/${policyId}/refunded`, { reference }).then(() => undefined),
  ledger: (mode: KeyMode = 'LIVE') => data(http.get<LedgerRow[]>('/staff/ledger', { params: { mode } })),
  recordSettlement: (body: { mode: KeyMode; partyType: 'provider' | 'distributor'; partyId: string; amount: string; reference: string }) =>
    http.post<void>('/staff/settlements', body).then(() => undefined),
  // The server emails an invite link; the new staff member sets their own password.
  createAccount: (body: { email: string; fullName: string; role: StaffRole }) =>
    data(http.post<StaffAccount>('/staff/accounts', body)),
  resendStaffInvite: (id: string) =>
    data(http.post<{ status: 'INVITED' }>(`/staff/accounts/${id}/resend-invite`)),
  setAccountStatus: (id: string, status: UserStatus) =>
    data(http.patch<StaffAccount>(`/staff/accounts/${id}/status`, { status })),
};

// Query params: drop empty values so the server's strict validation never
// sees an empty string for an enum or UUID filter.
export function clean<T extends object>(q: T): T {
  return Object.fromEntries(Object.entries(q).filter(([, v]) => v !== '' && v !== undefined && v !== null)) as T;
}

// ── Phase 4: claims ──
// File links and receipts last 5 minutes and every request is logged: fetch
// them on click, never store them.
export const distributorClaimsApi = {
  file: (body: FileClaimBody, idemKey: string) =>
    data(http.post<Claim>('/distributors/claims', body, { headers: { 'Idempotency-Key': idemKey } })),
  list: (q: ClaimQuery) => data(http.get<CursorPage<Claim>>('/distributors/claims', { params: clean(q) })),
  get: (id: string) => data(http.get<Claim>(`/distributors/claims/${id}`)),
  signUpload: (id: string) => data(http.post<UploadTicket>(`/distributors/claims/${id}/uploads/sign`)),
  addDocument: (id: string, item: string, publicId: string) =>
    data(http.post<ClaimDocument>(`/distributors/claims/${id}/documents`, { item, publicId })),
  submit: (id: string) => data(http.post<Claim>(`/distributors/claims/${id}/submit`)),
  withdraw: (id: string) => data(http.post<Claim>(`/distributors/claims/${id}/withdraw`)),
  documentUrl: (id: string, docId: string) => data(http.get<SignedUrl>(`/distributors/claims/${id}/documents/${docId}/url`)),
  receiptUrl: (id: string) => data(http.get<SignedUrl>(`/distributors/claims/${id}/receipt`)),
};

export const providerClaimsApi = {
  list: (q: ClaimQuery) => data(http.get<CursorPage<Claim>>('/providers/claims', { params: clean(q) })),
  get: (id: string) => data(http.get<Claim>(`/providers/claims/${id}`)),
  decide: (id: string, body: { decision: 'APPROVED'; amount: string; note?: string } | { decision: 'DECLINED'; note: string }) =>
    data(http.post<Claim>(`/providers/claims/${id}/decision`, body)),
  documentUrl: (id: string, docId: string) => data(http.get<SignedUrl>(`/providers/claims/${id}/documents/${docId}/url`)),
  receiptUrl: (id: string) => data(http.get<SignedUrl>(`/providers/claims/${id}/receipt`)),
};

export const staffClaimsApi = {
  list: (q: ClaimQuery) => data(http.get<CursorPage<Claim>>('/staff/claims', { params: clean(q) })),
  get: (id: string) => data(http.get<Claim>(`/staff/claims/${id}`)),
  documentUrl: (id: string, docId: string) => data(http.get<SignedUrl>(`/staff/claims/${id}/documents/${docId}/url`)),
  receiptUrl: (id: string) => data(http.get<SignedUrl>(`/staff/claims/${id}/receipt`)),
  repairRedirect: (id: string, body: { name: string; address: string }) => data(http.post<Claim>(`/staff/claims/${id}/repair-redirect`, body)),
  confirmFunds: (id: string, body: { amount: string; reference: string }) => data(http.post<Claim>(`/staff/claims/${id}/funds`, body)),
  // Every view is logged: call only when the payment screen opens, never cache.
  payee: (id: string) => data(http.get<ClaimPayee>(`/staff/claims/${id}/payee`)),
  signReceipt: (id: string) => data(http.post<UploadTicket>(`/staff/claims/${id}/receipt/sign`)),
  payout: (id: string, body: { receiptPublicId: string; reference: string; payeeVerified: true; repairConfirmed?: boolean }) =>
    data(http.post<Claim>(`/staff/claims/${id}/payout`, body)),
};

// ── Phase 4: history ──
export const ledgerHistoryApi = {
  provider: (q: EntryQuery) => data(http.get<CursorPage<LedgerEntry>>('/providers/ledger/entries', { params: clean(q) })),
  distributor: (q: EntryQuery) => data(http.get<CursorPage<LedgerEntry>>('/distributors/ledger/entries', { params: clean(q) })),
  staff: (q: EntryQuery) => data(http.get<CursorPage<LedgerEntry>>('/staff/ledger/entries', { params: clean(q) })),
};

export const webhookDeliveriesApi = {
  list: (q: { mode?: KeyMode; status?: DeliveryStatus; cursor?: string; limit?: number }) =>
    data(http.get<CursorPage<WebhookDelivery>>('/distributors/webhook/deliveries', { params: clean(q) })),
};
