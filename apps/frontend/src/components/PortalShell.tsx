import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useSession } from '../context/SessionContext';
import { label, orgName } from '../lib/format';
import type { Kind } from '../lib/session';
import type { DistributorType, OrgStatus } from '../lib/types';
import '../styles/portal.css';

interface NavItem { to: string; label: string; end?: boolean }

function navFor(kind: Kind, status: OrgStatus | undefined, isAdmin: boolean, staffRole: string | null, orgType?: DistributorType): NavItem[] {
  if (kind === 'staff') {
    return [
      { to: '/staff', label: 'KYC review', end: true },
      { to: '/staff/access', label: 'Access grants' },
      ...(staffRole === 'SUPER_ADMIN' || staffRole === 'ADMIN' || staffRole === 'SUPPORT' ? [{ to: '/staff/policies', label: 'Policies' }, { to: '/staff/claims', label: 'Claims' }] : []),
      ...(staffRole === 'SUPER_ADMIN' || staffRole === 'ADMIN' ? [{ to: '/staff/payments', label: 'Payments' }, { to: '/staff/ledger', label: 'Ledger' }] : []),
      ...(staffRole === 'SUPER_ADMIN' ? [{ to: '/staff/accounts', label: 'Staff accounts' }] : []),
      { to: '/staff/account', label: 'My account' },
    ];
  }
  const root = `/${kind}`;
  const approved = status === 'APPROVED';
  const needsKyc = status === 'PENDING_KYC' || status === 'REJECTED';
  const items: NavItem[] = [{ to: root, label: 'Overview', end: true }];
  if (needsKyc) items.push({ to: `${root}/kyc`, label: 'Verification' });
  if (kind === 'provider' && approved) {
    items.push({ to: `${root}/products`, label: 'Products' }, { to: `${root}/access`, label: 'Access requests' }, { to: `${root}/policies`, label: 'Policies' }, { to: `${root}/claims`, label: 'Claims' });
  }
  if (kind === 'distributor') {
    items.push({ to: `${root}/catalogue`, label: 'Catalogue' });
    if (approved) items.push({ to: `${root}/access`, label: 'My requests' }, { to: `${root}/sell`, label: 'New quote' }, { to: `${root}/policies`, label: 'Policies' }, { to: `${root}/claims`, label: 'Claims' }, { to: `${root}/customers`, label: 'Customers' });
    if (approved && isAdmin && orgType === 'API_PARTNER') items.push({ to: `${root}/api-keys`, label: 'API keys' }, { to: `${root}/webhooks`, label: 'Webhooks' });
  }
  if (approved && isAdmin) items.push({ to: `${root}/balance`, label: 'Balance' });
  if (isAdmin) items.push({ to: `${root}/team`, label: 'Team' });
  items.push({ to: `${root}/profile`, label: 'Profile' }, { to: `${root}/account`, label: 'My account' });
  return items;
}

const KIND_LABEL: Record<Kind, string> = {
  staff: 'TheeInsurance staff',
  provider: 'Insurance provider',
  distributor: 'Distribution partner',
};

export default function PortalShell() {
  const { kind, org, viewer, isAdmin, suspended, logout } = useSession();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  if (!kind) return null;

  const items = suspended ? [] : navFor(kind, org?.status, isAdmin, viewer?.role ?? null, org?.type);
  const name = kind === 'staff' ? viewer?.fullName ?? 'Staff' : org ? orgName(org) : viewer?.fullName ?? 'Your organisation';
  const sub = kind === 'staff'
    ? viewer?.role ? label(viewer.role) : KIND_LABEL.staff
    : org?.type ? `${KIND_LABEL[kind]} · ${org.type === 'DEALER_SHOP' ? 'Dealer or shop' : 'API partner'}` : KIND_LABEL[kind];

  const signOut = () => { logout(); navigate(`/${kind}/login`, { replace: true }); };

  return (
    <div className="portal-shell">
      <aside className={`portal-rail ${menuOpen ? 'open' : ''}`}>
        <NavLink className="portal-brand" to={`/${kind}`} aria-label="TheeInsurance home"><img src="/logo.png" alt="TheeInsurance" width={148} height={33} /></NavLink>
        <nav aria-label="Portal navigation" onClick={() => setMenuOpen(false)}>
          {items.map((i) => <NavLink key={i.to} to={i.to} end={i.end}>{i.label}</NavLink>)}
        </nav>
        <div className="portal-rail-foot">
          <span className="portal-status-dot" />
          {kind === 'staff' ? 'Staff console' : org ? label(org.status) : 'Partner portal'}
        </div>
      </aside>
      <main className="portal-main">
        <header className="portal-topbar">
          <button type="button" className="portal-menu-toggle" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen} aria-label="Toggle navigation">☰</button>
          <div className="portal-kind">{KIND_LABEL[kind]}</div>
          <div className="portal-user">
            <span className="portal-avatar">{name.slice(0, 1).toUpperCase()}</span>
            <div><strong>{name}</strong><small>{sub}</small></div>
            <button type="button" className="portal-button secondary" onClick={signOut}>Log out</button>
          </div>
        </header>
        <section className="portal-content">
          {suspended ? <SuspendedScreen /> : <Outlet />}
        </section>
      </main>
    </div>
  );
}

export function PageHeader({ eyebrow, title, actions }: { eyebrow?: string; title: string; actions?: ReactNode }) {
  return (
    <div className="ui-page-head">
      <div>
        {eyebrow ? <p className="portal-eyebrow">{eyebrow}</p> : null}
        <h1>{title}</h1>
      </div>
      {actions ? <div className="ui-card-actions">{actions}</div> : null}
    </div>
  );
}

function SuspendedScreen() {
  return (
    <div className="ui-status-screen">
      <p className="portal-eyebrow">Organisation suspended</p>
      <h1>Access is paused</h1>
      <p>Your organisation has been suspended, so the portal is unavailable for now. Contact TheeInsurance support to find out more.</p>
      <a className="portal-button secondary" href="mailto:contact@theeinsurance.com.ng">Contact support</a>
    </div>
  );
}
