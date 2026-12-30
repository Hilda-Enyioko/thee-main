import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import './App.css';
import { SessionProvider } from './context/SessionContext';
import { RequireApproved, RequireKind, RequireOrgAdmin } from './routes/guards';
import PortalShell from './components/PortalShell';

import Landing from './pages/Landing';
import Login from './pages/public/Login';
import PortalChooser from './pages/public/PortalChooser';
import Onboard from './pages/public/Onboard';
import { AcceptInvite, ForgotPassword, ResetPassword } from './pages/public/PasswordPages';
import { PaymentCancelled, PaymentComplete, VerifyPolicy } from './pages/public/PublicPages';

import Overview from './pages/org/Overview';
import Kyc from './pages/org/Kyc';
import Profile from './pages/org/Profile';
import Team from './pages/org/Team';
import Account from './pages/Account';

import Products, { NewProduct } from './pages/provider/Products';
import ProductDetail from './pages/provider/ProductDetail';
import AccessInbox from './pages/provider/AccessInbox';
import ProviderPolicies from './pages/provider/Policies';
import { StaffClaimDetail, StaffClaims } from './pages/staff/StaffClaims';
import { ProviderClaimDetail, ProviderClaims } from './pages/provider/Claims';
import Balance from './pages/org/Balance';

import Catalogue from './pages/distributor/Catalogue';
import MyRequests from './pages/distributor/MyRequests';
import Customers from './pages/distributor/Customers';
import Sell from './pages/distributor/Sell';
import QuoteView from './pages/distributor/QuoteView';
import ApiKeys from './pages/distributor/ApiKeys';
import Policies from './pages/distributor/Policies';
import Webhooks from './pages/distributor/Webhooks';
import PolicyDetail from './pages/distributor/PolicyDetail';
import DistributorClaims from './pages/distributor/Claims';
import FileClaim from './pages/distributor/FileClaim';
import DistributorClaimDetail from './pages/distributor/ClaimDetail';

import KycQueue from './pages/staff/KycQueue';
import AccessGrants from './pages/staff/AccessGrants';
import StaffAccounts from './pages/staff/StaffAccounts';
import StaffPolicies from './pages/staff/StaffPolicies';
import StaffPayments from './pages/staff/StaffPayments';
import StaffLedger from './pages/staff/StaffLedger';

function NotFound() {
  return (
    <div className="boot-screen">
      <h1>Page not found</h1>
      <Link className="portal-button" to="/">Go home</Link>
    </div>
  );
}

export default function App() {
  return (
    <SessionProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<PortalChooser mode="login" />} />
          <Route path="/onboard" element={<PortalChooser mode="onboard" />} />
          <Route path="/onboard/provider" element={<Onboard kind="provider" />} />
          <Route path="/onboard/distributor" element={<Onboard kind="distributor" />} />
          <Route path="/provider/login" element={<Login kind="provider" />} />
          <Route path="/distributor/login" element={<Login kind="distributor" />} />
          <Route path="/staff/login" element={<Login kind="staff" />} />
          <Route path="/provider/forgot-password" element={<ForgotPassword kind="provider" />} />
          <Route path="/distributor/forgot-password" element={<ForgotPassword kind="distributor" />} />
          <Route path="/staff/forgot-password" element={<ForgotPassword kind="staff" />} />
          <Route path="/accept-invite" element={<AcceptInvite />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify" element={<VerifyPolicy />} />
          <Route path="/verify/:number" element={<VerifyPolicy />} />
          <Route path="/payment/complete" element={<PaymentComplete />} />
          <Route path="/payment/cancelled" element={<PaymentCancelled />} />

          <Route element={<RequireKind kind="provider" />}>
            <Route path="/provider" element={<PortalShell />}>
              <Route index element={<Overview />} />
              <Route path="kyc" element={<Kyc />} />
              <Route path="profile" element={<Profile />} />
              <Route path="account" element={<Account />} />
              <Route element={<RequireOrgAdmin />}><Route path="team" element={<Team />} /></Route>
              <Route element={<RequireApproved />}>
                <Route path="products" element={<Products />} />
                <Route element={<RequireOrgAdmin />}><Route path="products/new" element={<NewProduct />} /></Route>
                <Route path="products/:id" element={<ProductDetail />} />
                <Route path="access" element={<AccessInbox />} />
                <Route path="policies" element={<ProviderPolicies />} />
                <Route path="claims" element={<ProviderClaims />} />
                <Route path="claims/:id" element={<ProviderClaimDetail />} />
                <Route element={<RequireOrgAdmin />}><Route path="balance" element={<Balance />} /></Route>
              </Route>
            </Route>
          </Route>

          <Route element={<RequireKind kind="distributor" />}>
            <Route path="/distributor" element={<PortalShell />}>
              <Route index element={<Overview />} />
              <Route path="kyc" element={<Kyc />} />
              <Route path="profile" element={<Profile />} />
              <Route path="account" element={<Account />} />
              <Route path="catalogue" element={<Catalogue />} />
              <Route element={<RequireOrgAdmin />}><Route path="team" element={<Team />} /></Route>
              <Route element={<RequireApproved />}>
                <Route path="access" element={<MyRequests />} />
                <Route path="customers" element={<Customers />} />
                <Route path="sell" element={<Sell />} />
                <Route path="quotes/:id" element={<QuoteView />} />
                <Route path="policies" element={<Policies />} />
                <Route path="policies/:id" element={<PolicyDetail />} />
                <Route path="claims" element={<DistributorClaims />} />
                <Route path="claims/new" element={<FileClaim />} />
                <Route path="claims/:id" element={<DistributorClaimDetail />} />
                <Route element={<RequireOrgAdmin />}><Route path="balance" element={<Balance />} /></Route>
                <Route element={<RequireOrgAdmin />}>
                  <Route path="api-keys" element={<ApiKeys />} />
                  <Route path="webhooks" element={<Webhooks />} />
                </Route>
              </Route>
            </Route>
          </Route>

          <Route element={<RequireKind kind="staff" />}>
            <Route path="/staff" element={<PortalShell />}>
              <Route index element={<KycQueue />} />
              <Route path="access" element={<AccessGrants />} />
              <Route path="accounts" element={<StaffAccounts />} />
              <Route path="policies" element={<StaffPolicies />} />
              <Route path="payments" element={<StaffPayments />} />
              <Route path="ledger" element={<StaffLedger />} />
              <Route path="claims" element={<StaffClaims />} />
              <Route path="claims/:id" element={<StaffClaimDetail />} />
              <Route path="account" element={<Account />} />
            </Route>
          </Route>

          {/* Old paths from the previous portal */}
          <Route path="/kyc" element={<Navigate to="/login" replace />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </SessionProvider>
  );
}
