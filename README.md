# Kanaku POS — Smart Billing. Simplified.

A fast, staff-friendly Point of Sale (POS) web application built for retail stores (pre-seeded for a demo footwear and accessories store). Staff scan product barcodes at the counter, bills and stock update atomically in Firestore, and 58mm/80mm thermal receipts and 50mm × 25mm barcode stickers print directly from the browser.

## Tech Stack

- **Frontend:** React 19 + Vite, plain HTML & CSS (no Tailwind, no UI library)
- **Backend:** Python (Firebase Cloud Functions 2nd Gen, `asia-south1`)
- **Database:** Cloud Firestore
- **Authentication:** Firebase Authentication (Email + Password)
- **Barcodes:** `JsBarcode` (Code128)
- **Hosting:** Firebase Hosting

## Project Structure

```text
├── frontend/                  # React + Vite POS app
│   ├── src/
│   │   ├── config/            # Centralized Kanaku POS branding config (brand.js)
│   │   ├── components/        # Sidebar, Icons, BarcodeSvg, Receipt80mm, ConfirmModal
│   │   ├── pages/             # Login, Billing, Returns, Products, StockIn, BarcodeLabels, Bills, Customers, Dashboard, Users, AuditLog, Settings
│   │   ├── services/          # Spark-plan Firestore transactions & reporting (posService.js)
│   │   ├── styles/            # Brand CSS variables (theme.css) and layout tokens (tokens.css)
│   │   ├── utils/             # Web Audio scan beeps, INR/GST/CGST/SGST/CSV/JSON helpers
│   │   └── firebase.js        # Firebase SDK, offline persistence, Admin override verifier
│   ├── .env.example
│   └── package.json
├── functions/                 # Python 2nd Gen Cloud Functions
│   ├── main.py                # create_bill, cancel_bill, process_return, record_stock_in, day_summary, sales_report, create_user, deactivate_user, generate_barcode, bulk_import_products, seed_demo_data
│   ├── seed_initial.py        # CLI seeder for Admin/Cashier accounts, 15 products, 4 customers, sample return
│   └── requirements.txt
├── firebase.json              # Hosting, Firestore, Auth, Functions configuration
├── firestore.rules            # Active-staff & role-based security rules
├── firestore.indexes.json     # Composite Firestore indexes
└── .firebaserc
```

## Features & Roles

- **Owner / Admin:** Full access to Billing, Returns, Products (with CSV import, size/color variants, scan-to-find, sticker reprint shortcut), Stock In & Adjustments (with low-stock reorder list print), Barcode Labels, Bills (including Cancel Bill with mandatory reason and staff filter), Customers (history), Reports & Day Summary (with category/staff splits, best/slowest sellers, CSV & JSON backup), Users (add/edit/deactivate staff, change roles), Audit Log, and Settings.
- **Manager:** Billing, Returns, Bills (including Cancel Bill), Products, Stock In, Barcode Labels, Customers, and Reports.
- **Cashier:** Billing, Returns, and Bills only.
- **Billing & GST Invoice Features:**
  - **Proper GST Invoice:** Configurable `Prices include GST` (MRP-inclusive default), `TAX INVOICE` heading when GSTIN is set, CGST + SGST split with GST rate-slab table on printed receipts, and sequential server-generated `INV-000001` invoice numbers.
  - **Discount Control:** Line-level and whole-bill discounts (`₹` or `%`). Cashiers exceeding the configured `Max Cashier Discount %` (default `10%`) must enter an Owner PIN or Admin password.
  - **Split Payments:** Pay using single or multiple payment parts (e.g. `Cash` + `UPI`).
  - **Hold & Resume Bills:** Park a cart to Firestore (`heldBills`) without touching stock, and resume later.
  - **Optional Customer Details:** Mobile number auto-fills existing customer name and updates purchase history (`customers` collection).
  - **Scanner Reliability:** Fast-keystroke scanner velocity detection ignores accidental slow typing on Enter, plus 300ms duplicate-scan debounce and Web Audio feedback.

## Setup & Local Development

### 1. Prerequisites
- Node.js 20+
- Python 3.12+
- Firebase CLI (`npm install -g firebase-tools` or `npx -y firebase-tools@latest`)

### 2. Frontend Setup
```bash
cd frontend
cp .env.example .env
# Fill in your Firebase Web App keys in frontend/.env
npm install
npm run dev
```
Open `http://localhost:5173`.

### 3. Python Cloud Functions Setup
```bash
cd functions
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 4. Seed Initial Users, Products, Customers & Sample Return
Download a Service Account key from **Firebase Console → Project Settings → Service accounts**, then run:
```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS="C:\path\to\serviceAccountKey.json"
python functions/seed_initial.py
```
Default built-in accounts (override via env vars `POS_ADMIN_EMAIL`, `POS_ADMIN_PASSWORD`, `POS_CASHIER_EMAIL`, `POS_CASHIER_PASSWORD`, `POS_ADMIN_PIN`):
- **Owner / Admin:** Password `111111` (`owner@stepstyle.local`, Default approval PIN: `1234`)
- **Billing / Cashier:** Password `222222` (`cashier@stepstyle.local`)

---
© Kanaku POS

## Deploying to Firebase

1. Build the frontend:
   ```bash
   cd frontend
   npm run build
   cd ..
   ```
2. Deploy Firestore rules, indexes, Auth config, Hosting, and Python Cloud Functions *(2nd-gen Python Cloud Functions require the Firebase Blaze pay-as-you-go plan)*:
   ```bash
   npx -y firebase-tools@latest deploy
   ```

## Connecting Hardware (Non-Technical Guide)

### USB Barcode Scanner (1D / 2D)
1. Plug the USB barcode scanner into your billing PC or tablet (via USB-OTG adapter).
2. Ensure the scanner is in **USB HID Keyboard mode** with **Enter (CR/LF) suffix enabled** (factory default on almost all scanners).
3. Open **Counter Billing**, press **F2** if needed, and scan any product sticker.

### Printing Barcode Stickers (50mm × 25mm)
1. Open **Barcode Labels** (or click **Sticker** next to any item on **Products**).
2. Choose **Thermal Label (50×25mm)** or **A4 Sticker Sheet**, set **Margins: None** and **100% scale**, and print.

### Printing 58mm / 80mm Thermal Receipts
1. Select your printer paper width (`80mm` or `58mm`) under **Settings → Thermal Paper Width**.
2. Connect your thermal receipt printer via USB, set **Margins: None** and **Headers and footers: Off** in the browser print dialog.
