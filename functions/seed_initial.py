"""
Initial setup & demo data seeder for StepStyle Footwear & Accessories POS.

Creates:
- Initial Owner/Admin user in Firebase Auth + Firestore `users/{uid}`
- Initial Cashier user in Firebase Auth + Firestore `users/{uid}`
- 9 editable product categories
- Default shop settings in `settings/shop`
- 15 demo products across all 9 categories with unique barcodes

Usage:
    set GOOGLE_APPLICATION_CREDENTIALS=path/to/serviceAccountKey.json
    python functions/seed_initial.py
"""

from __future__ import annotations

import os
import sys

import firebase_admin
from firebase_admin import auth, credentials, firestore

from main import DEFAULT_CATEGORIES, DEMO_PRODUCTS


def get_or_create_user(email: str, password: str, name: str, role: str, db) -> str:
    try:
        user_record = auth.get_user_by_email(email)
        print(f"Auth user already exists: {email} ({user_record.uid})")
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
    cred_path = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS")
    if cred_path and os.path.exists(cred_path):
        cred = credentials.Certificate(cred_path)
        firebase_admin.initialize_app(cred)
    else:
        firebase_admin.initialize_app(options={"projectId": "footwear-pos-26"})

    db = firestore.client()

    admin_email = os.environ.get("POS_ADMIN_EMAIL", "owner@stepstyle.in")
    admin_pass = os.environ.get("POS_ADMIN_PASSWORD", "Admin@1234")
    cashier_email = os.environ.get("POS_CASHIER_EMAIL", "cashier@stepstyle.in")
    cashier_pass = os.environ.get("POS_CASHIER_PASSWORD", "Cashier@1234")

    get_or_create_user(admin_email, admin_pass, "Shop Owner", "admin", db)
    get_or_create_user(cashier_email, cashier_pass, "Counter Cashier", "cashier", db)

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
                "createdAt": firestore.SERVER_TIMESTAMP,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            }
        )
        print("Created default settings/shop")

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
    print(f"Demo products added: {products_added} (total demo catalog: {len(DEMO_PRODUCTS)})")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Seeder failed: {exc}", file=sys.stderr)
        sys.exit(1)
