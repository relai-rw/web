import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Bell, CloudOff, Fuel, LayoutDashboard, Search } from 'lucide-react';
import {
  Avatar,
  Banner,
  Button,
  Checkbox,
  DateField,
  EmptyState,
  IconButton,
  initialsOf,
  KpiTile,
  NavItem,
  PageHeader,
  Panel,
  SidePanel,
  StatusChip,
  TableFooter,
  Tag,
  TextField,
  Toggle,
  showingText,
} from './index';

describe('TextField', () => {
  it('names the input with its visible label and describes it with the hint', () => {
    render(<TextField label="Phone number" hint="Used to sign in on the attendant app" leadingIcon={Search} />);
    const input = screen.getByLabelText('Phone number');
    expect(input.tagName).toBe('INPUT');
    expect(input).toHaveProperty('ariaInvalid', null);
    expect(input.getAttribute('aria-describedby')).toBeTruthy();
    expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toBe('Used to sign in on the attendant app');
  });

  it('marks an error as invalid, announces it in place of the hint, and shows it in the danger colour', () => {
    render(<TextField label="Phone number" hint="Ten digits" error="Enter 10 digits, starting with 07" />);
    const input = screen.getByLabelText('Phone number');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const note = document.getElementById(input.getAttribute('aria-describedby')!)!;
    expect(note.textContent).toBe('Enter 10 digits, starting with 07');
    expect(note.className).toContain('text-danger');
    expect(screen.queryByText('Ten digits')).toBeNull();
  });

  it('keeps two fields with the same label apart', () => {
    render(
      <>
        <TextField label="Name" />
        <TextField label="Name" />
      </>,
    );
    const [a, b] = screen.getAllByLabelText('Name');
    expect(a.id).not.toBe(b.id);
  });
});

describe('Toggle', () => {
  it('is a switch named by its label, and the label toggles it', async () => {
    const onChange = vi.fn();
    render(<Toggle label="Email me the daily reconciliation" onChange={onChange} />);
    const sw = screen.getByRole('switch', { name: 'Email me the daily reconciliation' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    await userEvent.click(screen.getByText('Email me the daily reconciliation'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]![0]).toBe(true);
  });
});

describe('Checkbox', () => {
  it('is a checkbox named by its label', async () => {
    render(<Checkbox>Remember this device for 7 days</Checkbox>);
    const box = screen.getByRole('checkbox', { name: 'Remember this device for 7 days' });
    await userEvent.click(box);
    expect((box as HTMLInputElement).checked).toBe(true);
  });
});

describe('Button and IconButton', () => {
  it('a primary button is the filled antd primary, with its icon hidden from assistive tech', async () => {
    const onClick = vi.fn();
    render(
      <Button kind="primary" icon={Fuel} onClick={onClick}>
        Start shift
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Start shift' });
    expect(button.className).toContain('ant-btn-primary');
    expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('danger is the filled danger variant, not a solid red button', () => {
    render(<Button kind="danger">Void sale</Button>);
    const cls = screen.getByRole('button', { name: 'Void sale' }).className;
    expect(cls).toContain('ant-btn-color-dangerous');
    expect(cls).toContain('ant-btn-variant-filled');
  });

  it('an icon button takes its accessible name from the label', () => {
    render(<IconButton icon={Bell} label="Notifications" />);
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy();
  });
});

describe('StatusChip, Tag and Avatar', () => {
  it('a status chip shows a word, with its icon hidden', () => {
    render(<StatusChip tone="success">Synced</StatusChip>);
    const chip = screen.getByText('Synced');
    expect(chip.className).toContain('text-success');
    expect(chip.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('a tag colours only its dot', () => {
    render(<Tag color="var(--product-gasoline)">Gas</Tag>);
    const tag = screen.getByText('Gas');
    expect(tag.className).toContain('text-text');
    expect((tag.querySelector('[aria-hidden]') as HTMLElement).style.background).toBe('var(--product-gasoline)');
  });

  it('an avatar is announced by name, not by its initials', () => {
    render(<Avatar name="Aline Uwase" />);
    expect(screen.getByRole('img', { name: 'Aline Uwase' }).textContent).toBe('AU');
  });

  it.each([
    ['Aline Uwase', 'AU'],
    // First and last name, as the design draws them: Jean Paul Habimana is JH.
    ['  jean   paul habimana ', 'JH'],
    ['Claudine', 'C'],
    ['', ''],
  ])('initialsOf(%j) is %j', (name, expected) => {
    expect(initialsOf(name)).toBe(expected);
  });

  it('keeps a middle name when asked for three letters', () => {
    expect(initialsOf('Jean Paul Habimana', 3)).toBe('JPH');
    expect(initialsOf('Aline Uwase', 3)).toBe('AU');
  });
});

describe('Banner', () => {
  it('announces danger at once and the other tones politely', () => {
    const { rerender } = render(<Banner tone="danger" title="Reconciliation failed" />);
    expect(screen.getByRole('alert').textContent).toContain('Reconciliation failed');
    rerender(<Banner tone="warning" title="1 sale waiting to sync" icon={CloudOff} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('1 sale waiting to sync');
  });

  it('runs its action', async () => {
    const onClick = vi.fn();
    render(<Banner tone="warning" title="1 sale waiting to sync" action={{ label: 'Sync now', onClick }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Sync now' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
  it('closes with its cross only when the page lets it', async () => {
    const onDismiss = vi.fn();
    const { rerender } = render(<Banner tone="info" title="3 open reports from attendants" />);
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    rerender(<Banner tone="info" title="3 open reports from attendants" onDismiss={onDismiss} />);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe('NavItem, Panel, PageHeader and KpiTile', () => {
  it('marks the current page', () => {
    render(
      <nav>
        <NavItem href="/dashboard" label="Overview" icon={LayoutDashboard} active count={3} />
        <NavItem href="/transactions" label="Transactions" icon={LayoutDashboard} />
      </nav>,
    );
    expect(screen.getByRole('link', { name: /Overview/ }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Transactions' }).getAttribute('aria-current')).toBeNull();
  });

  it('a panel is a region named by its title, with its action as a link', () => {
    render(
      <Panel title="Revenue by hour" meta="Times in Africa/Kigali" action={{ label: 'View all', href: '/transactions' }}>
        content
      </Panel>,
    );
    expect(screen.getByRole('region', { name: 'Revenue by hour' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'View all' }).getAttribute('href')).toBe('/transactions');
  });

  it("a panel's action can be a text button instead of a link", async () => {
    const onClick = vi.fn();
    render(
      <Panel title="Administrators" action={{ label: 'Invite', onClick }}>
        content
      </Panel>,
    );
    expect(screen.queryByRole('link')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Invite' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('the page header title is the h1', () => {
    render(<PageHeader title="Overview" description="Kigali Central" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Overview' })).toBeTruthy();
  });

  it('colours a KPI change by whether it is good news, not by its direction', () => {
    const { rerender } = render(
      <KpiTile label="Variance" value="3.2" suffix="L" delta={{ text: '+3.2 L', direction: 'up', good: false }} />,
    );
    expect(screen.getByText('+3.2 L').parentElement!.className).toContain('text-danger');
    rerender(<KpiTile label="Revenue today" value="1,284,500" prefix="RWF" delta={{ text: '8.2% vs yesterday', direction: 'up', good: true }} />);
    expect(screen.getByText('8.2% vs yesterday').parentElement!.className).toContain('text-success');
  });

  it('a KPI tile with a link is one link, named by its content', () => {
    render(<KpiTile label="Revenue today" value="1,284,500" prefix="RWF" href="/transactions" />);
    expect(screen.getByRole('link').textContent).toContain('Revenue today');
  });
});

describe('SidePanel', () => {
  it('names the panel by its title and describes it with the line in its head', () => {
    render(
      <SidePanel open onClose={vi.fn()} title="Add card" description="For Kivu Logistics Ltd.">
        <p>Body</p>
      </SidePanel>,
    );
    const panel = screen.getByRole('dialog', { name: 'Add card' });
    const description = document.getElementById(panel.getAttribute('aria-describedby')!)!;
    expect(description.textContent).toBe('For Kivu Logistics Ltd.');
    expect(description.closest('.ant-drawer-header')).toBeTruthy();
  });

  it('leaves the description out when there is none', () => {
    render(<SidePanel open onClose={vi.fn()} title="Remove" />);
    expect(screen.getByRole('dialog', { name: 'Remove' }).getAttribute('aria-describedby')).toBeNull();
  });
});

describe('DateField', () => {
  it('writes the day out, takes a typed day, and describes the field with its hint', async () => {
    const onChange = vi.fn();
    render(<DateField label="Expires on" value="2027-01-31" hint="The last day it works" onChange={onChange} />);
    const input = screen.getByLabelText('Expires on') as HTMLInputElement;
    expect(input.value).toBe('31 Jan 2027');
    expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toBe('The last day it works');
    await userEvent.clear(input);
    await userEvent.type(input, '5/2/2027{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('2027-02-05');
  });

  it('keeps the time with the day when asked, without a time zone', async () => {
    const onChange = vi.fn();
    render(<DateField label="Received at" withTime value="2026-11-24T10:15" onChange={onChange} />);
    const input = screen.getByLabelText('Received at') as HTMLInputElement;
    expect(input.value).toBe('24 Nov, 10:15');
    await userEvent.clear(input);
    await userEvent.type(input, '23 Nov 2026, 08:05{Enter}');
    expect(onChange).toHaveBeenLastCalledWith('2026-11-23T08:05');
  });

  it('marks an error as invalid and says it in place of the hint', () => {
    render(<DateField label="Expires on" value="2026-01-01" hint="Hint" error="Pick a day from today on." onChange={vi.fn()} />);
    const input = screen.getByLabelText('Expires on');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toBe('Pick a day from today on.');
  });
});

describe('TableFooter', () => {
  it('counts the rows shown, and pages when there are more than fit', async () => {
    const onPage = vi.fn();
    const { rerender } = render(<TableFooter count={4} total={4} of={6} noun={['card', 'cards']} />);
    expect(screen.getByText('Showing 4 of 6 cards')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    rerender(<TableFooter count={10} total={18} noun={['customer', 'customers']} page={1} pageSize={10} onPage={onPage} note="note" />);
    expect(screen.getByText(/Showing 1 to 10 of 18 customers/).textContent).toBe('Showing 1 to 10 of 18 customers · note');
    expect(screen.getByRole('button', { name: 'Previous' }).hasAttribute('disabled')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onPage).toHaveBeenCalledWith(2);
    expect(showingText({ count: 1, total: 1, noun: ['batch', 'batches'] })).toBe('Showing 1 of 1 batch');
  });
});

describe('EmptyState', () => {
  it('says what is missing and offers the one action that fills it', () => {
    render(
      <EmptyState icon={Fuel} title="No deliveries or counts yet" action={<Button>Record stock count</Button>}>
        Record a stock count to set the starting level.
      </EmptyState>,
    );
    expect(screen.getByText('No deliveries or counts yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Record stock count' })).toBeTruthy();
  });
});
