import type { Metadata } from 'next';
import Image, { type StaticImageData } from 'next/image';
import Link from 'next/link';
import { ArrowRight, Mail, MapPin } from 'lucide-react';
import { CardsAndVouchersPoints, CardsAndVouchersVisual } from '@/components/marketing/CardsAndVouchers';
import { ChargingCards, ChargingNotes } from '@/components/marketing/ChargingCards';
import { DemoRequestForm } from '@/components/marketing/DemoRequestForm';
import { HeroVisual } from '@/components/marketing/HeroVisual';
import { PlatformCards } from '@/components/marketing/PlatformCards';
import { container, Display, nightEdge, Overline, PRODUCTS, SectionHead } from '@/components/marketing/parts';
import { BUSINESS, formattedAddress } from '@/lib/business';
import { cx } from '@/lib/cx';
import evPhoto from '@/assets/photos/ev-charging.jpg';
import forecourtPhoto from '@/assets/photos/forecourt-dusk.jpg';
import managerPhoto from '@/assets/photos/manager-office.jpg';

export const metadata: Metadata = {
  title: { absolute: 'Relai: EV charging and fuel station management for Rwanda' },
  description:
    'Connect your OCPP chargers, start and stop each charge from a phone, take payment by cash, MoMo, card or fleet account, and check every kWh delivered against every kWh sold. Fuel pumps run on the same system.',
};

/* Every number is a rule the software enforces, not a marketing figure. */
const FACTS = [
  { value: 'OCPP', unit: '1.6J', label: 'the open protocol chargers use to connect to Relai' },
  { value: '2', unit: 'runs', label: 'of reconciliation a day per station, at midnight and midday Kigali time' },
  { value: '2', unit: 'min', label: 'until a sale locks and cannot be edited' },
  { value: '30', unit: 'days', label: 'an attendant’s phone can stay signed in' },
];

const STEPS = [
  {
    title: 'Set up the company',
    text: 'We create your company and first administrator account. The administrator adds stations, managers, prices and the fuel pumps.',
  },
  {
    title: 'Connect the chargers',
    text: 'Add each charger in the dashboard and enter the address and password Relai gives you in the charger’s settings. It shows Online as soon as it connects.',
  },
  {
    title: 'Attendants start their shift',
    text: 'Each attendant signs in with a phone number and PIN, opens a shift, and records every charge and sale as it happens, with or without internet.',
  },
  {
    title: 'Reconcile and export',
    text: 'At midnight and at midday, reconciliation runs for every station. Review the differences, then export for accounting.',
  },
];

const BENEFITS = [
  {
    title: 'The meter has the last word',
    text: 'A charge’s kWh and amount come from the charger, and a charger’s shift readings come from its own meter. Nobody types them in, so nobody can change them.',
  },
  {
    title: 'Fewer end-of-day surprises',
    text: 'Expected against recorded revenue is computed per connector, per pump and per attendant, so a shortfall is traced to a shift rather than discovered at month end.',
  },
  {
    title: 'Works without internet',
    text: 'The attendant app keeps a local queue and syncs when the internet is back. Losing the internet does not stop a sale or a charge payment from being recorded.',
  },
  {
    title: 'Problems reported from the forecourt',
    text: 'Attendants report a broken charger or pump from the app. Managers see it at once and can take it out of service until it is fixed.',
  },
  {
    title: 'Records your accountant can use',
    text: 'VAT is recorded on every sale. Every table exports to PDF and Excel for the date range you choose, with the same figures the dashboard shows.',
  },
];

const QUESTIONS = [
  {
    topic: 'Chargers',
    q: 'Which chargers work with Relai?',
    a: 'Chargers that speak OCPP 1.6J, the open protocol most DC chargers use to talk to a management system. You point the charger at Relai in its settings; nothing is installed on it. Tell us the make and model and we will check it with you.',
  },
  {
    topic: 'Payment',
    q: 'Who takes the payment for a charge?',
    a: 'Your attendant, as at the pump. When a charge finishes, the attendants on shift are told, and one of them takes the payment in the app in cash, MoMo or card, from a balance or a voucher, or on a fleet’s account. Drivers cannot pay at the charger by themselves yet.',
  },
  {
    topic: 'Fleets',
    q: 'Can a taxi or delivery fleet charge now and pay at the end of the month?',
    a: 'Yes. Give the company an account with a credit limit and a weekly or monthly billing period. Its drivers charge and fill up on account at any of your stations, and Relai drafts the invoice for you to check and send.',
  },
  {
    topic: 'Connectivity',
    q: 'What happens when the internet goes down at the forecourt?',
    a: 'The attendant app keeps recording. Each sale is queued on the phone and synced the moment the internet is back, with its original time and price.',
  },
  {
    topic: 'Records',
    q: 'Can a sale be edited after the fact?',
    a: 'No. An attendant can undo a mistake within two minutes of saving it. After that the transaction is locked for everyone, including us. The price in force at the time is stored with it.',
  },
  {
    topic: 'Access',
    q: 'Who sees what?',
    a: 'A station manager sees their station only. A company administrator sees every station in the company. Attendants use the mobile app and have no access to the web portal.',
  },
];

/** Where Relai is used. The photos are AI-generated stand-ins until real pilot-station photography replaces them. */
const PLACES: { photo: StaticImageData; alt: string; title: string; text: string }[] = [
  {
    photo: evPhoto,
    alt: 'A driver checks his phone while his white electric car charges at a station charger',
    title: 'At the charger',
    text: 'Each charge is followed live and paid for in kilowatt hours, from the charger’s own meter, on the same reports as fuel.',
  },
  {
    photo: forecourtPhoto,
    alt: 'Attendants in green vests serving cars and moto-taxis at a fuel station at dusk, with an EV charger to one side',
    title: 'On the forecourt',
    text: 'Attendants sign in with a phone number and PIN and record each sale at the pump, with or without internet.',
  },
  {
    photo: managerPhoto,
    alt: 'A station manager smiles at sales charts on his laptop in an office overlooking the forecourt',
    title: 'In the office',
    text: 'Managers follow the day’s sales as they are recorded and open the reconciliation in the morning.',
  },
];

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

/**
 * The public landing page (Pencil "Landing / Home"), led by EV charging since
 * December 2026: charging stations first, fuel stations second.
 */
export default function LandingPage() {
  return (
    <>
      <section data-theme="dark" aria-labelledby="hero-heading" className="overflow-hidden bg-bg text-text">
        <div className={cx(container, 'grid items-start gap-10 pt-16 pb-20 lg:pt-24 xl:grid-cols-[600px_minmax(0,1fr)] xl:pb-0')}>
          <div className="flex max-w-150 flex-col gap-8 xl:pt-6 xl:pb-24">
            <Overline tone="accent">EV charging and fuel station software · Rwanda</Overline>
            <h1 id="hero-heading" className="m-0 font-display text-48 leading-none font-normal tracking-n10 sm:text-56 lg:text-80">
              Every charge started, paid for and accounted for.
            </h1>
            <p className="m-0 max-w-135 text-18 leading-[1.55] text-text-secondary lg:text-20">
              Relai connects your chargers over OCPP. Attendants start each charge, watch it live and take the payment
              from a phone, and you see every kilowatt hour delivered against every one sold. Your fuel pumps run on the
              same system.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/#contact"
                className={cx('inline-flex h-12 items-center gap-2 rounded-control bg-primary px-6 text-16 font-semibold text-on-primary no-underline hover:bg-primary-hover', focus)}
              >
                <ArrowRight size={18} aria-hidden />
                Request a demo
              </Link>
              <Link
                href="/#charging"
                className={cx('inline-flex h-12 items-center rounded-control border border-border-strong px-6 text-16 font-semibold text-text no-underline hover:bg-surface', focus)}
              >
                See how charging works
              </Link>
            </div>
            <ul aria-label="Products" className="m-0 flex list-none flex-wrap gap-x-5 gap-y-2 p-0">
              {PRODUCTS.map((p) => (
                <li key={p.label} className="flex items-center gap-2 text-14 text-text-secondary">
                  <span aria-hidden className={cx('size-2 rounded-full', p.dot)} />
                  {p.label}
                </li>
              ))}
            </ul>
          </div>
          <HeroVisual />
        </div>
      </section>

      <section aria-label="Relai in four numbers" className="bg-surface-muted">
        <ul className={cx(container, 'm-0 grid list-none gap-8 py-14 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0')}>
          {FACTS.map((f, i) => (
            <li key={f.unit} className={cx('flex flex-col gap-2.5 lg:px-8', i === 0 ? 'lg:pl-0' : 'lg:border-l lg:border-border-strong/40')}>
              <span className="flex items-baseline gap-2">
                <span className="font-mono text-52 leading-none font-medium tracking-n20">{f.value}</span>
                <span className="text-18 font-medium text-text-secondary">{f.unit}</span>
              </span>
              <span className="text-15 leading-[1.45] text-text-secondary">{f.label}</span>
            </li>
          ))}
        </ul>
      </section>

      <section id="charging" aria-labelledby="charging-heading" className="scroll-mt-6">
        <div className={cx(container, 'flex flex-col gap-14 py-20 lg:py-30')}>
          <SectionHead
            overline="For charging stations"
            titleId="charging-heading"
            title="Your chargers, connected and paid for."
            lead="A charger sitting idle, a charge nobody paid for, kilowatt hours that do not add up: Relai is built so you know about each of them the same day."
          />
          <ChargingCards />
          <ChargingNotes />
        </div>
      </section>

      <section id="fuel" aria-labelledby="fuel-heading" className="scroll-mt-6 bg-surface-muted">
        <div className={cx(container, 'flex flex-col gap-14 py-20 lg:py-30')}>
          <SectionHead
            overline="For fuel stations"
            titleId="fuel-heading"
            title="The pumps beside them, on the same system."
            lead="One app for every attendant, one dashboard in the office, and the same rules for a litre as for a kilowatt hour. Fuel deliveries and stock counts keep the stock of each fuel in view."
          />
          <PlatformCards />
        </div>
      </section>

      <section id="payments" aria-labelledby="payments-heading" className="scroll-mt-6">
        <div className={cx(container, 'grid gap-14 py-20 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-20 lg:py-30')}>
          <div className="flex flex-col gap-12">
            <SectionHead
              overline="Payments"
              titleId="payments-heading"
              title="MoMo, cards, vouchers and fleet invoices."
              lead="However a driver pays, the attendant records it in the same few taps, against the charge or the sale it pays for."
            />
            <CardsAndVouchersPoints />
          </div>
          <CardsAndVouchersVisual />
        </div>
      </section>

      <section aria-labelledby="sites-heading" className="bg-surface-muted py-20 lg:py-30">
        <div className={cx(container, 'flex flex-col gap-12')}>
          <SectionHead overline="On site" titleId="sites-heading" title="Made for the charger, the forecourt and the office." />
          <ul className="m-0 grid list-none gap-10 p-0 md:grid-cols-3 md:gap-6">
            {PLACES.map((p) => (
              <li key={p.title} className="flex flex-col gap-4">
                <div className="relative aspect-4/3 overflow-hidden rounded-16">
                  <Image src={p.photo} alt={p.alt} fill placeholder="blur" sizes="(min-width: 768px) 33vw, 100vw" className="object-cover" />
                </div>
                <h3 className="m-0 text-22 font-semibold tracking-n10">{p.title}</h3>
                <p className="m-0 text-16 leading-[1.55] text-text-secondary">{p.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="how-it-works" aria-labelledby="how-heading" className="scroll-mt-6">
        <div className={cx(container, 'flex flex-col gap-14 py-20 lg:py-28')}>
          <SectionHead overline="How it works" titleId="how-heading" title="From first login to the first reconciled day." />
          <ol className="m-0 grid list-none gap-10 p-0 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex flex-col gap-4">
                <span aria-hidden className="flex items-center">
                  <span className="size-3 shrink-0 rounded-full bg-accent" />
                  {i < STEPS.length - 1 ? <span className="hidden h-0.5 flex-1 bg-accent/70 lg:block" /> : null}
                </span>
                <span className="font-mono text-14 font-semibold text-accent-text">{String(i + 1).padStart(2, '0')}</span>
                <h3 className="m-0 text-22 font-semibold tracking-n10">{s.title}</h3>
                <p className="m-0 text-16 leading-[1.55] text-text-secondary">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="rules-heading" className="bg-inverse-bg text-inverse-text">
        <div className={cx(container, 'grid gap-14 py-20 lg:grid-cols-[480px_minmax(0,1fr)] lg:gap-24 lg:py-30')}>
          <div className="flex flex-col gap-6">
            <Overline tone="inverse-accent">Why operators switch</Overline>
            <Display id="rules-heading">The rules that keep records honest.</Display>
            <p className="m-0 text-17 leading-[1.6] text-inverse-text-secondary">
              Unpaid charges, price changes and staff turnover are normal at a station. Relai is designed so none of them
              can quietly change a record: sales lock two minutes after they are saved, and every sale keeps the price
              that was in force.
            </p>
            <dl aria-label="An example day on one connector" className="m-0 flex flex-wrap gap-x-10 gap-y-4 border-t border-inverse-text-muted/30 pt-6">
              {[
                { k: 'Delivered', v: '96.10 kWh', danger: false },
                { k: 'Sold', v: '84.30 kWh', danger: false },
                { k: 'Difference', v: '−11.80 kWh', danger: true },
              ].map((f) => (
                <div key={f.k} className="flex flex-col gap-1">
                  <dt className="text-13 text-inverse-text-muted">{f.k}</dt>
                  <dd className={cx('m-0 font-mono text-20 font-medium', f.danger ? 'text-inverse-danger' : 'text-inverse-text')}>{f.v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <ol className="m-0 flex list-none flex-col border-b border-inverse-text-muted/30 p-0">
            {BENEFITS.map((b, i) => (
              <li key={b.title} className="flex gap-6 border-t border-inverse-text-muted/30 py-7">
                <span className="pt-1 font-mono text-14 font-semibold text-inverse-accent">{String(i + 1).padStart(2, '0')}</span>
                <span className="flex flex-col gap-2">
                  <h3 className="m-0 text-22 font-semibold tracking-n10">{b.title}</h3>
                  <p className="m-0 text-16 leading-[1.55] text-inverse-text-secondary">{b.text}</p>
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="questions" aria-labelledby="questions-heading" className="scroll-mt-6">
        <div className={cx(container, 'grid gap-12 py-20 lg:grid-cols-[400px_minmax(0,1fr)] lg:gap-24 lg:py-30')}>
          <div className="flex flex-col gap-4.5">
            <Overline>Questions</Overline>
            <Display id="questions-heading" size={48}>
              What operators ask before switching.
            </Display>
          </div>
          <div className="flex flex-col border-b border-border">
            {QUESTIONS.map((x) => (
              <div key={x.q} className="flex flex-col gap-3 border-t border-border py-8">
                <Overline tone="text-muted" className="text-11">
                  {x.topic}
                </Overline>
                <h3 className="m-0 text-22 font-semibold tracking-n10">{x.q}</h3>
                <p className="m-0 text-17 leading-[1.6] text-text-secondary">{x.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="contact" aria-labelledby="contact-heading" className="scroll-mt-6">
        <div className={cx(container, 'pb-20 lg:pb-30')}>
          <div data-theme="dark" className={cx('grid gap-12 rounded-20 bg-bg p-6 text-text sm:p-10 lg:grid-cols-2 lg:gap-16 lg:p-16', nightEdge)}>
            <div className="flex flex-col gap-6">
              <Overline tone="accent">Contact</Overline>
              <Display id="contact-heading">Ready to see every charger and pump in one place?</Display>
              <p className="m-0 max-w-110 text-17 leading-[1.6] text-text-secondary">
                Tell us how many stations you run and which chargers you have. We will walk you through the dashboard and
                the attendant app with your own chargers, pumps and prices.
              </p>
              <ul className="m-0 mt-auto flex list-none flex-col gap-3 p-0 pt-6 text-16">
                <li className="flex items-center gap-3">
                  <Mail size={18} aria-hidden className="text-text-secondary" />
                  <a href={`mailto:${BUSINESS.contactEmail}`} className={cx('rounded-control text-text no-underline hover:underline', focus)}>
                    {BUSINESS.contactEmail}
                  </a>
                </li>
                <li className="flex items-center gap-3">
                  <MapPin size={18} aria-hidden className="text-text-secondary" />
                  <span>{formattedAddress()}</span>
                </li>
              </ul>
            </div>
            <div data-theme="light" className="rounded-16 bg-surface p-6 text-text sm:p-8">
              <DemoRequestForm />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
