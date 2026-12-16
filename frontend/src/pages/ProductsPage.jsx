import React, { useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { callBackend, db } from '../firebase';
import { formatINR } from '../utils/format';
import BarcodeSvg from '../components/BarcodeSvg';
import ConfirmModal from '../components/ConfirmModal';
import {
  AlertIcon,
  BarcodeIcon,
  CheckCircleIcon,
  EditIcon,
  PlusIcon,
  SearchIcon,
  TagIcon,
  TrashIcon,
} from '../components/Icons';

const EMPTY_FORM = {
  name: '',
  category: 'Shoes',
  brand: '',
  size: '',
  color: '',
  barcode: '',
  costPrice: '',
  sellingPrice: '',
  gstPercent: '12',
  stock: '10',
  lowStockLevel: '5',
};

export default function ProductsPage({ products, categories }) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [seeding, setSeeding] = useState(false);

  const categoryNames = useMemo(
    () => categories.map((c) => c.name).filter(Boolean),
    [categories]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.brand || '').toLowerCase().includes(q) ||
        String(p.barcode || '').toLowerCase().includes(q) ||
        String(p.category || '').toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, products, search]);

  async function handleGenerateBarcode() {
    setGeneratingCode(true);
    setError('');
    try {
      const res = await callBackend('generate_barcode');
      setForm((prev) => ({ ...prev, barcode: res.data.barcode }));
    } catch {
      // Fallback client-side unique numeric barcode if offline
      const fallback = '890' + String(Date.now()).slice(-10);
      setForm((prev) => ({ ...prev, barcode: fallback }));
    } finally {
      setGeneratingCode(false);
    }
  }

  async function openNewModal(prefill = null) {
    setError('');
    setEditingId(null);
    const base = prefill
      ? {
          ...EMPTY_FORM,
          name: prefill.name,
          category: prefill.category || categoryNames[0] || 'Shoes',
          brand: prefill.brand || '',
          size: '',
          color: '',
          barcode: '',
          costPrice: String(prefill.costPrice ?? ''),
          sellingPrice: String(prefill.sellingPrice ?? ''),
          gstPercent: String(prefill.gstPercent ?? '12'),
          stock: '10',
          lowStockLevel: String(prefill.lowStockLevel ?? '5'),
        }
      : {
          ...EMPTY_FORM,
          category: categoryNames[0] || 'Shoes',
        };
    setForm(base);
    setModalOpen(true);

    // Auto-generate barcode right away for new products/variants
    setGeneratingCode(true);
    try {
      const res = await callBackend('generate_barcode');
      setForm((prev) => ({ ...prev, barcode: res.data.barcode }));
    } catch {
      setForm((prev) => ({
        ...prev,
        barcode: '890' + String(Date.now()).slice(-10),
      }));
    } finally {
      setGeneratingCode(false);
    }
  }

  function openEditModal(product) {
    setError('');
    setEditingId(product.id);
    setForm({
      name: product.name || '',
      category: product.category || categoryNames[0] || 'Shoes',
      brand: product.brand || '',
      size: product.size || '',
      color: product.color || '',
      barcode: product.barcode || '',
      costPrice: String(product.costPrice ?? ''),
      sellingPrice: String(product.sellingPrice ?? ''),
      gstPercent: String(product.gstPercent ?? '12'),
      stock: String(product.stock ?? '0'),
      lowStockLevel: String(product.lowStockLevel ?? '5'),
    });
    setModalOpen(true);
  }

  async function handleSaveProduct(e) {
    e.preventDefault();
    setError('');

    if (!form.name.trim()) {
      setError('Product name is required.');
      return;
    }
    if (!form.barcode.trim()) {
      setError('Barcode is required. Click Auto-generate.');
      return;
    }

    const payload = {
      name: form.name.trim(),
      category: form.category.trim() || 'Shoes',
      brand: form.brand.trim(),
      size: form.size.trim(),
      color: form.color.trim(),
      barcode: form.barcode.trim(),
      costPrice: Math.max(0, Number(form.costPrice || 0)),
      sellingPrice: Math.max(0, Number(form.sellingPrice || 0)),
      gstPercent: Math.min(100, Math.max(0, Number(form.gstPercent || 0))),
      stock: Math.max(0, Math.floor(Number(form.stock || 0))),
      lowStockLevel: Math.max(0, Math.floor(Number(form.lowStockLevel || 0))),
      active: true,
      updatedAt: serverTimestamp(),
    };

    const duplicate = products.find(
      (p) => p.barcode === payload.barcode && p.id !== editingId
    );
    if (duplicate) {
      setError(`Barcode ${payload.barcode} is already used by "${duplicate.name}".`);
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await updateDoc(doc(db, 'products', editingId), payload);
        setNotice(`Updated "${payload.name}".`);
      } else {
        await addDoc(collection(db, 'products'), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        setNotice(`Added "${payload.name}" with barcode ${payload.barcode}.`);
      }
      setModalOpen(false);
    } catch (err) {
      setError(err?.message || 'Could not save product.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'products', deleteTarget.id));
      setNotice(`Deleted "${deleteTarget.name}".`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err?.message || 'Could not delete product.');
    } finally {
      setDeleting(false);
    }
  }

  async function handleAddCategory(e) {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    if (categoryNames.some((c) => c.toLowerCase() === trimmed.toLowerCase())) return;
    await addDoc(collection(db, 'categories'), {
      name: trimmed,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setNewCategoryName('');
  }

  async function handleDeleteCategory(catId) {
    await deleteDoc(doc(db, 'categories', catId));
  }

  async function handleSeedDemo() {
    setSeeding(true);
    setError('');
    try {
      const res = await callBackend('seed_demo_data');
      setNotice(
        `Demo catalog loaded: ${res.data.productsAdded} products and ${res.data.categoriesAdded} categories added.`
      );
    } catch (err) {
      setError(err?.message || 'Could not load demo products.');
    } finally {
      setSeeding(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Products</h1>
          <p className="page-subtitle">
            Manage shoes and accessories, size/color variants, prices, and barcodes
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-outline" onClick={() => setCatModalOpen(true)}>
            <TagIcon size={18} />
            <span>Categories ({categoryNames.length})</span>
          </button>
          {products.length < 5 && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={handleSeedDemo}
              disabled={seeding}
            >
              <span>{seeding ? 'Loading...' : 'Load 15 Demo Products'}</span>
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => openNewModal()}>
            <PlusIcon size={18} />
            <span>Add Product</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="alert-banner alert-success" role="status">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <CheckCircleIcon size={18} />
            <span>{notice}</span>
          </span>
          <button type="button" className="btn btn-sm btn-outline" onClick={() => setNotice('')}>
            Dismiss
          </button>
        </div>
      )}

      {error && !modalOpen && (
        <div className="alert-banner alert-error" role="alert">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <AlertIcon size={18} />
            <span>{error}</span>
          </span>
        </div>
      )}

      <div className="card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 260px', position: 'relative' }}>
            <input
              type="text"
              className="input"
              placeholder="Search by product name, brand, or barcode..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="select"
            style={{ width: 'auto', minWidth: 210 }}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
          >
            <option value="All">All Categories</option>
            {categoryNames.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {filteredProducts.length === 0 ? (
          <div className="empty-state">
            <SearchIcon size={36} />
            <div className="empty-state-title">No products found</div>
            <p style={{ margin: '0 0 14px' }}>
              Add your first product or load the 15 sample footwear & accessories items.
            </p>
            <button type="button" className="btn btn-primary" onClick={() => openNewModal()}>
              Add Product
            </button>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Barcode</th>
                  <th>MRP (Selling)</th>
                  <th>GST</th>
                  <th>Stock</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((p) => {
                  const isLow = Number(p.stock) <= Number(p.lowStockLevel || 5);
                  return (
                    <tr key={p.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{p.name}</div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                          {[p.brand, p.size && `Size ${p.size}`, p.color]
                            .filter(Boolean)
                            .join(' • ')}
                        </div>
                      </td>
                      <td>{p.category}</td>
                      <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{p.barcode}</td>
                      <td style={{ fontWeight: 700 }}>{formatINR(p.sellingPrice)}</td>
                      <td>{p.gstPercent}%</td>
                      <td>
                        {p.stock <= 0 ? (
                          <span className="badge badge-error">
                            <AlertIcon size={14} /> Out of stock
                          </span>
                        ) : isLow ? (
                          <span className="badge badge-warning">
                            <AlertIcon size={14} /> Low ({p.stock})
                          </span>
                        ) : (
                          <span>{p.stock}</span>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline"
                            onClick={() => openEditModal(p)}
                          >
                            <EditIcon size={15} />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline"
                            title="Create size or color variant"
                            onClick={() => openNewModal(p)}
                          >
                            + Variant
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            style={{ color: 'var(--color-error)' }}
                            aria-label={`Delete ${p.name}`}
                            onClick={() => setDeleteTarget(p)}
                          >
                            <TrashIcon size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Product form">
          <div className="modal-card" style={{ maxWidth: 680 }}>
            <div className="modal-header">
              <h2 className="modal-title">
                {editingId ? 'Edit Product' : 'Add New Product'}
              </h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => setModalOpen(false)}
              >
                Close
              </button>
            </div>

            {error && (
              <div className="alert-banner alert-error" role="alert">
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSaveProduct}>
              <div className="form-grid">
                <div className="field field-full">
                  <label className="field-label" htmlFor="prod-name">
                    Product Name *
                  </label>
                  <input
                    id="prod-name"
                    className="input"
                    placeholder="e.g. StridePro Air Runner (Size 9, Navy)"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="prod-category">
                    Category
                  </label>
                  <select
                    id="prod-category"
                    className="select"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                  >
                    {categoryNames.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="prod-brand">
                    Brand
                  </label>
                  <input
                    id="prod-brand"
                    className="input"
                    placeholder="e.g. Nike, Bata, StridePro"
                    value={form.brand}
                    onChange={(e) => setForm({ ...form, brand: e.target.value })}
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="prod-size">
                    Size
                  </label>
                  <input
                    id="prod-size"
                    className="input"
                    placeholder="e.g. 8, 9, 10, Free, 100ml"
                    value={form.size}
                    onChange={(e) => setForm({ ...form, size: e.target.value })}
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="prod-color">
                    Color
                  </label>
                  <input
                    id="prod-color"
                    className="input"
                    placeholder="e.g. Black, Tan, White"
                    value={form.color}
                    onChange={(e) => setForm({ ...form, color: e.target.value })}
                  />
                </div>

                <div className="field field-full">
                  <label className="field-label" htmlFor="prod-barcode">
                    Barcode Number *
                  </label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      id="prod-barcode"
                      className="input"
                      style={{ fontFamily: 'monospace', fontWeight: 700 }}
                      value={form.barcode}
                      onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                      required
                    />
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={handleGenerateBarcode}
                      disabled={generatingCode}
                    >
                      <BarcodeIcon size={18} />
                      <span>{generatingCode ? 'Generating...' : 'Auto-generate'}</span>
                    </button>
                  </div>
                  <span className="field-helper">
                    Every size/color variant should have its own unique barcode.
                  </span>
                  {form.barcode && (
                    <div style={{ marginTop: 8, padding: 8, background: 'var(--color-bg)', borderRadius: 8, display: 'inline-block' }}>
                      <BarcodeSvg value={form.barcode} height={36} displayValue />
                    </div>
                  )}
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="prod-cost">
                    Cost Price (₹)
                  </label>
                  <input
                    id="prod-cost"
                    type="number"
                    min="0"
                    step="any"
                    className="input"
                    value={form.costPrice}
                    onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="prod-mrp">
                    Selling Price / MRP (₹) *
                  </label>
                  <input
                    id="prod-mrp"
                    type="number"
                    min="0"
                    step="any"
                    className="input"
                    value={form.sellingPrice}
                    onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
                    required
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="prod-gst">
                    GST %
                  </label>
                  <select
                    id="prod-gst"
                    className="select"
                    value={form.gstPercent}
                    onChange={(e) => setForm({ ...form, gstPercent: e.target.value })}
                  >
                    <option value="0">0%</option>
                    <option value="5">5%</option>
                    <option value="12">12%</option>
                    <option value="18">18%</option>
                    <option value="28">28%</option>
                  </select>
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="prod-stock">
                    Stock Quantity
                  </label>
                  <input
                    id="prod-stock"
                    type="number"
                    min="0"
                    className="input"
                    value={form.stock}
                    onChange={(e) => setForm({ ...form, stock: e.target.value })}
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="prod-low">
                    Low-Stock Alert Level
                  </label>
                  <input
                    id="prod-low"
                    type="number"
                    min="0"
                    className="input"
                    value={form.lowStockLevel}
                    onChange={(e) => setForm({ ...form, lowStockLevel: e.target.value })}
                  />
                  <span className="field-helper">
                    Show an amber warning when stock reaches this number or lower.
                  </span>
                </div>
              </div>

              <div className="modal-actions">
                <button type="button" className="btn btn-outline" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Categories Modal */}
      {catModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Manage categories">
          <div className="modal-card" style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <h2 className="modal-title">Product Categories</h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => setCatModalOpen(false)}
              >
                Close
              </button>
            </div>
            <form onSubmit={handleAddCategory} style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
              <input
                className="input"
                placeholder="Add new category (e.g. Shoe Laces)"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
              />
              <button type="submit" className="btn btn-primary">
                Add
              </button>
            </form>
            <div style={{ maxHeight: 300, overflowY: 'auto' }}>
              {categories.map((c) => (
                <div
                  key={c.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 4px',
                    borderBottom: '1px solid var(--color-border)',
                  }}
                >
                  <span>{c.name}</span>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    style={{ color: 'var(--color-error)' }}
                    onClick={() => handleDeleteCategory(c.id)}
                  >
                    <TrashIcon size={16} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Product */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete this product?"
        message={`Are you sure you want to delete "${deleteTarget?.name}"? Existing past bills will keep their records, but this barcode will no longer scan at the counter.`}
        confirmLabel="Yes, delete product"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
