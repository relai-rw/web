/** How a sale was paid, in words, and its dot colour. */
export const PAY: Record<string, string> = {
  CASH: 'Cash',
  MOMO: 'MoMo',
  CARD: 'Card',
  CHEQUE: 'Cheque',
  ACCOUNT: 'Prepaid balance',
  VOUCHER: 'Voucher',
  // Postpaid: the customer is billed for it later, on an invoice.
  INVOICE: 'On account',
};

export const PAY_DOT: Record<string, string> = {
  CASH: 'bg-pay-cash',
  MOMO: 'bg-pay-momo',
  CARD: 'bg-pay-card',
  CHEQUE: 'bg-chart-4',
  ACCOUNT: 'bg-pay-account',
  VOUCHER: 'bg-pay-voucher',
  INVOICE: 'bg-chart-6',
};

/** "MoMo", or "Balance + MoMo" for a sale paid two ways. */
export function payLabel(s: { payment_method: string; other_amount?: number | null; other_method?: string | null }): string {
  const main = s.payment_method === 'ACCOUNT' ? 'Balance' : (PAY[s.payment_method] ?? s.payment_method);
  return s.other_amount && s.other_method ? `${main} + ${PAY[s.other_method] ?? s.other_method}` : main;
}
