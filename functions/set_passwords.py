r"""
Set POS passwords in Firebase Auth (project footwear-pos-26).

Usage:
  Reset built-in Owner (111111) and Billing (222222) accounts:
    .\functions\venv\Scripts\python.exe functions\set_passwords.py

  Reset any staff user's password by username:
    python functions/set_passwords.py --user rahul --password NewPass123
"""

from __future__ import annotations

import argparse
import os
import sys

import firebase_admin
from firebase_admin import auth, credentials, firestore

DEFAULT_ACCOUNTS = [
    ("owner@stepstyle.local", "111111", "Shop Owner", "admin", "owner"),
    ("cashier@stepstyle.local", "222222", "Billing Counter", "cashier", "cashier"),
]


def _init_firebase() -> None:
    key_path = os.path.abspath(
        os.path.join(os.path.dirname(__file__), "..", "serviceAccountKey.json")
    )
    if not os.path.exists(key_path):
        print(f"Missing service account key at: {key_path}", file=sys.stderr)
        sys.exit(1)

    if not firebase_admin._apps:
        firebase_admin.initialize_app(credentials.Certificate(key_path))


def reset_single_user(username_or_email: str, password: str) -> None:
    if len(password) < 6:
        print("Password must be at least 6 characters.", file=sys.stderr)
        sys.exit(1)

    clean = username_or_email.strip().lower()
    email = clean if "@" in clean else f"{clean}@stepstyle.local"

    try:
        user = auth.get_user_by_email(email)
    except auth.UserNotFoundError:
        print(f"No user found with email/username: {email}", file=sys.stderr)
        sys.exit(1)

    auth.update_user(user.uid, password=password)
    auth.revoke_refresh_tokens(user.uid)
    print(f"Updated password for {email} (uid={user.uid})")


def reset_default_accounts() -> None:
    db = firestore.client()
    for email, password, name, role, username in DEFAULT_ACCOUNTS:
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
                "username": username,
                "email": email,
                "role": role,
                "active": True,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            },
            merge=True,
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Set or reset POS user passwords")
    parser.add_argument("--user", help="Staff username (e.g. rahul) or email")
    parser.add_argument("--password", help="New password (min 6 characters)")
    args = parser.parse_args()

    _init_firebase()

    if args.user or args.password:
        if not args.user or not args.password:
            print("Provide both --user and --password.", file=sys.stderr)
            sys.exit(1)
        reset_single_user(args.user, args.password)
    else:
        reset_default_accounts()


if __name__ == "__main__":
    main()
