# StepStyle POS — Barcode-Scanning Billing System for Footwear & Accessories

A fast, staff-friendly Point of Sale (POS) web application built for a retail footwear and accessories store. Staff scan product barcodes at the counter, bills and stock update atomically on the server, and 80mm thermal receipts and 50mm × 25mm barcode stickers print directly from the browser.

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
│   │   ├── components/        # Sidebar, Icons, BarcodeSvg, Receipt80mm, ConfirmModal
│   │   ├── pages/             # Login, Billing, Products, Stock, BarcodeLabels, Bills, Dashboard, Settings
│   │   ├── styles/tokens.css  # Design tokens, responsive POS layout, @media print rules
│   │   ├── utils/             # Web Audio scan beeps, INR/GST/CSV formatters
│   │   └── firebase.js        # Firebase SDK + offline persistence initialization
│   ├── .env.example
│   └── package.json
├── functions/                 # Python 2nd Gen Cloud Functions
│   ├── main.py                # create_bill, generate_barcode, sales_report, create_staff_user, seed_demo_data
│   ├── seed_initial.py        # CLI seeder for initial Admin/Cashier accounts + 15 demo products
│   └── requirements.txt
├── firebase.json              # Hosting, Firestore, Auth, Functions configuration
├── firestore.rules            # Role-based security rules (Admin vs Cashier)
├── firestore.indexes.json     # Composite Firestore indexes
└── .firebaserc
```

## Features & Roles

- **Owner / Admin:** Full access to Counter Billing, Products (with size/color variants & auto-generated Code128 barcodes), Stock alerts & adjustments, 50mm × 25mm Barcode Sticker printing, Past Bills, Sales Reports & CSV export, Shop Settings, and Staff Account creation.
- **Cashier:** Counter Billing screen and Past Bills (view & reprint receipts) only.
- **Counter Scan UX:**
  - Always-focused scan input with animated red laser indicator when idle.
  - Green flash + soft Web Audio beep + 1-second cart row highlight on scan.
  - Red flash + lower error beep + **Search by name** button if a barcode is missing or damaged.
  - Keyboard shortcuts: `Enter` to add, `F2` to focus scan box, `F9` to save & print bill.
  - Cart saved in `localStorage` with visible **Offline** badge if internet drops.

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
# Windows PowerShell:
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 4. Seed Initial Users & 15 Demo Products
After creating a Firebase project and downloading a Service Account key from **Project Settings → Service accounts**:
```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS="C:\path\to\serviceAccountKey.json"
python functions/seed_initial.py
```
Default seeded accounts (override via `POS_ADMIN_EMAIL`, `POS_ADMIN_PASSWORD`, `POS_CASHIER_EMAIL`, `POS_CASHIER_PASSWORD`):
- **Owner / Admin:** `owner@stepstyle.in` / `Admin@1234`
- **Cashier:** `cashier@stepstyle.in` / `Cashier@1234`

Once signed in as Owner/Admin, you can also click **Load 15 Demo Products** on the Products page anytime to seed the 9 default categories, shop settings, and 15 demo products.

## Deploying to Firebase

1. Log in and select your project:
   ```bash
   npx -y firebase-tools@latest login
   npx -y firebase-tools@latest use footwear-pos-26
   ```
2. Build the frontend:
   ```bash
   cd frontend
   npm run build
   cd ..
   ```
3. Deploy Firestore rules/indexes, Auth config, Hosting, and Python Cloud Functions *(note: 2nd-gen Python Cloud Functions require the Firebase Blaze pay-as-you-go plan)*:
   ```bash
   npx -y firebase-tools@latest deploy
   ```

## Connecting Hardware (Non-Technical Guide)

### USB Barcode Scanner (1D / 2D)
1. Plug the USB barcode scanner into your billing PC or tablet (via USB-OTG adapter).
2. No drivers are required — USB scanners work like a keyboard.
3. Make sure the scanner is in **USB HID Keyboard mode** with **Enter (CR/LF) suffix enabled** (this is the factory default on almost all scanners; if not, scan the "Add Enter Suffix" setup barcode in the scanner's paper manual).
4. Open **Counter Billing**, click anywhere or press **F2**, and scan a product sticker. The item appears in the cart automatically.

### Printing Barcode Stickers (50mm × 25mm)
1. Open **Barcode Labels** from the left menu.
2. Enter the number of stickers needed next to each product.
3. Choose **Thermal Label (50×25mm)** if using a dedicated thermal label printer (such as TSC, Zebra, or TVS LP46), or **A4 Sticker Sheet** if using pre-cut A4 label paper on an inkjet/laser printer.
4. Click **Print Stickers**, choose your printer, set **Margins: None**, and enable **Actual size / 100% scale**.

### Printing 80mm Thermal Receipts
1. Connect your 80mm thermal receipt printer (e.g., Epson TM-T82, TVS RP3200, Rugtek) via USB and install its Windows/macOS printer driver.
2. When clicking **Save and print bill (F9)**, the browser print dialog opens automatically.
3. Select the 80mm receipt printer, set **Paper size: 80mm**, **Margins: None**, and **Headers and footers: Off** (you can save this as the default print preset).
