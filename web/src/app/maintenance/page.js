import SitePage from '@/components/errors/SitePage';
import MaintenanceView from '@/components/errors/MaintenanceView';

// The site's status page, and where every page goes while MAINTENANCE_MODE is
// on (see next.config.mjs). Read per request, so the switch is what decides.
export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Status',
  robots: { index: false },
};

const isOn = (v) => ['1', 'on', 'true', 'yes'].includes(String(v || '').trim().toLowerCase());

export default function MaintenancePage() {
  return (
    <SitePage>
      <MaintenanceView planned={isOn(process.env.MAINTENANCE_MODE)} />
    </SitePage>
  );
}
