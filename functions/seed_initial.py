"""
Initial setup & demo data seeder for StepStyle Footwear & Accessories POS.

Creates:
- Initial Owner/Admin & Cashier users in Firebase Auth + Firestore `users/{uid}`
- 9 editable product categories & default shop settings + security PIN
- 15 demo products across all 9 categories
- 4 sample customers and 1 sample bill + 1 sample return for testing

Usage:
    set GOOGLE_APPLICATION_CREDENTIALS=path/to/serviceAccountKey.json
    python functions/seed_initial.py
"""

from __future__ import annotations

import os
import sys
from datetime import datetime

import firebase_admin
from firebase_admin import auth, credentials, firestore


def _init_firebase() -> None:
    if firebase_admin._apps:
        return
    cred_path = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS")
    if not cred_path:
        for candidate in (
            os.path.join(os.path.dirname(__file__), "..", "serviceAccountKey.json"),
            os.path.join(os.path.dirname(__file__), "serviceAccountKey.json"),
        ):
            if os.path.exists(candidate):
                cred_path = os.path.abspath(candidate)
                break

    if cred_path and os.path.exists(cred_path):
        cred = credentials.Certificate(cred_path)
        firebase_admin.initialize_app(cred)
        print(f"Using service account key: {cred_path}")
    else:
        firebase_admin.initialize_app(options={"projectId": "footwear-pos-26"})


_init_firebase()

from main import DEFAULT_CATEGORIES, DEMO_CUSTOMERS, DEMO_PRODUCTS, IST, _round2  # noqa: E402


def get_or_create_user(email: str, password: str, name: str, role: str, db) -> str:
    try:
        user_record = auth.get_user_by_email(email)
        auth.update_user(
            user_record.uid,
            password=password,
            display_name=name,
            disabled=False,
        )
        print(f"Updated existing Auth user: {email} ({user_record.uid})")
    except auth.UserNotFoundError:
        user_record = auth.create_user(
            email=email,
            password=password,
            display_name=name,
        )
        print(f"Created Auth user: {email} ({user_record.uid})")

    db.collection("users").document(user_record.uid).set(
        {
            "uid": user_record.uid,
            "name": name,
            "email": email,
            "role": role,
            "active": True,
            "createdAt": firestore.SERVER_TIMESTAMP,
            "updatedAt": firestore.SERVER_TIMESTAMP,
        },
        merge=True,
    )
    return user_record.uid


def main() -> None:
    _init_firebase()

    db = firestore.client()

    admin_email = os.environ.get("POS_ADMIN_EMAIL", "owner@stepstyle.local")
    admin_pass = os.environ.get("POS_ADMIN_PASSWORD", "StepOwner@123")
    cashier_email = os.environ.get("POS_CASHIER_EMAIL", "cashier@stepstyle.local")
    cashier_pass = os.environ.get("POS_CASHIER_PASSWORD", "StepBill@123")

    admin_uid = get_or_create_user(admin_email, admin_pass, "Shop Owner", "admin", db)
    get_or_create_user(cashier_email, cashier_pass, "Billing Counter", "cashier", db)

    existing_cats = {
        (snap.to_dict() or {}).get("name", "").strip().lower()
        for snap in db.collection("categories").stream()
    }
    cats_added = 0
    for cat_name in DEFAULT_CATEGORIES:
        if cat_name.lower() not in existing_cats:
            db.collection("categories").add(
                {
                    "name": cat_name,
                    "createdAt": firestore.SERVER_TIMESTAMP,
                    "updatedAt": firestore.SERVER_TIMESTAMP,
                }
            )
            cats_added += 1
    print(f"Categories added: {cats_added}")

    settings_ref = db.collection("settings").document("shop")
    if not settings_ref.get().exists:
        settings_ref.set(
            {
                "shopName": "StepStyle Footwear & Accessories",
                "address": "42 MG Road, Commercial Street, Bengaluru 560001",
                "phone": "+91 98765 43210",
                "gstNumber": "29ABCDE1234F1Z5",
                "footerMessage": "Thank you for shopping with us! Exchange within 7 days with bill.",
                "pricesIncludeGst": True,
                "maxCashierDiscountPercent": 10,
                "billPrefix": "INV-",
                "paperWidth": "80mm",
                "defaultGstPercent": 12,
                "defaultBeepEnabled": True,
                "logoUrl": "",
                "createdAt": firestore.SERVER_TIMESTAMP,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            }
        )
        print("Created default settings/shop")

    sec_ref = db.collection("settings").document("security")
    if not sec_ref.get().exists:
        sec_ref.set(
            {
                "adminApprovalPin": os.environ.get("POS_ADMIN_PIN", "1234"),
                "updatedAt": firestore.SERVER_TIMESTAMP,
            }
        )
        print("Created default settings/security")

    existing_barcodes = {
        (snap.to_dict() or {}).get("barcode", "")
        for snap in db.collection("products").stream()
    }
    products_added = 0
    for prod in DEMO_PRODUCTS:
        if prod["barcode"] not in existing_barcodes:
            db.collection("products").add(
                {
                    **prod,
                    "active": True,
                    "createdAt": firestore.SERVER_TIMESTAMP,
                    "updatedAt": firestore.SERVER_TIMESTAMP,
                }
            )
            products_added += 1
    print(f"Demo products added: {products_added}")

    customers_added = 0
    for cust in DEMO_CUSTOMERS:
        cref = db.collection("customers").document(cust["mobile"])
        if not cref.get().exists:
            cref.set(
                {
                    **cust,
                    "createdAt": firestore.SERVER_TIMESTAMP,
                    "updatedAt": firestore.SERVER_TIMESTAMP,
                }
            )
            customers_added += 1
    print(f"Sample customers added: {customers_added}")

    if not list(db.collection("returns").limit(1).stream()):
        prod_docs = list(db.collection("products").limit(1).stream())
        if prod_docs:
            p0 = prod_docs[0]
            p0_data = p0.to_dict() or {}
            sample_price = float(p0_data.get("sellingPrice", 2499.0))
            sample_rate = float(p0_data.get("gstPercent", 12.0))
            taxable = _round2(sample_price / (1.0 + sample_rate / 100.0))
            gst_amt = _round2(sample_price - taxable)
            cgst_amt = _round2(gst_amt / 2.0)
            sgst_amt = _round2(gst_amt - cgst_amt)
            now_iso = datetime.now(IST).isoformat()

            db.collection("bills").document("sample-bill-0001").set(
                {
                    "billNumber": "INV-000001",
                    "billSeq": 1,
                    "status": "Paid",
                    "items": [
                        {
                            "productId": p0.id,
                            "name": p0_data.get("name", "StridePro Air Runner"),
                            "barcode": p0_data.get("barcode", "8904100100011"),
                            "size": p0_data.get("size", "9"),
                            "color": p0_data.get("color", "Navy Blue"),
                            "category": p0_data.get("category", "Shoes"),
                            "qty": 1,
                            "price": sample_price,
                            "gstPercent": sample_rate,
                            "lineGross": sample_price,
                            "lineSubtotal": sample_price,
                            "lineDiscount": 0.0,
                            "netPaidTotal": sample_price,
                            "taxableAmount": taxable,
                            "gstAmount": gst_amt,
                            "lineTotal": sample_price,
                        }
                    ],
                    "grossAmount": sample_price,
                    "subtotal": taxable,
                    "gst": gst_amt,
                    "cgst": cgst_amt,
                    "sgst": sgst_amt,
                    "taxSlabs": [
                        {
                            "rate": sample_rate,
                            "taxableAmount": taxable,
                            "cgst": cgst_amt,
                            "sgst": sgst_amt,
                            "totalTax": gst_amt,
                        }
                    ],
                    "pricesIncludeGst": True,
                    "discount": 0.0,
                    "total": sample_price,
                    "payments": [{"mode": "UPI", "amount": sample_price}],
                    "paymentMode": "UPI",
                    "customerId": "9876543210",
                    "customerName": "Rahul Sharma",
                    "customerMobile": "9876543210",
                    "cashierId": admin_uid,
                    "cashierName": "Shop Owner",
                    "createdAt": firestore.SERVER_TIMESTAMP,
                    "createdAtIso": now_iso,
                },
                merge=True,
            )
            db.collection("counters").document("billNumber").set(
                {"current": 1, "updatedAt": firestore.SERVER_TIMESTAMP},
                merge=True,
            )
            db.collection("returns").document("sample-return-0001").set(
                {
                    "returnNumber": "RET-000001",
                    "billId": "sample-bill-0001",
                    "billNumber": "INV-000001",
                    "items": [
                        {
                            "productId": p0.id,
                            "name": p0_data.get("name", "StridePro Air Runner"),
                            "barcode": p0_data.get("barcode", "8904100100011"),
                            "size": p0_data.get("size", "9"),
                            "qty": 1,
                            "unitPrice": sample_price,
                            "refundLineTotal": sample_price,
                        }
                    ],
                    "reason": "Size issue",
                    "notes": "Sample return entry for testing",
                    "refundMode": "Credit note",
                    "refundAmount": sample_price,
                    "customerId": "9876543210",
                    "customerName": "Rahul Sharma",
                    "customerMobile": "9876543210",
                    "createdBy": admin_uid,
                    "createdByName": "Shop Owner",
                    "createdAt": firestore.SERVER_TIMESTAMP,
                    "createdAtIso": now_iso,
                },
                merge=True,
            )
            db.collection("counters").document("returnNumber").set(
                {"current": 1, "updatedAt": firestore.SERVER_TIMESTAMP},
                merge=True,
            )
            print("Seeded sample bill INV-000001 and sample return RET-000001")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Seeder failed: {exc}", file=sys.stderr)
        sys.exit(1)
