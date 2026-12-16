"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Printer, Share2, X } from "lucide-react";
import { formatCurrency } from "@/lib/currency";
import { InvoiceDocument, invoiceShareText } from "@/lib/invoice";

export default function InvoiceSheet({
  invoice,
  onClose,
  onCustomerChange,
}: {
  invoice: InvoiceDocument;
  onClose: () => void;
  onCustomerChange?: (name: string, phone: string) => void;
}) {
  const currency = invoice.currency || "GHS";
  const [notice, setNotice] = useState("");
  const customer = [invoice.customerName, invoice.customerPhone].filter(Boolean).join(" · ");

  const printInvoice = () => {
    document.body.dataset.print = "invoice";
    const cleanup = () => {
      delete document.body.dataset.print;
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    window.print();
  };

  const shareInvoice = async () => {
    const text = invoiceShareText(invoice);
    const title = `Invoice ${invoice.number} · ${invoice.shopName}`;
    setNotice("");
    try {
      if (navigator.share) {
        await navigator.share({ title, text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setNotice("Invoice copied. Paste it into a message to share it.");
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      setNotice("The invoice could not be shared from this browser. Use Print invoice instead.");
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/60 flex items-start justify-center overflow-y-auto p-4">
      <div className="w-full max-w-3xl my-6">
        <div className="flex items-center justify-between gap-3 mb-3 print:hidden">
          <h2 className="text-white font-semibold">Invoice</h2>
          <div className="flex items-center gap-2">
            <button type="button" onClick={printInvoice} className="btn btn-secondary">
              <Printer className="w-4 h-4 mr-2" />
              Print invoice
            </button>
            <button type="button" onClick={shareInvoice} className="btn btn-primary">
              <Share2 className="w-4 h-4 mr-2" />
              Share invoice
            </button>
            <button type="button" onClick={onClose} className="h-10 w-10 rounded-md bg-white text-slate-700" aria-label="Close invoice">
              <X className="w-5 h-5 mx-auto" />
            </button>
          </div>
        </div>
        {notice && <p className="mb-3 text-sm text-white print:hidden">{notice}</p>}
        <article className="invoice-print bg-white text-slate-950 rounded-lg shadow-xl p-8 sm:p-10">
          <header className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-slate-200 pb-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Invoice</p>
              <h1 className="text-3xl font-bold mt-1">{invoice.shopName}</h1>
              <p className="text-sm text-slate-500 mt-1">{invoice.number}</p>
            </div>
            <div className="text-sm sm:text-right">
              <p className="text-slate-500">Issued</p>
              <p className="font-semibold">{format(new Date(invoice.issuedAt), "MMMM d, yyyy h:mm a")}</p>
            </div>
          </header>

          <section className="py-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bill to</p>
            {onCustomerChange ? (
              <div className="mt-2 grid sm:grid-cols-2 gap-2 max-w-lg print:hidden">
                <input
                  className="input"
                  placeholder="Customer name"
                  value={invoice.customerName || ""}
                  onChange={(event) => onCustomerChange(event.target.value, invoice.customerPhone || "")}
                />
                <input
                  className="input"
                  placeholder="Phone"
                  value={invoice.customerPhone || ""}
                  onChange={(event) => onCustomerChange(invoice.customerName || "", event.target.value)}
                />
              </div>
            ) : null}
            <p className={`font-semibold mt-2 ${onCustomerChange ? "hidden print:block" : ""}`}>
              {customer || "Walk-in"}
            </p>
            {onCustomerChange && customer ? (
              <p className="font-semibold mt-2 print:hidden">{customer}</p>
            ) : null}
          </section>

          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 font-semibold">Item</th>
                <th className="py-2 font-semibold text-right">Qty</th>
                <th className="py-2 font-semibold text-right">Price</th>
                <th className="py-2 font-semibold text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lines.map((line) => (
                <tr key={line.id} className="border-b border-slate-100">
                  <td className="py-3">{line.name}</td>
                  <td className="py-3 text-right">{line.qty}</td>
                  <td className="py-3 text-right">{formatCurrency(line.unitPrice, currency)}</td>
                  <td className="py-3 text-right font-medium">{formatCurrency(line.amount, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-6 ml-auto max-w-xs space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Subtotal</span>
              <span>{formatCurrency(invoice.subtotal, currency)}</span>
            </div>
            {(invoice.discountAmount || 0) > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-500">
                  Discount{invoice.discountPercent ? ` (${invoice.discountPercent}%)` : ""}
                </span>
                <span>-{formatCurrency(invoice.discountAmount || 0, currency)}</span>
              </div>
            )}
            {(invoice.tax || 0) > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-500">Tax</span>
                <span>{formatCurrency(invoice.tax || 0, currency)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-200 pt-2 text-lg font-bold">
              <span>Total</span>
              <span>{formatCurrency(invoice.total, currency)}</span>
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}
