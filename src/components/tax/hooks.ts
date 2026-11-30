'use client';

import { usePolled } from '@/components/overview/data';
import { getDevices, getLastSigned, type EbmDevice } from './data';

/** The station's EBM device (null when it has none), refreshed every two minutes. */
export function useDevice(stationId: string | null) {
  const devices = usePolled(stationId ? `ebm-devices-${stationId}` : null, getDevices, 120_000);
  const device: EbmDevice | null | undefined = devices.data
    ? (devices.data.find((d) => d.station_id === stationId) ?? null)
    : undefined;
  return { device, loading: devices.data === null && !devices.error, error: devices.error, reload: devices.reload };
}

/** When RRA last signed a receipt for a connected station. */
export function useLastSigned(stationId: string | null, connected: boolean) {
  const last = usePolled(stationId && connected ? `ebm-last-${stationId}` : null, () => getLastSigned(stationId!), 120_000);
  return last.data ?? null;
}
