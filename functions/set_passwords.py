r"""
Set the Owner and Billing/Cashier login passwords in Firebase Auth (project footwear-pos-26).

Usage:
    .\functions\venv\Scripts\python.exe functions\set_passwords.py
"""

from __future__ import annotations

import os
import sys

import firebase_admin
from firebase_admin import auth, credentials, firestore

ACCOUNTS = [
    ("owner@stepstyle.local", "111111", "Shop Owner", "admin"),
    ("cashier@stepstyle.local", "222222", "Billing Counter", "cashier"),
]


def main() -> None:
    key_path = os.path.abspath(
        os.path.join(os.path.dirname(__file__), "..", "serviceAccountKey.json")
    )
    if not os.path.exists(key_path):
        print(f"Missing service account key at: {key_path}", file=sys.stderr)
        sys.exit(1)

    if not firebase_admin._apps:
        firebase_admin.initialize_app(credentials.Certificate(key_path))

    db = firestore.client()

    for email, password, name, role in ACCOUNTS:
        try:
            user = auth.get_user_by_email(email)
            auth.update_user(
                user.uid,
                password=password,
                display_name=name,
                disabled=False,
            )
            auth.revoke_refresh_tokens(user.uid)
            print(f"Updated password for {email} ({user.uid})")
        except auth.UserNotFoundError:
            user = auth.create_user(
                email=email,
                password=password,
                display_name=name,
            )
            print(f"Created user {email} ({user.uid})")

        db.collection("users").document(user.uid).set(
            {
                "uid": user.uid,
                "name": name,
                "email": email,
                "role": role,
                "active": True,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            },
            merge=True,
        )


if __name__ == "__main__":
    main()
