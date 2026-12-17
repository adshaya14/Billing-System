import React, { useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  bulkImportProductsInFirestore,
  generateUniqueBarcodeInFirestore,
  seedDemoDataInFirestore,
} from '../services/posService';
import { formatINR } from '../utils/format';
import BarcodeSvg from '../components/BarcodeSvg';
import ConfirmModal from '../components/ConfirmModal';
import {
  AlertIcon,
  BarcodeIcon,
  CheckCircleIcon,
  EditIcon,
  PlusIcon,
  PrinterIcon,
  SearchIcon,
  TagIcon,
  TrashIcon,
} from '../components/Icons';

export default function ProductsPage({
  products,
  categories,
  settings,
  userProfile,
  onReprintSticker,
}) {
  const defaultGst = String(settings?.defaultGstPercent ?? 12);
  const [search, setSearch] = useState('');
  const [scanFind, setScanFind] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingOriginal, setEditingOriginal] = useState(null);
  const [form, setForm] = useState({
    name: '',
    category: 'Shoes',
    brand: '',
    size: '',
    color: '',
    barcode: '',
    costPrice: '',
    sellingPrice: '',
    gstPercent: defaultGst,
    stock: '10',
    lowStockLevel: '5',
  });
  const [saving, setSaving] = useState(false);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [seeding, setSeeding] = useState(false);

  // CSV Import (Phase 2)
  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState([]);
  const [importErrors, setImportErrors] = useState([]);
  const [importing, setImporting] = useState(false);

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

  function handleScanToFind(e) {
    e.preventDefault();
    const code = scanFind.trim();
    if (!code) return;
    setSearch(code);
    setCategoryFilter('All');
    const exact = products.find(
      (p) => String(p.barcode || '').trim().toLowerCase() === code.toLowerCase()
    );
    if (exact) {
      setNotice(`Found "${exact.name}" (Stock: ${exact.stock}, MRP: ${formatINR(exact.sellingPrice)})`);
    } else {
      setError(`No product found with barcode "${code}".`);
    }
    setScanFind('');
  }

  async function handleGenerateBarcode() {
    setGeneratingCode(true);
    setError('');
    try {
      const code = await generateUniqueBarcodeInFirestore();
      setForm((prev) => ({ ...prev, barcode: code }));
    } catch {
      setForm((prev) => ({ ...prev, barcode: '890' + String(Date.now()).slice(-10) }));
    } finally {
      setGeneratingCode(false);
    }
  }

  async function openNewModal(prefill = null) {
    setError('');
    setEditingId(null);
    setEditingOriginal(null);
    const base = prefill
      ? {
          name: prefill.name,
          category: prefill.category || categoryNames[0] || 'Shoes',
          brand: prefill.brand || '',
          size: '',
          color: '',
          barcode: '',
          costPrice: String(prefill.costPrice ?? ''),
          sellingPrice: String(prefill.sellingPrice ?? ''),
          gstPercent: String(prefill.gstPercent ?? defaultGst),
          stock: '10',
          lowStockLevel: String(prefill.lowStockLevel ?? '5'),
        }
      : {
          name: '',
          category: categoryNames[0] || 'Shoes',
          brand: '',
          size: '',
          color: '',
          barcode: '',
          costPrice: '',
          sellingPrice: '',
          gstPercent: defaultGst,
          stock: '10',
          lowStockLevel: '5',
        };
    setForm(base);
    setModalOpen(true);

    setGeneratingCode(true);
    try {
      const code = await generateUniqueBarcodeInFirestore();
      setForm((prev) => ({ ...prev, barcode: code }));
    } catch {
      setForm((prev) => ({ ...prev, barcode: '890' + String(Date.now()).slice(-10) }));
    } finally {
      setGeneratingCode(false);
    }
  }

  function openEditModal(product) {
    setError('');
    setEditingId(product.id);
    setEditingOriginal(product);
    setForm({
      name: product.name || '',
      category: product.category || categoryNames[0] || 'Shoes',
      brand: product.brand || '',
      size: product.size || '',
      color: product.color || '',
      barcode: product.barcode || '',
      costPrice: String(product.costPrice ?? ''),
      sellingPrice: String(product.sellingPrice ?? ''),
      gstPercent: String(product.gstPercent ?? defaultGst),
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

    const duplicate = products.find((p) => p.barcode === payload.barcode && p.id !== editingId);
    if (duplicate) {
      setError(`Barcode ${payload.barcode} is already used by "${duplicate.name}".`);
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await updateDoc(doc(db, 'products', editingId), payload);
        if (
          editingOriginal &&
          (Number(editingOriginal.sellingPrice) !== payload.sellingPrice ||
            Number(editingOriginal.costPrice) !== payload.costPrice)
        ) {
          await addDoc(collection(db, 'auditLogs'), {
            action: 'PRODUCT_PRICE_CHANGED',
            userId: userProfile.uid,
            userName: userProfile.name || userProfile.email,
            targetType: 'product',
            targetId: editingId,
            details: {
              productName: payload.name,
              oldSellingPrice: Number(editingOriginal.sellingPrice || 0),
              newSellingPrice: payload.sellingPrice,
              oldCostPrice: Number(editingOriginal.costPrice || 0),
              newCostPrice: payload.costPrice,
            },
            createdAt: serverTimestamp(),
          });
        }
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
      const data = await seedDemoDataInFirestore({ staff: userProfile });
      setNotice(
        `Demo data loaded: ${data.productsAdded} products, ${data.customersAdded || 0} customers.`
      );
    } catch (err) {
      setError(err?.message || 'Could not load demo products.');
    } finally {
      setSeeding(false);
    }
  }

  function handleCsvFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        setImportErrors(['CSV needs a header row and at least one product row.']);
        setImportRows([]);
        return;
      }
      const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
      const rows = [];
      const errs = [];

      for (let i = 1; i < lines.length; i += 1) {
        const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
        const rowObj = {};
        headers.forEach((h, idx) => {
          rowObj[h] = cols[idx] ?? '';
        });

        const name = rowObj.name || '';
        const category = rowObj.category || 'Shoes';
        const price = Number(rowObj.price ?? rowObj.sellingprice ?? NaN);
        const gst = Number(rowObj.gst ?? rowObj.gstpercent ?? 12);
        const stock = Number(rowObj.stock ?? 0);

        if (!name) {
          errs.push(`Row ${i + 1}: Missing product name.`);
          continue;
        }
        if (Number.isNaN(price) || price < 0) {
          errs.push(`Row ${i + 1} (${name}): Invalid price.`);
          continue;
        }
        if (Number.isNaN(gst) || gst < 0 || gst > 100) {
          errs.push(`Row ${i + 1} (${name}): Invalid GST %.`);
          continue;
        }
        if (Number.isNaN(stock) || stock < 0) {
          errs.push(`Row ${i + 1} (${name}): Invalid stock.`);
          continue;
        }

        rows.push({
          name,
          category,
          brand: rowObj.brand || '',
          size: rowObj.size || '',
          color: rowObj.color || '',
          barcode: rowObj.barcode || '',
          costPrice: Number(rowObj.costprice || 0) || 0,
          sellingPrice: price,
          gstPercent: gst,
          stock: Math.floor(stock),
          lowStockLevel: Number(rowObj.lowstocklevel || 5) || 5,
        });
      }
      setImportRows(rows);
      setImportErrors(errs);
    };
    reader.readAsText(file);
  }

  async function handleConfirmCsvImport() {
    if (importRows.length === 0) return;
    setImporting(true);
    try {
      const data = await bulkImportProductsInFirestore({
        rows: importRows,
        staff: userProfile,
      });
      setNotice(`Imported ${data.importedCount} products with unique barcodes.`);
      setImportOpen(false);
      setImportRows([]);
      setImportErrors([]);
    } catch (err) {
      setImportErrors([err?.message || 'Import failed.']);
    } finally {
      setImporting(false);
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
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setImportRows([]);
              setImportErrors([]);
              setImportOpen(true);
            }}
          >
            <span>Import CSV</span>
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
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <form onSubmit={handleScanToFind} style={{ display: 'flex', gap: 8, flex: '1 1 240px' }}>
            <span style={{ display: 'flex', alignItems: 'center', color: 'var(--color-primary)' }}>
              <BarcodeIcon size={20} />
            </span>
            <input
              type="text"
              className="input"
              placeholder="Scan barcode to find product..."
              value={scanFind}
              onChange={(e) => setScanFind(e.target.value)}
            />
            <button type="submit" className="btn btn-outline">
              Find
            </button>
          </form>

          <input
            type="text"
            className="input"
            style={{ flex: '1 1 220px' }}
            placeholder="Search by product name or brand..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="select"
            style={{ flex: '1 1 180px', minWidth: 0 }}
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
          <>
            <div className="table-wrap desktop-table-only">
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
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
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
                              title="Reprint barcode sticker"
                              onClick={() => onReprintSticker?.(p)}
                            >
                              <PrinterIcon size={15} />
                              <span>Sticker</span>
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

            <div className="mobile-cards-list">
              {filteredProducts.map((p) => {
                const isLow = Number(p.stock) <= Number(p.lowStockLevel || 5);
                return (
                  <div key={p.id} className="mobile-list-card">
                    <div className="mobile-list-row">
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700 }}>{p.name}</div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                          {p.category} • {p.barcode}
                        </div>
                      </div>
                      <strong style={{ fontSize: '1.05rem' }}>{formatINR(p.sellingPrice)}</strong>
                    </div>
                    <div className="mobile-list-row">
                      <div>
                        {p.stock <= 0 ? (
                          <span className="badge badge-error">
                            <AlertIcon size={14} /> Out of stock
                          </span>
                        ) : isLow ? (
                          <span className="badge badge-warning">
                            <AlertIcon size={14} /> Low ({p.stock})
                          </span>
                        ) : (
                          <span className="badge badge-success">Stock: {p.stock}</span>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline"
                          onClick={() => openEditModal(p)}
                        >
                          <EditIcon size={15} /> Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline"
                          onClick={() => onReprintSticker?.(p)}
                        >
                          <PrinterIcon size={15} /> Sticker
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
                    </div>
                  </div>
                );
              })}
            </div>
          </>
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

      {/* CSV Import Modal */}
      {importOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Import products from CSV">
          <div className="modal-card" style={{ maxWidth: 680 }}>
            <div className="modal-header">
              <h2 className="modal-title">Import Products from CSV</h2>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={() => setImportOpen(false)}
              >
                Close
              </button>
            </div>
            <p style={{ marginTop: 0, color: 'var(--color-text-secondary)', fontSize: '0.92rem' }}>
              Upload a CSV with columns: <code>name, category, price, gst, stock</code> (optional:{' '}
              <code>brand, size, color, barcode, costPrice</code>). Missing barcodes are auto-generated.
            </p>
            <input type="file" accept=".csv,text/csv" onChange={handleCsvFile} />

            {importErrors.length > 0 && (
              <div className="alert-banner alert-error" style={{ marginTop: 12, flexDirection: 'column', alignItems: 'flex-start' }}>
                <strong>Validation Issues:</strong>
                {importErrors.map((err, i) => (
                  <div key={i}>{err}</div>
                ))}
              </div>
            )}

            {importRows.length > 0 && (
              <div style={{ marginTop: 14, maxHeight: 280, overflowY: 'auto' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Category</th>
                      <th>Price</th>
                      <th>GST</th>
                      <th>Stock</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importRows.map((r, idx) => (
                      <tr key={idx}>
                        <td>{r.name}</td>
                        <td>{r.category}</td>
                        <td>{formatINR(r.sellingPrice)}</td>
                        <td>{r.gstPercent}%</td>
                        <td>{r.stock}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="modal-actions">
              <button type="button" className="btn btn-outline" onClick={() => setImportOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={importing || importRows.length === 0}
                onClick={handleConfirmCsvImport}
              >
                {importing ? 'Importing...' : `Import ${importRows.length} Products`}
              </button>
            </div>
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
