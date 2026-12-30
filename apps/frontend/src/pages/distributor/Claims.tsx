import { Link } from 'react-router-dom';
import { distributorClaimsApi } from '../../lib/api';
import { PageHeader } from '../../components/PortalShell';
import { ClaimList } from '../../components/claims';
import { PageIntro } from '../../components/ui';

export default function DistributorClaims() {
  return (
    <>
      <PageHeader eyebrow="After the sale" title="Claims" actions={<Link className="portal-button" to="/distributor/claims/new">File a claim</Link>} />
      <PageIntro>Claims you have filed for your customers, newest first. Open one to add documents, follow its progress or see the payment receipt.</PageIntro>
      <ClaimList
        fetch={distributorClaimsApi.list}
        linkTo={(c) => `/distributor/claims/${c.id}`}
        emptyText={<>File a claim from an active policy. <Link to="/distributor/claims/new">File a claim</Link></>}
      />
    </>
  );
}
