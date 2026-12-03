import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import SupportPage from './page';
import { MarketingFooter } from '@/components/marketing/MarketingFooter';

describe('Support page', () => {
  it('says who to ask, how to reach us and how an account is deleted, as the app stores ask', () => {
    render(<SupportPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Support' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Deleting an account' })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'support@relai.rw' }).map((a) => a.getAttribute('href'))).toContain('mailto:support@relai.rw');
    expect(screen.getAllByRole('link', { name: 'privacy@relai.rw' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Privacy Policy' }).getAttribute('href')).toBe('/privacy');
    // A help page, not a legal document: no effective date.
    expect(screen.queryByText(/Last updated/)).toBeNull();
  });

  it('is linked from the footer', () => {
    render(<MarketingFooter />);
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Support' }).getAttribute('href')).toBe('/support');
  });
});
