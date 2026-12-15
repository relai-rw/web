'use client';

import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { Banner, PageHeader, Panel } from '@/components/ui';
import { PanelError, PanelSkeleton } from '@/components/overview/panels';
import { usePolled } from '@/components/overview/data';
import { getDeviceItems, getVatSummary, monthOf, monthWindow } from '@/components/tax/data';
import { TaxTabs } from '@/components/tax/figures';
import { useDevice, useLastSigned } from '@/components/tax/hooks';
import { ConnectionList, DeviceForm, ItemsTable } from '@/components/tax/settings';
import { useAuthStore } from '@/store/auth-store';
import { useStationStore } from '@/store/station-store';

/** Tax and EBM · EBM settings: how this station sends its sales to RRA. */
export default function EbmSettingsPage() {
  const { currentStation } = useStationStore();
  const user = useAuthStore((s) => s.user);
  // Setting up and pausing are the company admin's (and the platform admin's); a manager reads.
  // A station manager sets up their own station; the API refuses any other.
  const canEdit = user?.role === 'ADMIN' || user?.role === 'MANAGER' || user?.role === 'SUPERADMIN';
  const stationId = currentStation?.id ?? null;
  const [now] = useState(() => Date.now());
  const [notice, setNotice] = useState<string | null>(null);
  const [companyTin, setCompanyTin] = useState<string | null>(null);

  const { device, error: deviceError, reload } = useDevice(stationId);
  const lastSigned = useLastSigned(stationId, device?.status === 'active');
  const items = usePolled(stationId ? `ebm-items-${stationId}` : null, () => getDeviceItems(stationId!), 300_000);
  const month = monthOf(now);
  const summary = usePolled(stationId ? `ebm-month-${stationId}-${month}` : null, () => getVatSummary({ station_id: stationId!, ...monthWindow(month) }), 300_000);

  const companyId = user?.role === 'SUPERADMIN' ? currentStation?.companyId : user?.companyId;
  useEffect(() => {
    if (!companyId) return;
    let live = true;
    api
      .get(`/companies/${companyId}`)
      .then((r) => live && setCompanyTin(((r.data as { tax_id?: string | null })?.tax_id ?? null) || null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [companyId]);

  if (!stationId || !currentStation) {
    return <PageHeader title="EBM settings" description="Choose a station in the sidebar to see its EBM device." />;
  }

  return (
    <>
      <PageHeader title="EBM settings" description={`${currentStation.name} · how this station sends its sales to RRA`} />
      <TaxTabs />
      {notice ? <Banner tone="success" title={notice} /> : null}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Panel title="This station’s EBM device" meta="Set up once per station with the details RRA gives you" className="xl:col-span-2">
          {deviceError && device === undefined ? (
            <PanelError message="The station’s EBM device could not be loaded." onRetry={reload} />
          ) : device === undefined ? (
            <PanelSkeleton rows={6} />
          ) : (
            <DeviceForm
              key={`${stationId}-${device?.updated_at ?? 'none'}`}
              stationId={stationId}
              device={device}
              companyTin={companyTin}
              canEdit={canEdit}
              onSaved={(_, message) => {
                setNotice(message);
                reload();
                items.reload();
              }}
            />
          )}
        </Panel>
        <Panel title="Connection" meta="What RRA answered" className="xl:self-start">
          {device === undefined ? (
            <PanelSkeleton rows={5} />
          ) : (
            <ConnectionList device={device} lastSigned={lastSigned} month={summary.data?.ebm ?? null} />
          )}
        </Panel>
      </div>

      <Panel title="Products registered with RRA" meta="Each product is an EBM item; its tax type comes from the platform’s tax types" padded={false}>
        {items.error && !items.data ? (
          <div className="p-5">
            <PanelError message="The products could not be loaded." onRetry={items.reload} />
          </div>
        ) : !items.data ? (
          <div className="p-5">
            <PanelSkeleton rows={3} />
          </div>
        ) : (
          <ItemsTable items={items.data} />
        )}
      </Panel>
    </>
  );
}
