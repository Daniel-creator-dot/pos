"use client";

import { useSession } from "next-auth/react";
import { useEffect, useMemo, useState, useRef } from "react";
import {
  Search,
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  CreditCard,
  Banknote,
  Smartphone,
  Printer,
  X,
  Check,
  Barcode,
  FileText,
} from "lucide-react";
import { format } from "date-fns";
import AuthenticatedLayout from "@/components/AuthenticatedLayout";
import InvoiceSheet from "@/components/InvoiceSheet";
import { formatCurrency } from "@/lib/currency";
import { checkoutTotals } from "@/lib/checkout";
import { InvoiceDocument } from "@/lib/invoice";

interface Product {
  id: string;
  name: string;
  barcode: string | null;
  price: number;
  stockQty: number;
  shopQty?: number;
  warehouseQty?: number;
  locations?: { id: string; name: string; kind: string; qty: number }[];
  lowStockThreshold: number;
  category: { name: string } | null;
}

interface CartItem {
  product: Product;
  quantity: number;
}

interface Payment {
  method: "CASH" | "CARD" | "MOBILE_MONEY";
  amount: number;
  reference?: string;
}

export default function POSPage() {
  const { data: session } = useSession();
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const previousShopRef = useRef("");
  const [products, setProducts] = useState<Product[]>([]);
  const [filteredProducts, setFilteredProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [barcodeValue, setBarcodeValue] = useState("");
  const [discount, setDiscount] = useState(0);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [showReceipt, setShowReceipt] = useState(false);
  const [lastSale, setLastSale] = useState<any>(null);
  const [addingPaymentMethod, setAddingPaymentMethod] = useState<"CASH" | "CARD" | "MOBILE_MONEY" | null>(null);
  const [paymentAmountInput, setPaymentAmountInput] = useState("");
  const [momoPhoneInput, setMomoPhoneInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [currency, setCurrency] = useState("GHS");
  const [taxRate, setTaxRate] = useState(0);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [textOffers, setTextOffers] = useState(true);
  const [shops, setShops] = useState<{ id: string; name: string }[]>([]);
  const [sellingShopId, setSellingShopId] = useState("");
  const [invoiceSource, setInvoiceSource] = useState<"cart" | "sale" | null>(null);
  const [shopName, setShopName] = useState("SwiftPOS");
  const [scanNotice, setScanNotice] = useState("");
  const [paymentError, setPaymentError] = useState("");
  const [payStep, setPayStep] = useState<"customer" | "pay">("customer");

  // Monitor online status
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Fetch settings and products directly from server
  useEffect(() => {
    const fetchData = async () => {
      try {
        // Fetch from server
        const [settingsRes, productsRes, locationsRes] = await Promise.all([
          fetch("/api/settings").catch(() => null),
          fetch("/api/products").catch(() => null),
          fetch("/api/locations").catch(() => null),
        ]);

        if (settingsRes?.ok) {
          const data = await settingsRes.json();
          setCurrency(data.currency || "GHS");
          setTaxRate(Number(data.taxRate) || 0);
          setShopName(data.name || "SwiftPOS");
        }

        if (locationsRes?.ok) {
          const data = await locationsRes.json();
          const shopList = data.shops || [];
          setShops(shopList);
          setSellingShopId((current) => {
            if (current && shopList.some((shop: { id: string }) => shop.id === current)) return current;
            const assigned = shopList.find((shop: { id: string }) => shop.id === session?.user?.storeId);
            return assigned?.id || shopList[0]?.id || "";
          });
        }

        if (productsRes?.ok) {
          const data = await productsRes.json();
          // Filter out products pending deletion so they cannot be sold
          const activeProducts = data.filter((p: any) => !p.isPendingDelete);
          setProducts(activeProducts);
          setFilteredProducts(activeProducts);
        }
      } catch (error) {
        console.error("Failed to fetch data:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [session?.user?.storeId]);

  // Offline background sync removed as we now use direct server communication

  // Focus barcode input on mount and after certain actions
  useEffect(() => {
    if (!isPaymentModalOpen && !showReceipt) {
      barcodeInputRef.current?.focus();
    }
  }, [isPaymentModalOpen, showReceipt]);

  useEffect(() => {
    if (!sellingShopId) return;
    if (previousShopRef.current && previousShopRef.current !== sellingShopId) {
      setCart([]);
    }
    previousShopRef.current = sellingShopId;
  }, [sellingShopId]);

  const categories = useMemo(() => {
    const names = new Set(products.map((product) => product.category?.name).filter(Boolean) as string[]);
    return ["All", ...Array.from(names)];
  }, [products]);

  // Search products
  useEffect(() => {
    const query = searchQuery.trim().toLowerCase();
    setFilteredProducts(
      products.filter((product) => {
        const matchesQuery =
          !query ||
          product.name.toLowerCase().includes(query) ||
          product.barcode?.toLowerCase().includes(query);
        const matchesCategory = category === "All" || product.category?.name === category;
        return matchesQuery && matchesCategory;
      })
    );
  }, [searchQuery, products, category]);

  // Handle barcode input
  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (barcodeValue.trim()) {
      const product = products.find(
        (p) => p.barcode === barcodeValue.trim()
      );
      if (product) {
        addToCart(product);
        setBarcodeValue("");
        setScanNotice("");
      } else {
        setScanNotice(`No product matches ${barcodeValue.trim()}`);
        setBarcodeValue("");
      }
    }
  };

  const availableQty = (product: Product) => {
    const atShop = product.locations?.find((location) => location.id === sellingShopId);
    if (atShop) return atShop.qty;
    return typeof product.shopQty === "number" ? product.shopQty : product.stockQty;
  };

  // Add to cart
  const addToCart = (product: Product) => {
    if (availableQty(product) <= 0) return;

    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        if (existing.quantity >= availableQty(product)) return prev;
        return prev.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  // Update quantity
  const updateQuantity = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id === productId) {
            const newQty = item.quantity + delta;
            if (newQty <= 0) return null;
            if (newQty > availableQty(item.product)) return item;
            return { ...item, quantity: newQty };
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  // Remove from cart
  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  };

  // Calculate totals
  const subtotal = cart.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0
  );
  const totals = checkoutTotals(subtotal, discount, taxRate);
  const discountAmount = totals.discountAmount;
  const taxAmount = totals.tax;
  const total = totals.total;
  const paid = payments.reduce((sum, payment) => sum + payment.amount, 0);
  const due = Math.max(0, Math.round((total - paid) * 100) / 100);
  const change = Math.max(0, Math.round((paid - total) * 100) / 100);

  // Complete sale
  const completeSale = async () => {
    if (cart.length === 0) return;

    if (paid < total) {
      setPaymentError("The amount paid is still short of the total.");
      return;
    }

    if (!isOnline) {
      setPaymentError("You are offline. Reconnect, then complete the sale.");
      return;
    }

    setProcessing(true);

    const saleData = {
      items: cart.map((item) => ({
        productId: item.product.id,
        quantity: item.quantity,
        unitPrice: item.product.price,
      })),
      discount,
      payments,
      storeId: sellingShopId || session?.user?.storeId,
      userId: session?.user?.id,
      customerName,
      customerPhone,
      textOffers,
      createdAt: new Date().toISOString(),
    };

    try {
      const response = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(saleData),
      });

      const result = await response.json().catch(() => ({ error: "Unknown response error" }));

      if (response.ok) {
        setPaymentError("");
        const shopLabel = shops.find((shop) => shop.id === sellingShopId)?.name || shopName;
        setLastSale({ ...result, customerName, customerPhone, shopName: shopLabel });
        setShowReceipt(true);
        setIsPaymentModalOpen(false);
        setCart([]);
        setPayments([]);
        setDiscount(0);
        setCustomerName("");
        setCustomerPhone("");
        const productsRes = await fetch("/api/products");
        if (productsRes.ok) {
          const data = await productsRes.json();
          setProducts(data.filter((product: { isPendingDelete?: boolean }) => !product.isPendingDelete));
        }
      } else {
        setPaymentError(result.error || "The sale did not save.");
      }
    } catch (error: any) {
      console.error("Sale error:", error);
      setPaymentError(error.message || "The sale did not save. Check the connection and try again.");
    } finally {
      setProcessing(false);
    }
  };

  // Print receipt
  const printReceipt = () => {
    window.print();
  };

  const sellingShopName = shops.find((shop) => shop.id === sellingShopId)?.name || shopName;
  const cartInvoice: InvoiceDocument = {
    shopName: sellingShopName,
    number: "Draft",
    issuedAt: new Date().toISOString(),
    customerName,
    customerPhone,
    lines: cart.map((item) => ({
      id: item.product.id,
      name: item.product.name,
      qty: item.quantity,
      unitPrice: item.product.price,
      amount: item.product.price * item.quantity,
    })),
    subtotal,
    discountAmount,
    discountPercent: discount,
    tax: taxAmount,
    total,
    currency,
  };
  const completedInvoice: InvoiceDocument | null = lastSale
    ? {
        shopName: lastSale.shopName || sellingShopName,
        number: lastSale.receiptNumber || lastSale.id,
        issuedAt: lastSale.createdAt,
        customerName: lastSale.customerName || lastSale.customer?.name,
        customerPhone: lastSale.customerPhone || lastSale.customer?.phone,
        lines: (lastSale.saleItems || []).map((item: { id: string; qty: number; unitPrice: number; subtotal: number; product: { name: string } }) => ({
          id: item.id,
          name: item.product.name,
          qty: item.qty,
          unitPrice: item.unitPrice,
          amount: item.subtotal,
        })),
        subtotal: lastSale.subtotal,
        discountAmount: lastSale.subtotal * (Number(lastSale.discount) / 100),
        discountPercent: Number(lastSale.discount) || 0,
        tax: Number(lastSale.tax) || 0,
        total: lastSale.total,
        currency,
      }
    : null;

  if (loading) {
    return (
      <AuthenticatedLayout>
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
          <div className="text-gray-500">Loading POS...</div>
        </div>
      </AuthenticatedLayout>
    );
  }

  return (
    <AuthenticatedLayout>
    <div className="min-h-screen bg-gray-50">
      {/* Receipt Modal */}
      {showReceipt && lastSale && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full mx-4">
            <div className="p-6">
              <div className="text-center mb-6">
                <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Check className="w-8 h-8 text-green-600" />
                </div>
                <h2 className="text-2xl font-bold text-gray-900">
                  Sale Completed!
                </h2>
                <p className="text-gray-500 mt-1">
                  Receipt: {lastSale.receiptNumber}
                </p>
                {lastSale.receiptSms?.status === "sent" && (
                  <p className="text-sm text-green-700 mt-2">Receipt texted to the customer.</p>
                )}
                {lastSale.receiptSms?.status === "failed" && (
                  <p className="text-sm text-amber-700 mt-2">
                    {lastSale.receiptSms.detail || "Number saved. The receipt text did not go through."}
                  </p>
                )}
                {lastSale.customerPhone && (
                  <p className="text-sm text-slate-600 mt-2">
                    {lastSale.customerName || "Customer"} · {lastSale.customerPhone}
                  </p>
                )}
              </div>

              <div className="receipt-print bg-gray-50 p-4 rounded-lg mb-6 font-mono text-sm">
                <div className="text-center mb-4">
                  <p className="font-bold">{shopName}</p>
                  <p className="text-xs text-gray-500">
                    {format(new Date(lastSale.createdAt), "MMM d, yyyy h:mm a")}
                  </p>
                </div>
                <div className="border-t border-b border-gray-300 py-2 mb-2">
                  {lastSale.saleItems.map((item: any) => (
                    <div key={item.id} className="flex justify-between py-1">
                      <span>
                        {item.product.name} x{item.qty}
                      </span>
                      <span>{formatCurrency(item.subtotal, currency)}</span>
                    </div>
                  ))}
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span>Subtotal:</span>
                    <span>{formatCurrency(lastSale.subtotal, currency)}</span>
                  </div>
                  {lastSale.discount > 0 && (
                    <div className="flex justify-between text-red-600">
                      <span>Discount ({lastSale.discount}%):</span>
                      <span>
                        -{formatCurrency(
                          lastSale.subtotal * (Number(lastSale.discount) / 100),
                          currency
                        )}
                      </span>
                    </div>
                  )}
                  {Number(lastSale.tax) > 0 && (
                    <div className="flex justify-between">
                      <span>Tax:</span>
                      <span>{formatCurrency(lastSale.tax, currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-lg">
                    <span>Total:</span>
                    <span>{formatCurrency(lastSale.total, currency)}</span>
                  </div>
                  <div className="border-t border-gray-300 mt-2 pt-2">
                    {lastSale.payments.map((payment: any) => (
                      <div key={payment.id} className="flex justify-between">
                        <span>
                          {payment.method === "MOBILE_MONEY" 
                            ? `Mobile Money (${payment.reference || ""})` 
                            : payment.method}:
                        </span>
                        <span>{formatCurrency(payment.amount, currency)}</span>
                      </div>
                    ))}
                    <div className="flex justify-between font-bold mt-1">
                      <span>Change:</span>
                      <span>
                        {formatCurrency(
                          lastSale.payments.reduce(
                            (s: number, p: any) => s + p.amount,
                            0
                          ) - lastSale.total,
                          currency
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={printReceipt}
                  className="btn btn-secondary flex-1 flex items-center justify-center gap-2"
                >
                  <Printer className="w-4 h-4" />
                  Print
                </button>
                <button
                  onClick={() => setInvoiceSource("sale")}
                  className="btn btn-secondary flex-1 flex items-center justify-center gap-2"
                >
                  <FileText className="w-4 h-4" />
                  Make invoice
                </button>
                <button
                  onClick={() => {
                    setShowReceipt(false);
                    setLastSale(null);
                    barcodeInputRef.current?.focus();
                  }}
                  className="btn btn-primary flex-1"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {isPaymentModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full mx-4">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold text-gray-900">
                  {payStep === "customer" ? "Customer" : "Payment"}
                </h2>
                <button
                  onClick={() => {
                    setIsPaymentModalOpen(false);
                    setAddingPaymentMethod(null);
                    setPaymentAmountInput("");
                    setMomoPhoneInput("");
                    setPaymentError("");
                  }}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 mb-4 text-xs font-semibold">
                {["Ticket", "Customer", "Pay"].map((label, index) => {
                  const active = (payStep === "customer" && index <= 1) || (payStep === "pay" && index <= 2);
                  const current = (payStep === "customer" && index === 1) || (payStep === "pay" && index === 2);
                  return (
                    <div
                      key={label}
                      className={`rounded-full px-2 py-1 text-center ${
                        current ? "bg-slate-950 text-white" : active ? "bg-slate-200 text-slate-800" : "bg-slate-100 text-slate-400"
                      }`}
                    >
                      {index + 1}. {label}
                    </div>
                  );
                })}
              </div>

              <div className="mb-4">
                <div className="text-center p-4 bg-gray-50 rounded-lg">
                  <p className="text-sm text-gray-500">{due > 0 ? "Still to pay" : "Change"}</p>
                  <p className="text-3xl font-bold text-gray-900">
                    {formatCurrency(due > 0 ? due : change, currency)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">Total {formatCurrency(total, currency)}</p>
                </div>
              </div>

              {payStep === "customer" && (
                <div className="mb-6 space-y-2">
                  <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider">
                    Who is buying
                  </label>
                  <input
                    className="input w-full"
                    placeholder="Name, or leave blank for a walk-in"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                  />
                  <input
                    className="input w-full"
                    placeholder="Phone for the receipt text"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                  />
                  <label className="flex items-center gap-2 text-sm text-gray-700">
                    <input
                      type="checkbox"
                      checked={textOffers}
                      onChange={(e) => setTextOffers(e.target.checked)}
                    />
                    Text new arrivals and promotions
                  </label>
                  <button
                    type="button"
                    className="btn btn-primary w-full h-12"
                    onClick={() => {
                      setPayStep("pay");
                      setPaymentError("");
                    }}
                  >
                    Continue to payment
                  </button>
                </div>
              )}

              {payStep === "pay" && addingPaymentMethod ? (
                <div className="bg-gray-50 p-4 rounded-lg border border-gray-200 mb-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-gray-800">
                      Add {addingPaymentMethod === "MOBILE_MONEY" ? "Mobile Money" : addingPaymentMethod === "CASH" ? "Cash" : "Card"} Payment
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingPaymentMethod(null);
                        setPaymentAmountInput("");
                        setMomoPhoneInput("");
                      }}
                      className="text-primary-600 hover:text-primary-700 text-sm font-semibold"
                    >
                      Back
                    </button>
                  </div>

                  {addingPaymentMethod === "MOBILE_MONEY" && (
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1">
                        Phone Number *
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. 0244123456"
                        value={momoPhoneInput}
                        onChange={(e) => setMomoPhoneInput(e.target.value)}
                        className="input w-full"
                        autoFocus
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1">
                      Amount ({currency}) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={paymentAmountInput}
                      onChange={(e) => setPaymentAmountInput(e.target.value)}
                      className="input w-full"
                      autoFocus={addingPaymentMethod !== "MOBILE_MONEY"}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const amt = parseFloat(paymentAmountInput);
                      if (isNaN(amt) || amt <= 0) {
                        setPaymentError("Enter an amount greater than 0.");
                        return;
                      }
                      if (addingPaymentMethod === "MOBILE_MONEY" && !momoPhoneInput.trim()) {
                        setPaymentError("Enter the Mobile Money number.");
                        return;
                      }
                      setPaymentError("");

                      setPayments((prev) => [
                        ...prev,
                        {
                          method: addingPaymentMethod,
                          amount: amt,
                          ...(addingPaymentMethod === "MOBILE_MONEY" ? { reference: momoPhoneInput.trim() } : {}),
                        },
                      ]);

                      // Reset state
                      setAddingPaymentMethod(null);
                      setPaymentAmountInput("");
                      setMomoPhoneInput("");
                    }}
                    className="btn btn-primary w-full py-2.5"
                  >
                    Confirm Payment
                  </button>
                </div>
              ) : payStep === "pay" ? (
                <div className="space-y-4 mb-6">
                  <div className="flex items-center justify-between">
                    <h3 className="font-medium text-gray-700">Payment method</h3>
                    <button type="button" className="text-sm font-semibold text-primary-600" onClick={() => setPayStep("customer")}>
                      Customer
                    </button>
                  </div>
                  {[
                    { id: "CASH", label: "Cash", icon: Banknote },
                    { id: "CARD", label: "Card", icon: CreditCard },
                    { id: "MOBILE_MONEY", label: "Mobile Money", icon: Smartphone },
                  ].map((method) => (
                    <button
                      key={method.id}
                      onClick={() => {
                        setAddingPaymentMethod(method.id as "CASH" | "CARD" | "MOBILE_MONEY");
                        // Autofill remaining amount to pay
                        const paidSoFar = payments.reduce((sum, p) => sum + p.amount, 0);
                        const remaining = Math.max(0, total - paidSoFar);
                        setPaymentAmountInput(remaining > 0 ? remaining.toFixed(2) : "");
                      }}
                      className="w-full flex items-center gap-3 p-4 border border-gray-200 rounded-lg hover:border-primary-500 hover:bg-primary-50 transition-colors text-left"
                    >
                      <method.icon className="w-6 h-6 text-gray-600" />
                      <span className="font-medium">{method.label}</span>
                    </button>
                  ))}
                  {due > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayments((prev) => [...prev, { method: "CASH", amount: due }]);
                        setPaymentError("");
                      }}
                      className="w-full h-12 rounded-xl bg-emerald-600 text-white font-semibold"
                    >
                      Cash {formatCurrency(due, currency)}
                    </button>
                  )}
                </div>
              ) : null}

              {payments.length > 0 && (
                <div className="mb-6">
                  <h3 className="font-medium text-gray-700 mb-2">Payments</h3>
                  {payments.map((payment, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between py-2 border-b border-gray-100"
                    >
                      <span className="text-sm text-gray-600">
                        {payment.method}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-medium">
                          {formatCurrency(payment.amount, currency)}
                        </span>
                        <button
                          onClick={() =>
                            setPayments((prev) => prev.filter((_, i) => i !== index))
                          }
                          className="text-red-500 hover:text-red-700"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                  <div className="flex items-center justify-between py-2 mt-2 font-bold">
                    <span>Total Paid:</span>
                    <span
                      className={
                        payments.reduce((s, p) => s + p.amount, 0) >= total
                          ? "text-green-600"
                          : "text-red-600"
                      }
                    >
                      {formatCurrency(payments.reduce((s, p) => s + p.amount, 0), currency)}
                    </span>
                  </div>
                </div>
              )}

              {paymentError && (
                <p className="mb-3 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{paymentError}</p>
              )}

              {payStep === "pay" && (
              <button
                onClick={completeSale}
                disabled={processing || paid < total}
                className="btn btn-primary w-full h-12 text-lg"
              >
                {processing ? "Saving the sale..." : change > 0 ? `Complete sale · change ${formatCurrency(change, currency)}` : "Complete sale"}
              </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Cart FAB */}
      <button
        onClick={() => setIsCartOpen(true)}
        className="lg:hidden fixed bottom-6 right-6 z-30 w-16 h-16 bg-primary-600 text-white rounded-full shadow-lg shadow-primary-600/30 flex items-center justify-center hover:bg-primary-700 active:scale-95 transition-all"
      >
        <ShoppingCart className="w-6 h-6" />
        {cart.length > 0 && (
          <span className="absolute -top-1 -right-1 w-6 h-6 bg-red-500 text-white text-xs font-bold rounded-full flex items-center justify-center shadow-md">
            {cart.reduce((sum, item) => sum + item.quantity, 0)}
          </span>
        )}
      </button>

      {/* Mobile Cart Overlay */}
      {isCartOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black bg-opacity-50 z-40"
          onClick={() => setIsCartOpen(false)}
        />
      )}

      {/* Main POS Layout */}
      <div className="flex flex-col lg:flex-row h-[calc(100vh-64px)] lg:h-screen">
        {/* Left: Products */}
        <div className="flex-1 flex flex-col min-h-0">
          {/* Search & Barcode */}
          <div className="p-3 sm:p-4 bg-white border-b border-gray-200">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3 sm:mb-4">
               <div className="flex items-center gap-2">
                 <div className={`w-3 h-3 rounded-full ${isOnline ? 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.5)]' : 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)] animate-pulse'}`}></div>
                 <span className={`text-xs font-bold uppercase tracking-wider ${isOnline ? 'text-green-600' : 'text-red-600'}`}>
                   {isOnline ? 'Online' : 'Offline'}
                 </span>
               </div>
               {shops.length > 0 && (
                 <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                   Selling from
                   <select
                     className="input h-9 w-auto"
                     value={sellingShopId}
                     onChange={(event) => setSellingShopId(event.target.value)}
                   >
                     {shops.map((shop) => (
                       <option key={shop.id} value={shop.id}>{shop.name}</option>
                     ))}
                   </select>
                 </label>
               )}
            </div>
            {categories.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-3">
                {categories.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setCategory(name)}
                    className={`shrink-0 h-9 px-3 rounded-full text-sm font-semibold border ${
                      category === name
                        ? "bg-slate-950 text-white border-slate-950"
                        : "bg-white text-slate-700 border-slate-200"
                    }`}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
              <form onSubmit={handleBarcodeSubmit} className="flex-1">
                <div className="relative">
                  <Barcode className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                  <input
                    ref={barcodeInputRef}
                    type="text"
                    value={barcodeValue}
                    onChange={(e) => setBarcodeValue(e.target.value)}
                    placeholder="Scan barcode..."
                    className="input pl-10"
                    autoFocus
                  />
                </div>
                {scanNotice && <p className="text-xs text-rose-600 mt-1">{scanNotice}</p>}
              </form>
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search products..."
                  className="input pl-10"
                />
              </div>
            </div>
          </div>

          {/* Products Grid */}
          <div className="flex-1 overflow-auto p-3 sm:p-4 pb-24 lg:pb-4">
            <div className="pos-grid">
              {filteredProducts.length === 0 && (
                <p className="col-span-full text-center text-slate-500 py-16">No products match that search.</p>
              )}
              {filteredProducts.map((product) => (
                <div
                  key={product.id}
                  onClick={() => addToCart(product)}
                  className={`product-card rounded-2xl border-slate-200 ${
                    availableQty(product) <= 0 ? "opacity-50 cursor-not-allowed" : ""
                  }`}
                >
                  <div className={`h-1.5 rounded-full mb-3 ${availableQty(product) <= 0 ? "bg-rose-400" : availableQty(product) <= product.lowStockThreshold ? "bg-amber-400" : "bg-emerald-500"}`} />
                  <div className="font-semibold text-slate-950 truncate text-sm sm:text-base">
                    {product.name}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">{product.category?.name || "Uncategorized"}</div>
                  <div className="mt-3 text-lg font-bold text-slate-950">
                    {formatCurrency(product.price, currency)}
                  </div>
                  <div className="mt-2 flex justify-between text-[11px] font-semibold uppercase tracking-wide">
                    <span className={availableQty(product) <= product.lowStockThreshold ? "text-rose-600" : "text-slate-500"}>
                      Shop {availableQty(product)}
                    </span>
                    <span className="text-slate-400">Wh {product.warehouseQty ?? 0}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Cart — desktop sidebar, mobile slide-over */}
        <div className={`fixed lg:static inset-y-0 right-0 z-50 lg:z-auto w-[85vw] sm:w-96 bg-white border-l border-gray-200 flex flex-col transform transition-transform duration-300 ease-in-out lg:transform-none ${
          isCartOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
        }`}>
          <div className="p-4 border-b border-gray-200">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-gray-600" />
              <h2 className="font-semibold text-gray-900">Cart</h2>
              <span className="ml-auto bg-primary-100 text-primary-700 text-xs font-medium px-2 py-1 rounded-full">
                {cart.reduce((sum, item) => sum + item.quantity, 0)} items
              </span>
              <button
                onClick={() => setIsCartOpen(false)}
                className="lg:hidden ml-2 p-1 text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Cart Items */}
          <div className="flex-1 overflow-auto p-4">
            {cart.length === 0 ? (
              <div className="text-center text-gray-500 py-12">
                <ShoppingCart className="w-12 h-12 mx-auto mb-4 text-gray-300" />
                <p>Cart is empty</p>
                <p className="text-sm mt-1">Scan or search products to add</p>
              </div>
            ) : (
              <div className="space-y-2">
                {cart.map((item) => (
                  <div
                    key={item.product.id}
                    className="cart-item bg-gray-50 rounded-lg px-3"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm text-gray-900 truncate">
                        {item.product.name}
                      </div>
                      <div className="text-xs text-gray-500">
                        {formatCurrency(item.product.price, currency)} each
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => updateQuantity(item.product.id, -1)}
                        className="w-7 h-7 flex items-center justify-center rounded bg-gray-200 hover:bg-gray-300"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-8 text-center font-medium text-sm">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() => updateQuantity(item.product.id, 1)}
                        className="w-7 h-7 flex items-center justify-center rounded bg-gray-200 hover:bg-gray-300"
                        disabled={item.quantity >= availableQty(item.product)}
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => removeFromCart(item.product.id)}
                        className="w-7 h-7 flex items-center justify-center rounded bg-red-100 text-red-600 hover:bg-red-200 ml-2"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Totals & Actions */}
          <div className="border-t border-gray-200 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <label className="text-sm text-gray-600">Discount %</label>
              <input
                type="number"
                min="0"
                max="100"
                value={discount}
                onChange={(e) => setDiscount(parseFloat(e.target.value) || 0)}
                className="input w-20 text-center"
              />
            </div>

            <div className="space-y-1 text-sm">
              <div className="flex justify-between text-gray-600">
                <span>Subtotal:</span>
                <span>{formatCurrency(subtotal, currency)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-red-600">
                  <span>Discount:</span>
                  <span>-{formatCurrency(discountAmount, currency)}</span>
                </div>
              )}
              {taxRate > 0 && (
                <div className="flex justify-between text-gray-600">
                  <span>Tax ({taxRate}%):</span>
                  <span>{formatCurrency(taxAmount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-lg font-bold text-gray-900 pt-2 border-t border-gray-200">
                <span>Total:</span>
                <span>{formatCurrency(total, currency)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setInvoiceSource("cart")}
              disabled={cart.length === 0}
              className="btn btn-secondary w-full h-11"
            >
              <FileText className="w-4 h-4 mr-2" />
              Make invoice
            </button>
            <button
              onClick={() => {
                setAddingPaymentMethod(null);
                setPaymentAmountInput("");
                setMomoPhoneInput("");
                setPaymentError("");
                setPayStep("customer");
                setIsPaymentModalOpen(true);
                setIsCartOpen(false);
              }}
              disabled={cart.length === 0}
              className="btn btn-primary w-full h-12 text-lg font-medium"
            >
              <CreditCard className="w-5 h-5 mr-2" />
              Process Payment
            </button>
          </div>
        </div>
    </div>
    </div>
    {invoiceSource === "cart" && (
      <InvoiceSheet
        invoice={cartInvoice}
        onClose={() => setInvoiceSource(null)}
        onCustomerChange={(name, phone) => {
          setCustomerName(name);
          setCustomerPhone(phone);
        }}
      />
    )}
    {invoiceSource === "sale" && completedInvoice && (
      <InvoiceSheet invoice={completedInvoice} onClose={() => setInvoiceSource(null)} />
    )}
    </AuthenticatedLayout>
  );
}

// SyncStatus component removed
