import Image from 'next/image';
import { CircleStop, Zap } from 'lucide-react';
import { cx } from '@/lib/cx';
import evPhoto from '@/assets/photos/ev-charging.jpg';

/**
 * The hero's picture: a driver beside his car on a station charger, and on wide
 * screens the attendant app's charge screen on a phone in front of the photo.
 * The photo is an AI-generated stand-in until real pilot-station photography
 * replaces it.
 *
 * The phone copies relai-mobile's charge screen (app/charging-session.tsx) part
 * for part, at the app's own size (390 wide) and scaled into the frame: the
 * connector and its status, kWh and RWF so far, the live readings the charger
 * sends, and the Stop charging button. Its figures are sample data that add up:
 * 32.40 kWh at RWF 500 per kWh is RWF 16,200, and 402.5 V at 144.6 A is 58.2 kW.
 */
export function HeroVisual() {
  return (
    // The design's frame on wide screens: 560 by 672 (the phone's full height), the photo 600 wide from the
    // left, the phone overlapping it at 420. Between 1280 and 1440 wide it is scaled down to stay on screen.
    // Below that the photo alone sits under the text.
    <div className="relative xl:h-168 xl:w-140 xl:origin-top-left xl:max-[1439px]:scale-[0.88]">
      <div className="relative aspect-square overflow-hidden rounded-16 sm:aspect-4/3 xl:absolute xl:top-14 xl:left-0 xl:aspect-auto xl:h-130 xl:w-150">
        <Image
          src={evPhoto}
          alt="A driver smiles at his phone beside his white electric car, plugged into a charger at a station at dusk"
          fill
          priority
          placeholder="blur"
          sizes="(min-width: 1280px) 600px, (min-width: 768px) 90vw, 100vw"
          // The right of the photo: the driver, the cable in the car and the charger.
          className="object-cover object-[100%_50%]"
        />
      </div>

      <div
        role="img"
        aria-label="The attendant app's charge screen: Charger 1, connector 2, charging. 32.40 kWh and RWF 16,200 so far, at 58.2 kW, battery at 64 percent, started from the Relai app 34 minutes ago, with a Stop charging button"
        className="absolute top-50 left-105 hidden h-117.5 w-60 rounded-[calc(var(--radius-16)*2.125)] bg-sidebar-surface p-1.5 xl:block"
      >
        <div data-theme="light" className="h-full overflow-hidden rounded-[calc(var(--radius-14)*2)] bg-bg text-text">
          {/* The app's screen at 390 wide, scaled to the 228 the frame leaves. */}
          <div aria-hidden className="flex w-97.5 origin-top-left scale-[0.5846] flex-col gap-5 px-5 pt-3">
            <ChargeScreen />
          </div>
        </div>
      </div>
    </div>
  );
}

const READINGS = [
  ['Price per kWh', 'RWF 500'],
  ['Power', '58.2 kW'],
  ['Battery', '64%'],
  ['Voltage', '402.5 V'],
  ['Current', '144.6 A'],
  ['Started', '08:41'],
  ['Started from', 'The Relai app'],
  ['Charging for', '0:34'],
] as const;

/** relai-mobile app/charging-session.tsx, drawn with the same tokens. */
function ChargeScreen() {
  return (
    <>
      <div className="flex min-h-11 items-center justify-between">
        <span className="text-28 font-semibold tracking-n10">Charge</span>
        <span className="text-17 font-medium text-link">Back</span>
      </div>

      <div className="flex flex-col items-start gap-2">
        <span className="text-20 font-semibold">Charger 1 · connector 2</span>
        <span className="inline-flex items-center gap-1.5 rounded-chip bg-info-tint px-2.5 py-1 text-14 font-medium text-info">
          <Zap size={14} />
          Charging
        </span>
      </div>

      <div className="flex gap-2.5">
        <Stat label="kWh" value="32.40" unit="so far" />
        <Stat label="RWF" value="16,200" unit="so far" />
      </div>

      <div className="flex flex-col gap-3 rounded-card-lg border border-border bg-surface p-4.5">
        {READINGS.map(([k, v], i) => (
          <span key={k} className={cx('flex items-center justify-between gap-3', i > 0 && 'border-t border-border pt-3')}>
            <span className="text-15 text-text-secondary">{k}</span>
            <span className="font-mono text-15 font-semibold">{v}</span>
          </span>
        ))}
      </div>

      <span className="flex h-13 items-center justify-center gap-2 rounded-control border border-border-strong bg-surface text-17 font-semibold">
        <CircleStop size={20} />
        Stop charging
      </span>
    </>
  );
}

/** relai-mobile Stat: a Mono caps label, the figure, a quiet unit line. */
function Stat({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-card border border-border bg-surface p-3.5">
      <span className="font-mono text-11 font-medium tracking-p80 text-text-muted uppercase">{label}</span>
      <span className="font-mono text-28 font-semibold tracking-n20 whitespace-nowrap">{value}</span>
      <span className="text-12 whitespace-nowrap text-text-muted">{unit}</span>
    </span>
  );
}
