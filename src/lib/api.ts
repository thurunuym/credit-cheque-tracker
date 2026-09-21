import { Cheque, CreditInvoice, CreditPayment } from '../types';

export async function fetchDbStatus(): Promise<{ isMongo: boolean }> {
  const res = await fetch('/api/db-status');
  if (!res.ok) throw new Error('Failed to fetch DB status');
  return res.json();
}

export async function fetchCheques(): Promise<Cheque[]> {
  const res = await fetch('/api/cheques');
  if (!res.ok) throw new Error('Failed to fetch cheques');
  return res.json();
}

export async function addCheque(cheque: Omit<Cheque, 'id' | 'createdAt'>): Promise<Cheque> {
  const res = await fetch('/api/cheques', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cheque),
  });
  if (!res.ok) throw new Error('Failed to add cheque');
  return res.json();
}

export async function updateCheque(id: string, updates: Partial<Cheque>): Promise<Cheque> {
  const res = await fetch(`/api/cheques/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  if (!res.ok) throw new Error('Failed to update cheque');
  return res.json();
}

export async function deleteCheque(id: string): Promise<boolean> {
  const res = await fetch(`/api/cheques/${id}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error('Failed to delete cheque');
  const data = await res.json();
  return data.success;
}

export async function fetchCredits(): Promise<CreditInvoice[]> {
  const res = await fetch('/api/credits');
  if (!res.ok) throw new Error('Failed to fetch credit invoices');
  return res.json();
}

export async function addCreditInvoice(invoice: Omit<CreditInvoice, 'id' | 'createdAt'>): Promise<CreditInvoice> {
  const res = await fetch('/api/credits', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(invoice),
  });
  if (!res.ok) throw new Error('Failed to add credit invoice');
  return res.json();
}

export async function deleteCreditInvoice(id: string): Promise<boolean> {
  const res = await fetch(`/api/credits/${id}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error('Failed to delete credit invoice');
  const data = await res.json();
  return data.success;
}

export async function addCreditPayment(
  invoiceId: string,
  payment: Omit<CreditPayment, 'id' | 'invoiceId' | 'createdAt'>
): Promise<CreditPayment> {
  const res = await fetch(`/api/credits/${invoiceId}/payments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payment),
  });
  if (!res.ok) throw new Error('Failed to record payment');
  return res.json();
}

export async function deleteCreditPayment(paymentId: string): Promise<boolean> {
  const res = await fetch(`/api/payments/${paymentId}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error('Failed to delete payment');
  const data = await res.json();
  return data.success;
}

export async function fetchShops(): Promise<string[]> {
  const res = await fetch('/api/shops');
  if (!res.ok) throw new Error('Failed to fetch shops');
  return res.json();
}

export interface ScannedCheque {
  chequeNumber: string | null;
  amount: number | null;
  bank: string | null;
  dueDate: string | null; // YYYY-MM-DD or null
}

export async function scanChequeImage(file: File): Promise<ScannedCheque[]> {
  const formData = new FormData();
  formData.append('image', file);
  const res = await fetch('/api/cheques/scan', {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Scan failed' }));
    throw new Error(err.error ?? 'Scan failed');
  }
  const data = await res.json();
  return data.cheques as ScannedCheque[];
}

// Helper: Format amount in LKR with thousands separators
export function formatLKR(amount: number): string {
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${formatted}`;
}

// Helper: Format date string to YYYY-MM-DD for HTML <input type="date">
export function toInputDate(dateString: string): string {
  if (!dateString) return '';
  const match = dateString.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Helper: Format date string to DD/MM/YYYY (date/month/year)
export function formatDate(dateString: string): string {
  if (!dateString) return '';
  const match = dateString.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const [, y, m, d] = match;
    return `${d}/${m}/${y}`;
  }
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return dateString;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${day}/${month}/${year}`;
}

// Helper: Format friendly date string (DD/MM/YYYY)
export function formatFriendlyDate(dateString: string): string {
  return formatDate(dateString);
}

// Helper: Calculate credit invoice outstanding balance
export function calculateBalance(invoice: CreditInvoice): number {
  if (invoice.balance !== undefined) return invoice.balance;
  const paymentsSum = invoice.payments?.reduce((sum, p) => sum + p.amount, 0) || 0;
  return Math.max(0, invoice.totalAmount - paymentsSum);
}
