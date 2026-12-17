import { Link } from 'react-router-dom';
import { useSession } from '../../context/SessionContext';
import { distributorApi } from '../../lib/api';
import { PageHeader } from '../../components/PortalShell';
import PolicyList from '../../components/PolicyList';
import { PageIntro } from '../../components/ui';

export default function Policies() {
  const { org } = useSession();
  const partner = org?.type === 'API_PARTNER';
  return (
    <>
      <PageHeader eyebrow="Selling" title="Policies" actions={<Link className="portal-button" to="/distributor/sell">New quote</Link>} />
      <PageIntro>
        Every policy you have sold, newest first.{partner ? ' Switch to Sandbox to see test sales made with a sandbox API key.' : ''} Open one to share its payment link or download the certificate.
      </PageIntro>
      <PolicyList
        fetch={distributorApi.policies}
        showMode={partner}
        emptyText={<Link className="portal-button secondary" to="/distributor/sell">Start a sale</Link>}
        actions={(p) => <Link className="portal-button secondary" to={`/distributor/policies/${p.id}`}>Open</Link>}
      />
    </>
  );
}
