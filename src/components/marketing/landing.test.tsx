import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

// The photos are static imports; next/image only needs a src and a size.
vi.mock('@/assets/photos/ev-charging.jpg', () => ({ default: { src: '/ev.jpg', width: 1408, height: 768, blurDataURL: 'data:,' } }));
vi.mock('@/assets/photos/forecourt-dusk.jpg', () => ({ default: { src: '/forecourt.jpg', width: 1408, height: 768, blurDataURL: 'data:,' } }));
vi.mock('@/assets/photos/manager-office.jpg', () => ({ default: { src: '/manager.jpg', width: 1408, height: 768, blurDataURL: 'data:,' } }));

const { default: LandingPage } = await import('@/app/(marketing)/page');
const { NAV_LINKS } = await import('./MarketingHeader');

describe('The landing page', () => {
  it('has a section for every link in the top bar', () => {
    const { container } = render(<LandingPage />);
    for (const { href } of NAV_LINKS) {
      const id = href.split('#')[1];
      expect(container.querySelector(`#${id}`), href).not.toBeNull();
    }
  });

  it('leads with EV charging, then fuel', () => {
    render(<LandingPage />);
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings.indexOf('Your chargers, connected and paid for.')).toBeLessThan(
      headings.indexOf('The pumps beside them, on the same system.'),
    );
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Every charge started, paid for and accounted for.');
  });
});
