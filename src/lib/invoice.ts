import { formatCurrency } from "@/lib/currency";

export interface InvoiceLine {
  id: string;
  name: string;
  qty: number;
  unitPrice: number;
  amount: number;
}

export interface InvoiceDocument {
  shopName: string;
  number: string;
  issuedAt: string;
  customerName?: string | null;
  customerPhone?: string | null;
  lines: InvoiceLine[];
  subtotal: number;
  discountAmount?: number;
  discountPercent?: number;
  tax?: number;
  total: number;
  currency?: string;
}

export function invoiceShareText(invoice: InvoiceDocument) {
  const currency = invoice.currency || "GHS";
  const money = (amount: number) => formatCurrency(amount, currency);
  const customer = [invoice.customerName, invoice.customerPhone].filter(Boolean).join(" · ");
  const lines = [
    `INVOICE ${invoice.number}`,
    invoice.shopName,
    customer ? `Customer: ${customer}` : "Customer: Walk-in",
    "",
    ...invoice.lines.map((line) => `${line.name} x${line.qty}  ${money(line.amount)}`),
    "",
    `Subtotal: ${money(invoice.subtotal)}`,
  ];
  if ((invoice.discountAmount || 0) > 0) {
    lines.push(`Discount: -${money(invoice.discountAmount || 0)}`);
  }
  if ((invoice.tax || 0) > 0) {
    lines.push(`Tax: ${money(invoice.tax || 0)}`);
  }
  lines.push(`Total: ${money(invoice.total)}`);
  return lines.join("\n");
}
