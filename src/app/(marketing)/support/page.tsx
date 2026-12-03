import type { Metadata } from 'next';
import React from 'react';
import Link from 'next/link';
import { LegalPage } from '@/components/marketing/LegalPage';
import { BUSINESS } from '@/lib/business';

export const metadata: Metadata = {
  title: 'Support',
  description: 'Help with the Relai attendant app and the web portal, how to reach us, and how to delete an account.',
};

/** The support page the app stores link to: who to ask, how to reach us, and how an account is deleted. */
export default function SupportPage() {
  return (
    <LegalPage
      overline="Help"
      dated={false}
      title="Support"
      summary="Help with the Relai attendant app and the web portal, how to reach us, and how to delete an account."
    >
      <h2>Attendants</h2>
      <p>
        Your account is created by the company that runs your station. Your station manager
        gives you the phone number and PIN you sign in with.
      </p>
      <ul>
        <li>
          <strong>Forgot your PIN:</strong> on the sign-in screen, tap &ldquo;Forgot your PIN? Ask
          your station manager.&rdquo; Your manager is told and sets a new one.
        </li>
        <li>
          <strong>Account locked:</strong> five wrong PINs in a row lock the account. Your station
          manager unlocks it in the Relai portal.
        </li>
        <li>
          <strong>No internet:</strong> keep recording. Sales are kept on the phone and sent as
          soon as the internet is back, with their original time and price.
        </li>
        <li>
          <strong>A pump or charger is not working:</strong> tap &ldquo;Report a problem&rdquo; in
          the app. Your manager is told and sees it in the Relai portal.
        </li>
      </ul>

      <h2>Managers and administrators</h2>
      <p>
        For help with the portal, the app or your account, write to{' '}
        <a href={`mailto:${BUSINESS.supportEmail}`}>{BUSINESS.supportEmail}</a>. Say which company
        and station it is about.
      </p>

      <h2>Deleting an account</h2>
      <p>
        Accounts are created and removed by the company that runs the station, not in the app.
        To delete an attendant, manager or administrator account:
      </p>
      <ul>
        <li>ask your company&rsquo;s administrator, who can delete it in the Relai portal; or</li>
        <li>
          write to <a href={`mailto:${BUSINESS.privacyEmail}`}>{BUSINESS.privacyEmail}</a> from
          the email address or about the phone number on the account. We confirm the request with
          your employer and answer within 30 days.
        </li>
      </ul>
      <p>
        Deleting an account removes your name, phone number or email address, and PIN or
        password. Sales you recorded stay with the station&rsquo;s company as its business
        records, and the audit log keeps the name recorded at the time, as the{' '}
        <Link href="/privacy">Privacy Policy</Link> explains.
      </p>

      <h2>Contact</h2>
      <ul>
        <li>
          Support: <a href={`mailto:${BUSINESS.supportEmail}`}>{BUSINESS.supportEmail}</a>
        </li>
        <li>
          Privacy and data requests: <a href={`mailto:${BUSINESS.privacyEmail}`}>{BUSINESS.privacyEmail}</a>
        </li>
        <li>
          Sales and demos: <a href={`mailto:${BUSINESS.contactEmail}`}>{BUSINESS.contactEmail}</a>
        </li>
      </ul>
    </LegalPage>
  );
}
