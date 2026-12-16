"use client";

import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import {
  Plus,
  Edit,
  Trash2,
  Search,
  Package,
  AlertTriangle,
  X,
} from "lucide-react";
import { format } from "date-fns";
import AuthenticatedLayout from "@/components/AuthenticatedLayout";
import Modal from "@/components/Modal";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useToast, ToastContainer } from "@/components/Toast";
import { formatCurrency } from "@/lib/currency";

interface Product {
  id: string;
  name: string;
  barcode: string | null;
  categoryId: string;
  price: number;
  cost: number;
  stockQty: number;
  shopQty?: number;
  warehouseQty?: number;
  locations?: { id: string; name: string; kind: string; qty: number }[];
  lowStockThreshold: number;
  isActive: boolean;
  isPendingDelete?: boolean;
  createdBy?: {
    name: string;
    role: { name: string };
  } | null;
  category: {
    id: string;
    name: string;
  } | null;
  createdAt: string;
}

interface Category {
  id: string;
  name: string;
  description: string | null;
}

export default function ProductsPage() {
  const { data: session } = useSession();
  const { toasts, success, error: showError, removeToast } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    barcode: "",
    categoryId: "",
    price: 0,
    cost: 0,
    stockQty: 0,
    lowStockThreshold: 5,
  });
  const [currency, setCurrency] = useState("GHS");

  // Delete confirmation state
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [productToDelete, setProductToDelete] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const isAdmin = session?.user?.role?.name === "admin";
  const isManager = session?.user?.role?.name === "manager";
  const canEdit = isAdmin || isManager;

  useEffect(() => {
    fetchSettings();
    fetchData();
  }, []);

  const fetchSettings = async () => {
    try {
      const response = await fetch("/api/settings");
      if (response.ok) {
        const data = await response.json();
        setCurrency(data.currency || "GHS");
      }
    } catch (error) {
      console.error("Failed to fetch settings:", error);
    }
  };

  const fetchData = async () => {
    try {
      const [productsRes, categoriesRes] = await Promise.all([
        fetch("/api/products"),
        fetch("/api/categories"),
      ]);

      if (productsRes.ok) {
        const data = await productsRes.json();
        setProducts(data);
      }

      if (categoriesRes.ok) {
        const data = await categoriesRes.json();
        setCategories(data);
      }
    } catch (err) {
      console.error("Failed to fetch data:", err);
      showError("Error", "Failed to load data");
    } finally {
      setLoading(false);
    }
  };

  const filteredProducts = products.filter(
    (p) =>
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.barcode?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      const url = editingProduct
        ? `/api/products/${editingProduct.id}`
        : "/api/products";
      const method = editingProduct ? "PUT" : "POST";

      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      if (response.ok) {
        fetchData();
        closeModal();
        success(
          editingProduct ? "Product Updated" : "Product Created",
          `Product "${formData.name}" has been ${editingProduct ? "updated" : "created"} successfully.`
        );
      } else {
        const errorData = await response.json();
        showError("Error", errorData.error || "Failed to save product");
      }
    } catch (err) {
      console.error("Error:", err);
      showError("Error", "Failed to save product");
    } finally {
      setIsSubmitting(false);
    }
  };

  const confirmDelete = (id: string) => {
    setProductToDelete(id);
    setShowDeleteDialog(true);
  };

  const handleDelete = async () => {
    if (!productToDelete) return;
    setIsDeleting(true);

    try {
      const response = await fetch(`/api/products/${productToDelete}`, {
        method: "DELETE",
      });

      if (response.ok) {
        const result = await response.json();
        fetchData();
        if (result.pendingApproval) {
          success(
            "Deletion Requested",
            "Your deletion request has been submitted for administrator approval."
          );
        } else {
          success("Product Deleted", "The product has been deleted successfully.");
        }
      } else {
        showError("Error", "Failed to delete product");
      }
    } catch (err) {
      console.error("Error:", err);
      showError("Error", "Failed to delete product");
    } finally {
      setIsDeleting(false);
      setShowDeleteDialog(false);
      setProductToDelete(null);
    }
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setFormData({
      name: product.name,
      barcode: product.barcode || "",
      categoryId: product.categoryId,
      price: product.price,
      cost: product.cost,
      stockQty: product.stockQty,
      lowStockThreshold: product.lowStockThreshold,
    });
    setShowModal(true);
  };

  const openCreateModal = () => {
    setEditingProduct(null);
    setFormData({
      name: "",
      barcode: "",
      categoryId: categories[0]?.id || "",
      price: 0,
      cost: 0,
      stockQty: 0,
      lowStockThreshold: 5,
    });
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingProduct(null);
  };

  const lowStockProducts = products.filter(
    (p) => (p.shopQty ?? p.stockQty) <= p.lowStockThreshold
  );

  if (loading) {
    return (
      <AuthenticatedLayout>
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
          <div className="text-gray-500">Loading...</div>
        </div>
      </AuthenticatedLayout>
    );
  }

  return (
    <AuthenticatedLayout>
      <div className="min-h-screen bg-gray-50">
        {/* Toast Notifications */}
        <ToastContainer toasts={toasts} onRemove={removeToast} />

        {/* Header */}
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-[0.16em] text-slate-400">Catalog</p>
              <h1 className="text-2xl font-bold text-slate-950">Products</h1>
              <p className="text-sm text-slate-500 mt-1">
                Price, shop floor, and warehouse on every card
              </p>
            </div>
            {canEdit && (
              <button
                onClick={openCreateModal}
                className="btn btn-primary flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Add Product
              </button>
            )}
          </div>
        </header>

        <main className="p-6 max-w-7xl mx-auto">
          {/* Alerts */}
          {lowStockProducts.length > 0 && (
            <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 text-red-600" />
              <div>
                <p className="font-medium text-red-800">
                  {lowStockProducts.length} product(s) are low on stock
                </p>
                <p className="text-sm text-red-600">
                  Products that need restocking
                </p>
              </div>
            </div>
          )}

          {/* Search */}
          <div className="card mb-6">
            <div className="card-content">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search products by name or barcode..."
                  className="input pl-10"
                />
              </div>
            </div>
          </div>

          {/* Products Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredProducts.map((product) => (
              <div key={product.id} className={`card relative overflow-hidden transition-all duration-200 ${product.isPendingDelete ? "border-amber-200 bg-amber-50/20" : ""}`}>
                {product.isPendingDelete && (
                  <div className="absolute top-0 right-0 left-0 bg-amber-500 text-white text-[10px] font-bold text-center py-1 uppercase tracking-wider shadow-sm">
                    Pending Delete Approval
                  </div>
                )}
                <div className={`p-4 ${product.isPendingDelete ? "pt-7" : ""}`}>
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex-1 min-w-0">
                      <h3 className="font-medium text-gray-900 truncate">
                        {product.name}
                      </h3>
                      <p className="text-sm text-gray-500">
                        {product.category?.name || "Uncategorized"}
                      </p>
                    </div>
                    {canEdit && (
                      <div className="flex items-center gap-1 ml-2">
                        <button
                          onClick={() => openEditModal(product)}
                          disabled={product.isPendingDelete}
                          className={`p-1 rounded transition-colors ${product.isPendingDelete ? "text-gray-300 cursor-not-allowed" : "text-gray-400 hover:text-primary-600 hover:bg-gray-100"}`}
                          title={product.isPendingDelete ? "Pending deletion approval" : "Edit"}
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => confirmDelete(product.id)}
                          disabled={product.isPendingDelete}
                          className={`p-1 rounded transition-colors ${product.isPendingDelete ? "text-gray-300 cursor-not-allowed" : "text-gray-400 hover:text-red-600 hover:bg-gray-100"}`}
                          title={product.isPendingDelete ? "Pending deletion approval" : "Delete"}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {product.barcode && (
                    <p className="text-xs text-gray-500 mb-2 font-mono">
                      Barcode: {product.barcode}
                    </p>
                  )}

                  <div className="mt-4">
                    <div className="text-2xl font-bold text-slate-950">
                      {formatCurrency(product.price, currency)}
                    </div>
                    {(product.locations && product.locations.length > 0
                      ? product.locations
                      : [
                          { id: "shop", name: "Shop", kind: "STORE", qty: product.shopQty ?? product.stockQty },
                          { id: "warehouse", name: "Warehouse", kind: "WAREHOUSE", qty: product.warehouseQty ?? 0 },
                        ]
                    ).map((location) => (
                      <StockMeter
                        key={location.id}
                        label={location.name}
                        qty={location.qty}
                        low={location.kind === "STORE" && location.qty <= product.lowStockThreshold}
                      />
                    ))}
                  </div>

                  <div className="mt-3 pt-3 border-t border-gray-100 text-[10px] text-gray-400 flex flex-col gap-1">
                    <div className="flex justify-between">
                      <span>Cost: {formatCurrency(product.cost, currency)}</span>
                      <span>
                        Added {format(new Date(product.createdAt), "MMM d, yyyy")}
                      </span>
                    </div>
                    {product.createdBy && (
                      <div className="text-right italic">
                        by {product.createdBy.name} ({product.createdBy.role?.name})
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {filteredProducts.length === 0 && (
            <div className="text-center py-12 text-gray-500">
              <Package className="w-12 h-12 mx-auto mb-4 text-gray-300" />
              <p>No products found</p>
            </div>
          )}
        </main>

        {/* Product Modal */}
        <Modal
          isOpen={showModal}
          onClose={closeModal}
          title={editingProduct ? "Edit Product" : "Add Product"}
          size="md"
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="label block mb-1">Name *</label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) =>
                  setFormData({ ...formData, name: e.target.value })
                }
                className="input"
                required
              />
            </div>

            <div>
              <label className="label block mb-1">Barcode</label>
              <input
                type="text"
                value={formData.barcode}
                onChange={(e) =>
                  setFormData({ ...formData, barcode: e.target.value })
                }
                className="input"
              />
            </div>

            <div>
              <label className="label block mb-1">Category *</label>
              <select
                value={formData.categoryId}
                onChange={(e) =>
                  setFormData({ ...formData, categoryId: e.target.value })
                }
                className="input"
                required
              >
                <option value="">Select category</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label block mb-1">Selling Price *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={formData.price}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      price: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="input"
                  required
                />
              </div>
              <div>
                <label className="label block mb-1">Cost Price *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={formData.cost}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      cost: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="input"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label block mb-1">Stock Quantity</label>
                <input
                  type="number"
                  min="0"
                  value={formData.stockQty}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      stockQty: parseInt(e.target.value) || 0,
                    })
                  }
                  className="input"
                />
              </div>
              <div>
                <label className="label block mb-1">Low Stock Threshold</label>
                <input
                  type="number"
                  min="0"
                  value={formData.lowStockThreshold}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      lowStockThreshold: parseInt(e.target.value) || 5,
                    })
                  }
                  className="input"
                />
              </div>
            </div>

            <div className="flex gap-3 pt-4">
              <button
                type="button"
                onClick={closeModal}
                className="btn btn-secondary flex-1"
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary flex-1"
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <svg
                      className="animate-spin h-4 w-4 mr-2"
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                    >
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      ></circle>
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                      ></path>
                    </svg>
                    Saving...
                  </>
                ) : (
                  editingProduct ? "Update" : "Create"
                )}
              </button>
            </div>
          </form>
        </Modal>

        {/* Delete Confirmation Dialog */}
        <ConfirmDialog
          isOpen={showDeleteDialog}
          onClose={() => {
            setShowDeleteDialog(false);
            setProductToDelete(null);
          }}
          onConfirm={handleDelete}
          title={isAdmin ? "Delete Product" : "Request Product Deletion"}
          message={
            isAdmin
              ? "Are you sure you want to delete this product? This action cannot be undone."
              : "As a store manager, deleting this product requires administrator approval. A deletion request will be submitted to the administrator. Proceed?"
          }
          confirmText={isAdmin ? "Delete" : "Submit Request"}
          cancelText="Cancel"
          type={isAdmin ? "danger" : "warning"}
          isLoading={isDeleting}
        />
      </div>
    </AuthenticatedLayout>
  );
}

function StockMeter({ label, qty, low = false }: { label: string; qty: number; low?: boolean }) {
  const width = Math.min(100, qty * 8);
  return (
    <div className="mt-2">
      <div className="flex justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        <span>{label}</span>
        <span className={low ? "text-rose-600" : "text-slate-700"}>{qty}</span>
      </div>
      <div className="h-1.5 rounded-full bg-slate-100 mt-1 overflow-hidden">
        <div
          className={`h-full rounded-full ${low ? "bg-rose-500" : label === "Warehouse" ? "bg-amber-400" : "bg-emerald-500"}`}
          style={{ width: `${Math.max(qty > 0 ? 8 : 0, width)}%` }}
        />
      </div>
    </div>
  );
}