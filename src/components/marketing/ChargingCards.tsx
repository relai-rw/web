import type { ReactNode } from 'react';
import { CircleCheck, CirclePause, Gauge, HandCoins, ListTree, Plug, Scale, ShieldAlert, Smartphone, TriangleAlert, Zap, type LucideIcon } from 'lucide-react';
import { cx } from '@/lib/cx';
import { Card } from './PlatformCards';

/**
 * The charging section's four cards and the three notes under them. Each card
 * pairs what Relai does for a charging station with a small picture of the
 * real screen; the pictures are sample data and are described in words for
 * assistive tech. Every claim matches relai-api's OCPP module: Connect a
 * charger, remote start and stop, payment from the charger's meter, the
 * delivered and sold check, faults and the message log.
 */
export function ChargingCards() {
  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:gap-y-13.5">
      <Card
        icon={Plug}
        title="Connect your OCPP 1.6J chargers"
        text="Add the charger in the dashboard with a name and its charge point ID. Relai gives you the address and a password to enter in the charger’s settings, and shows it as Online the moment it connects, with the vendor, model and firmware it reports."
        picture="Charger 1 in the dashboard: online, with its connection address and charge point ID, and two CCS connectors of 120 kW"
      >
        <span className="flex items-center justify-between gap-3">
          <span className="text-15 font-semibold">Charger 1</span>
          <Chip tone="success" icon={CircleCheck}>
            Online
          </Chip>
        </span>
        <div className="flex flex-col gap-2.5 rounded-12 border border-border bg-surface p-3.5">
          <Field label="URL" value="wss://api.relai.rw/ocpp" />
          <Field label="Charge point ID" value="KGL-CENTRAL-01" />
        </div>
        <span className="font-mono text-12 text-text-muted">2 connectors · CCS · 120 kW each</span>
      </Card>

      <Card
        icon={Smartphone}
        title="Start, watch and stop from the phone"
        text="Attendants start a charge from the app or at the charger, then follow it live: energy, power, voltage, current and the car’s battery, as the charger reports them. The attendants on shift are told when a charge finishes."
        picture="Two connectors on the attendant app: connector 1 charging at 61.0 kW with 41.8 kWh so far, connector 2 paused by the car at 18.2 kWh"
      >
        <Live name="Charger 1 · connector 1" status="Charging" icon={Zap} tone="info" kwh="41.8 kWh" note="61.0 kW · battery 52%" />
        <Live name="Charger 1 · connector 2" status="Paused by the car" icon={CirclePause} tone="warning" kwh="18.2 kWh" note="0.0 kW · battery 97%" />
      </Card>

      <Card
        icon={HandCoins}
        title="Paid for, every charge"
        text="The kWh and the amount come from the charger’s meter, and nobody can type over them. The attendant takes the payment in cash, MoMo or card, from a customer’s balance or voucher, or on a fleet’s account, and cannot end the shift with a charge left unpaid."
        picture="A finished charge on the app: collect RWF 12,312, with the ways to pay: cash, MoMo, card, balance, voucher and on account"
      >
        <span className="flex items-center gap-2.5 rounded-12 bg-warning-tint px-4 py-3.5">
          <HandCoins size={20} className="shrink-0 text-warning" />
          <span className="text-17 font-semibold text-warning">Finished. Collect RWF 12,312.</span>
        </span>
        <span className="flex flex-wrap gap-2">
          {[
            ['Cash', 'bg-pay-cash'],
            ['MoMo', 'bg-pay-momo'],
            ['Card', 'bg-pay-card'],
            ['Balance', 'bg-pay-account'],
            ['Voucher', 'bg-pay-voucher'],
            ['On account', 'bg-pay-account'],
          ].map(([label, dot]) => (
            <span key={label} className="inline-flex items-center gap-1.5 rounded-chip border border-border bg-surface px-2.5 py-1 text-13 font-medium">
              <span className={cx('size-2 rounded-full', dot)} />
              {label}
            </span>
          ))}
        </span>
      </Card>

      <Card
        icon={Scale}
        title="Every kWh delivered, against every kWh sold"
        text="Each day, Relai compares what every connector delivered with what was sold on it, and explains any difference: charges still waiting for payment, charges marked not paid, and sales typed by hand."
        picture="Delivered and sold for one day: connector 1 delivered and sold 182.40 kWh and matches; connector 2 delivered 96.10 and sold 84.30 kWh, 11.80 kWh short, one charge waiting for payment"
      >
        <Balance name="Charger 1 · connector 1" figures="182.40 delivered · 182.40 sold" />
        <Balance name="Charger 1 · connector 2" figures="96.10 delivered · 84.30 sold" short="−11.80 kWh" why="1 charge waiting for payment" />
      </Card>
    </div>
  );
}

const NOTES: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: Gauge,
    title: 'Commands from the office',
    text: 'Restart a charger, unlock a stuck cable or ask for a fresh meter reading from the dashboard. Shift readings for a connected charger come from its own meter.',
  },
  {
    icon: ShieldAlert,
    title: 'Faults taken out of service',
    text: 'A connector that reports a fault is taken out of service, so nothing is sold on it, and the managers are told. A manager puts it back once it is fixed.',
  },
  {
    icon: ListTree,
    title: 'Every message, logged',
    text: 'The latest messages between each charger and Relai, and the settings it reports, for you and the installer when something needs checking.',
  },
];

export function ChargingNotes() {
  return (
    <ul className="m-0 grid list-none gap-8 p-0 md:grid-cols-3 md:gap-6">
      {NOTES.map(({ icon: Icon, title, text }) => (
        <li key={title} className="flex flex-col gap-3">
          <span className="inline-flex size-11 items-center justify-center rounded-control-lg bg-surface-muted text-text">
            <Icon size={20} aria-hidden />
          </span>
          <h3 className="m-0 text-20 font-semibold tracking-n10">{title}</h3>
          <p className="m-0 text-16 leading-[1.55] text-text-secondary">{text}</p>
        </li>
      ))}
    </ul>
  );
}

type Tone = 'success' | 'info' | 'warning' | 'danger';
const TONES: Record<Tone, string> = {
  success: 'bg-success-tint text-success',
  info: 'bg-info-tint text-info',
  warning: 'bg-warning-tint text-warning',
  danger: 'bg-danger-tint text-danger',
};

function Chip({ tone, icon: Icon, children }: { tone: Tone; icon: LucideIcon; children: ReactNode }) {
  return (
    <span className={cx('inline-flex shrink-0 items-center gap-1 rounded-chip px-2 py-0.5 text-12 font-medium', TONES[tone])}>
      <Icon size={12} />
      {children}
    </span>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex flex-col gap-1">
      <span className="font-mono text-11 font-medium tracking-p80 text-text-muted uppercase">{label}</span>
      <span className="font-mono text-14 font-semibold break-all">{value}</span>
    </span>
  );
}

function Live({ name, status, icon, tone, kwh, note }: { name: string; status: string; icon: LucideIcon; tone: Tone; kwh: string; note: string }) {
  return (
    <span className="flex flex-col gap-2.5 rounded-12 border border-border bg-surface p-3.5">
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-14 font-semibold">{name}</span>
        <Chip tone={tone} icon={icon}>
          {status}
        </Chip>
      </span>
      <span className="flex items-baseline justify-between gap-3">
        <span className="font-mono text-20 font-semibold tracking-n15">{kwh}</span>
        <span className="font-mono text-12 text-text-secondary">{note}</span>
      </span>
    </span>
  );
}

function Balance({ name, figures, short, why }: { name: string; figures: string; short?: string; why?: string }) {
  return (
    <span className="flex flex-col gap-1.5 rounded-12 border border-border bg-surface p-3.5">
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-14 font-semibold">{name}</span>
        {short ? (
          <Chip tone="danger" icon={TriangleAlert}>
            Review
          </Chip>
        ) : (
          <Chip tone="success" icon={CircleCheck}>
            Matched
          </Chip>
        )}
      </span>
      <span className="font-mono text-12 text-text-secondary">{figures}</span>
      {short ? (
        <span className="text-13">
          <span className="font-mono font-semibold text-danger">{short}</span>
          <span className="text-text-secondary"> · {why}</span>
        </span>
      ) : null}
    </span>
  );
}
