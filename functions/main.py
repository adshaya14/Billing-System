"""
Firebase Cloud Functions (2nd Gen, Python) for Footwear & Accessories POS Billing System.
"""

from __future__ import annotations

import os
import random
import re
from datetime import datetime, timedelta, timezone
from typing import Any

import firebase_admin
from firebase_admin import auth, firestore
from firebase_functions import https_fn, options
from google.cloud.firestore_v1 import FieldFilter

firebase_admin.initialize_app()

REGION = os.environ.get("FUNCTIONS_REGION", "asia-south1")
IST = timezone(timedelta(hours=5, minutes=30))

options.set_global_options(region=REGION)

ALLOWED_PAYMENT_MODES = {"cash": "Cash", "upi": "UPI", "card": "Card"}

DEFAULT_CATEGORIES = [
    "Shoes",
    "Sandals and Slippers",
    "Belts",
    "Caps",
    "Socks",
    "Shoe Care",
    "Perfumes and Deodorants",
    "Wallets and Bags",
    "Other Accessories",
]

DEMO_PRODUCTS = [
    {
        "name": "StridePro Air Runner (Size 9, Navy)",
        "category": "Shoes",
        "brand": "StridePro",
        "size": "9",
        "color": "Navy Blue",
        "barcode": "8904100100011",
        "costPrice": 1450.0,
        "sellingPrice": 2499.0,
        "gstPercent": 12.0,
        "stock": 18,
        "lowStockLevel": 5,
    },
    {
        "name": "Oxford Classic Formal Derby (Size 8, Black)",
        "category": "Shoes",
        "brand": "RegalWalk",
        "size": "8",
        "color": "Black",
        "barcode": "8904100100028",
        "costPrice": 1800.0,
        "sellingPrice": 2999.0,
        "gstPercent": 12.0,
        "stock": 12,
        "lowStockLevel": 4,
    },
    {
        "name": "JuniorStar School Velcro Shoe (Size 4, Black)",
        "category": "Shoes",
        "brand": "JuniorStar",
        "size": "4",
        "color": "Black",
        "barcode": "8904100100035",
        "costPrice": 480.0,
        "sellingPrice": 899.0,
        "gstPercent": 5.0,
        "stock": 25,
        "lowStockLevel": 6,
    },
    {
        "name": "AeroFlex Casual Sneaker (Size 10, White)",
        "category": "Shoes",
        "brand": "AeroFlex",
        "size": "10",
        "color": "White",
        "barcode": "8904100100042",
        "costPrice": 1150.0,
        "sellingPrice": 1999.0,
        "gstPercent": 12.0,
        "stock": 3,
        "lowStockLevel": 5,
    },
    {
        "name": "BreezeWalk Comfort Leather Sandal (Size 8, Tan)",
        "category": "Sandals and Slippers",
        "brand": "BreezeWalk",
        "size": "8",
        "color": "Tan",
        "barcode": "8904100100059",
        "costPrice": 620.0,
        "sellingPrice": 1199.0,
        "gstPercent": 12.0,
        "stock": 15,
        "lowStockLevel": 5,
    },
    {
        "name": "CloudStep Ortho Flip-Flop Slipper (Size 9, Grey)",
        "category": "Sandals and Slippers",
        "brand": "CloudStep",
        "size": "9",
        "color": "Slate Grey",
        "barcode": "8904100100066",
        "costPrice": 240.0,
        "sellingPrice": 499.0,
        "gstPercent": 5.0,
        "stock": 30,
        "lowStockLevel": 8,
    },
    {
        "name": "HideCraft Reversible Formal Belt (36, Black/Brown)",
        "category": "Belts",
        "brand": "HideCraft",
        "size": "36",
        "color": "Black/Brown",
        "barcode": "8904100100073",
        "costPrice": 390.0,
        "sellingPrice": 799.0,
        "gstPercent": 18.0,
        "stock": 20,
        "lowStockLevel": 5,
    },
    {
        "name": "UrbanPeak Cotton Baseball Cap (Free Size, Charcoal)",
        "category": "Caps",
        "brand": "UrbanPeak",
        "size": "Free",
        "color": "Charcoal",
        "barcode": "8904100100080",
        "costPrice": 180.0,
        "sellingPrice": 399.0,
        "gstPercent": 12.0,
        "stock": 22,
        "lowStockLevel": 6,
    },
    {
        "name": "StrideDry Ankle Sports Socks Pack of 3 (Free, White)",
        "category": "Socks",
        "brand": "StridePro",
        "size": "Free",
        "color": "White",
        "barcode": "8904100100097",
        "costPrice": 120.0,
        "sellingPrice": 299.0,
        "gstPercent": 5.0,
        "stock": 40,
        "lowStockLevel": 10,
    },
    {
        "name": "ShineMaster Wax Shoe Polish & Brush Kit (Black)",
        "category": "Shoe Care",
        "brand": "ShineMaster",
        "size": "75g",
        "color": "Black",
        "barcode": "8904100100103",
        "costPrice": 95.0,
        "sellingPrice": 199.0,
        "gstPercent": 18.0,
        "stock": 4,
        "lowStockLevel": 6,
    },
    {
        "name": "FreshStep Memory Foam Comfort Insoles (Size 8-10)",
        "category": "Shoe Care",
        "brand": "FreshStep",
        "size": "8-10",
        "color": "Blue",
        "barcode": "8904100100110",
        "costPrice": 150.0,
        "sellingPrice": 349.0,
        "gstPercent": 12.0,
        "stock": 16,
        "lowStockLevel": 5,
    },
    {
        "name": "NoirPulse Eau De Parfum 100ml",
        "category": "Perfumes and Deodorants",
        "brand": "NoirPulse",
        "size": "100ml",
        "color": "Amber",
        "barcode": "8904100100127",
        "costPrice": 450.0,
        "sellingPrice": 899.0,
        "gstPercent": 18.0,
        "stock": 14,
        "lowStockLevel": 4,
    },
    {
        "name": "FreshMist Active Body Deodorant Spray 150ml",
        "category": "Perfumes and Deodorants",
        "brand": "FreshMist",
        "size": "150ml",
        "color": "Blue",
        "barcode": "8904100100134",
        "costPrice": 130.0,
        "sellingPrice": 275.0,
        "gstPercent": 18.0,
        "stock": 28,
        "lowStockLevel": 8,
    },
    {
        "name": "HideCraft Bi-Fold Leather Wallet (Brown)",
        "category": "Wallets and Bags",
        "brand": "HideCraft",
        "size": "Standard",
        "color": "Brown",
        "barcode": "8904100100141",
        "costPrice": 420.0,
        "sellingPrice": 899.0,
        "gstPercent": 18.0,
        "stock": 15,
        "lowStockLevel": 4,
    },
    {
        "name": "SunShield Polarized Aviator Sunglasses (Gunmetal)",
        "category": "Other Accessories",
        "brand": "SunShield",
        "size": "Standard",
        "color": "Gunmetal",
        "barcode": "8904100100158",
        "costPrice": 320.0,
        "sellingPrice": 699.0,
        "gstPercent": 18.0,
        "stock": 11,
        "lowStockLevel": 4,
    },
]


def _get_db():
    return firestore.client()


def _verify_staff(req: https_fn.CallableRequest, allowed_roles: tuple[str, ...]) -> dict[str, Any]:
    """Verify Firebase Auth token and check the user's role in Firestore."""
    if req.auth is None or not req.auth.uid:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.UNAUTHENTICATED,
            message="Please sign in to perform this action.",
        )

    uid = req.auth.uid
    db = _get_db()
    user_snap = db.collection("users").document(uid).get()
    if not user_snap.exists:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.PERMISSION_DENIED,
            message="Your account is not registered as shop staff. Contact the shop owner.",
        )

    user_data = user_snap.to_dict() or {}
    if user_data.get("active") is False:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.PERMISSION_DENIED,
            message="Your staff account is inactive. Contact the shop owner.",
        )

    role = str(user_data.get("role", "")).lower()
    if role not in allowed_roles:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.PERMISSION_DENIED,
            message="You do not have permission for this action.",
        )

    return {
        "uid": uid,
        "role": role,
        "name": user_data.get("name") or (req.auth.token or {}).get("name") or user_data.get("email", "Staff"),
        "email": user_data.get("email") or (req.auth.token or {}).get("email", ""),
    }


def _round2(value: float) -> float:
    return round(float(value) + 1e-9, 2)


def _compute_bill_totals(
    resolved_items: list[dict[str, Any]],
    discount_type: str,
    discount_value: float,
) -> dict[str, float]:
    """Server-authoritative bill totals calculation (matches frontend preview)."""
    subtotal = _round2(sum(item["lineSubtotal"] for item in resolved_items))

    if discount_type == "percent":
        pct = min(max(float(discount_value), 0.0), 100.0)
        discount = _round2(subtotal * pct / 100.0)
    else:
        discount = _round2(min(max(float(discount_value), 0.0), subtotal))

    discount_ratio = (subtotal - discount) / subtotal if subtotal > 0 else 1.0
    gst = _round2(
        sum(
            _round2(item["lineSubtotal"] * discount_ratio * (item["gstPercent"] / 100.0))
            for item in resolved_items
        )
    )
    total = _round2(subtotal - discount + gst)
    return {
        "subtotal": subtotal,
        "discount": discount,
        "gst": gst,
        "total": total,
    }


@https_fn.on_call(
    cors=options.CorsOptions(cors_origins="*", cors_methods=["POST", "OPTIONS"])
)
def create_bill(req: https_fn.CallableRequest) -> dict[str, Any]:
    """Validate items & stock, calculate totals on server, save bill and decrement stock atomically."""
    staff = _verify_staff(req, ("admin", "cashier"))
    data = req.data if isinstance(req.data, dict) else {}

    raw_items = data.get("items")
    if not isinstance(raw_items, list) or len(raw_items) == 0:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Cart is empty. Add at least one item before saving the bill.",
        )

    # Merge duplicate productIds safely
    qty_by_product: dict[str, int] = {}
    for entry in raw_items:
        if not isinstance(entry, dict):
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                message="Invalid cart item format.",
            )
        product_id = str(entry.get("productId", "")).strip()
        if not product_id:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                message="Each item must include a productId.",
            )
        try:
            qty = int(entry.get("qty", 0))
        except (TypeError, ValueError) as exc:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                message="Item quantity must be a whole number.",
            ) from exc
        if qty <= 0 or qty > 10000:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                message="Item quantity must be between 1 and 10,000.",
            )
        qty_by_product[product_id] = qty_by_product.get(product_id, 0) + qty

    discount_type = str(data.get("discountType", "amount")).lower()
    if discount_type not in ("amount", "percent"):
        discount_type = "amount"

    try:
        discount_value = float(data.get("discountValue", 0) or 0)
    except (TypeError, ValueError) as exc:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Invalid discount value.",
        ) from exc
    if discount_value < 0:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Discount cannot be negative.",
        )

    raw_mode = str(data.get("paymentMode", "Cash")).strip().lower()
    if raw_mode not in ALLOWED_PAYMENT_MODES:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Payment mode must be Cash, UPI, or Card.",
        )
    payment_mode = ALLOWED_PAYMENT_MODES[raw_mode]

    amount_received_raw = data.get("amountReceived")
    amount_received: float | None = None
    if amount_received_raw is not None and amount_received_raw != "":
        try:
            amount_received = _round2(float(amount_received_raw))
        except (TypeError, ValueError) as exc:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                message="Invalid amount received.",
            ) from exc

    db = _get_db()
    counter_ref = db.collection("counters").document("billNumber")
    bill_ref = db.collection("bills").document()
    product_refs = {pid: db.collection("products").document(pid) for pid in qty_by_product}

    @firestore.transactional
    def _run_bill_transaction(transaction: firestore.Transaction) -> dict[str, Any]:
        # All reads MUST happen before any writes in a Firestore transaction
        counter_snap = counter_ref.get(transaction=transaction)
        product_snaps = {
            pid: ref.get(transaction=transaction) for pid, ref in product_refs.items()
        }

        resolved_items: list[dict[str, Any]] = []
        stock_updates: list[tuple[Any, int]] = []

        for pid, qty in qty_by_product.items():
            snap = product_snaps[pid]
            if not snap.exists:
                raise https_fn.HttpsError(
                    code=https_fn.FunctionsErrorCode.NOT_FOUND,
                    message="One of the products in the cart no longer exists.",
                )
            pdata = snap.to_dict() or {}
            name = str(pdata.get("name", "Product"))
            current_stock = int(pdata.get("stock", 0))
            if current_stock < qty:
                raise https_fn.HttpsError(
                    code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                    message=f"Not enough stock for {name} (only {current_stock} left).",
                )

            selling_price = _round2(float(pdata.get("sellingPrice", 0)))
            gst_percent = _round2(float(pdata.get("gstPercent", 0)))
            line_subtotal = _round2(selling_price * qty)

            resolved_items.append(
                {
                    "productId": pid,
                    "name": name,
                    "barcode": str(pdata.get("barcode", "")),
                    "size": str(pdata.get("size", "")),
                    "color": str(pdata.get("color", "")),
                    "category": str(pdata.get("category", "")),
                    "qty": qty,
                    "price": selling_price,
                    "gstPercent": gst_percent,
                    "lineSubtotal": line_subtotal,
                    "lineTotal": line_subtotal,
                }
            )
            stock_updates.append((product_refs[pid], current_stock - qty))

        totals = _compute_bill_totals(resolved_items, discount_type, discount_value)

        change_amount = 0.0
        paid_amount = totals["total"]
        if payment_mode == "Cash" and amount_received is not None:
            if amount_received + 0.01 < totals["total"]:
                raise https_fn.HttpsError(
                    code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                    message=f"Amount received (₹{amount_received:.2f}) is less than grand total (₹{totals['total']:.2f}).",
                )
            paid_amount = amount_received
            change_amount = _round2(max(amount_received - totals["total"], 0.0))

        last_seq = 1000
        if counter_snap.exists:
            last_seq = int((counter_snap.to_dict() or {}).get("current", 1000))
        next_seq = last_seq + 1
        bill_number = f"BILL-{next_seq}"

        # Perform writes
        for prod_ref, new_stock in stock_updates:
            transaction.update(
                prod_ref,
                {
                    "stock": new_stock,
                    "updatedAt": firestore.SERVER_TIMESTAMP,
                },
            )

        transaction.set(
            counter_ref,
            {
                "current": next_seq,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            },
            merge=True,
        )

        now_iso = datetime.now(IST).isoformat()
        bill_payload = {
            "billNumber": bill_number,
            "billSeq": next_seq,
            "items": resolved_items,
            "subtotal": totals["subtotal"],
            "gst": totals["gst"],
            "discount": totals["discount"],
            "discountType": discount_type,
            "discountValue": _round2(discount_value),
            "total": totals["total"],
            "paymentMode": payment_mode,
            "amountReceived": paid_amount,
            "changeAmount": change_amount,
            "cashierId": staff["uid"],
            "cashierName": staff["name"],
            "createdAt": firestore.SERVER_TIMESTAMP,
            "createdAtIso": now_iso,
        }
        transaction.set(bill_ref, bill_payload)

        return {
            "id": bill_ref.id,
            "billNumber": bill_number,
            "items": resolved_items,
            "subtotal": totals["subtotal"],
            "gst": totals["gst"],
            "discount": totals["discount"],
            "discountType": discount_type,
            "discountValue": _round2(discount_value),
            "total": totals["total"],
            "paymentMode": payment_mode,
            "amountReceived": paid_amount,
            "changeAmount": change_amount,
            "cashierId": staff["uid"],
            "cashierName": staff["name"],
            "createdAtIso": now_iso,
        }

    transaction = db.transaction()
    result = _run_bill_transaction(transaction)
    return result


@https_fn.on_call(
    cors=options.CorsOptions(cors_origins="*", cors_methods=["POST", "OPTIONS"])
)
def generate_barcode(req: https_fn.CallableRequest) -> dict[str, str]:
    """Generate a guaranteed-unique Code128 numeric barcode for a new product."""
    _verify_staff(req, ("admin",))
    db = _get_db()
    products_ref = db.collection("products")

    for _ in range(15):
        # 13-digit retail-style barcode starting with 890 (India retail prefix)
        candidate = "890" + "".join(str(random.randint(0, 9)) for _ in range(10))
        existing = list(
            products_ref.where(filter=FieldFilter("barcode", "==", candidate)).limit(1).stream()
        )
        if not existing:
            return {"barcode": candidate}

    raise https_fn.HttpsError(
        code=https_fn.FunctionsErrorCode.INTERNAL,
        message="Could not generate a unique barcode. Please try again.",
    )


def _to_ist_datetime(ts: Any) -> datetime | None:
    if ts is None:
        return None
    if isinstance(ts, datetime):
        if ts.tzinfo is None:
            return ts.replace(tzinfo=timezone.utc).astimezone(IST)
        return ts.astimezone(IST)
    if isinstance(ts, str):
        try:
            dt = datetime.fromisoformat(ts)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(IST)
        except ValueError:
            return None
    return None


@https_fn.on_call(
    cors=options.CorsOptions(cors_origins="*", cors_methods=["POST", "OPTIONS"])
)
def sales_report(req: https_fn.CallableRequest) -> dict[str, Any]:
    """Return aggregated sales data, top products, and low-stock items for the Admin dashboard."""
    _verify_staff(req, ("admin",))
    data = req.data if isinstance(req.data, dict) else {}

    start_date_str = str(data.get("startDate", "")).strip()
    end_date_str = str(data.get("endDate", "")).strip()

    db = _get_db()
    now_ist = datetime.now(IST)
    today_date = now_ist.date()
    month_start_date = today_date.replace(day=1)

    start_filter: datetime | None = None
    end_filter: datetime | None = None
    if start_date_str:
        try:
            start_filter = datetime.strptime(start_date_str, "%Y-%m-%d").replace(tzinfo=IST)
        except ValueError:
            pass
    if end_date_str:
        try:
            end_filter = (
                datetime.strptime(end_date_str, "%Y-%m-%d").replace(tzinfo=IST)
                + timedelta(days=1)
                - timedelta(seconds=1)
            )
        except ValueError:
            pass

    bills_stream = db.collection("bills").order_by(
        "createdAt", direction=firestore.Query.DESCENDING
    ).limit(2000).stream()

    today_sales = 0.0
    today_bills = 0
    month_sales = 0.0
    month_bills = 0
    filtered_sales = 0.0
    filtered_bills = 0
    payment_totals = {"Cash": 0.0, "UPI": 0.0, "Card": 0.0}
    product_stats: dict[str, dict[str, Any]] = {}
    daily_totals: dict[str, float] = {}

    # Seed last 14 days so chart is continuous
    for offset in range(13, -1, -1):
        d = (today_date - timedelta(days=offset)).isoformat()
        daily_totals[d] = 0.0

    for snap in bills_stream:
        bill = snap.to_dict() or {}
        dt = _to_ist_datetime(bill.get("createdAt")) or _to_ist_datetime(bill.get("createdAtIso"))
        total = float(bill.get("total", 0) or 0)
        mode = str(bill.get("paymentMode", "Cash"))

        if dt is not None:
            b_date = dt.date()
            if b_date == today_date:
                today_sales += total
                today_bills += 1
            if b_date >= month_start_date:
                month_sales += total
                month_bills += 1
            date_key = b_date.isoformat()
            if date_key in daily_totals:
                daily_totals[date_key] = _round2(daily_totals[date_key] + total)

            in_range = True
            if start_filter and dt < start_filter:
                in_range = False
            if end_filter and dt > end_filter:
                in_range = False
        else:
            in_range = not (start_filter or end_filter)

        if in_range:
            filtered_sales += total
            filtered_bills += 1
            if mode in payment_totals:
                payment_totals[mode] = _round2(payment_totals[mode] + total)

            for item in bill.get("items", []):
                pid = str(item.get("productId") or item.get("name") or "unknown")
                qty = int(item.get("qty", 0) or 0)
                line_rev = float(item.get("lineTotal", item.get("lineSubtotal", 0)) or 0)
                if pid not in product_stats:
                    product_stats[pid] = {
                        "productId": pid,
                        "name": str(item.get("name", "Product")),
                        "category": str(item.get("category", "")),
                        "qtySold": 0,
                        "revenue": 0.0,
                    }
                product_stats[pid]["qtySold"] += qty
                product_stats[pid]["revenue"] = _round2(product_stats[pid]["revenue"] + line_rev)

    top_products = sorted(
        product_stats.values(),
        key=lambda x: (x["qtySold"], x["revenue"]),
        reverse=True,
    )[:10]

    low_stock_items: list[dict[str, Any]] = []
    total_products = 0
    total_stock_units = 0
    for psnap in db.collection("products").stream():
        pdata = psnap.to_dict() or {}
        total_products += 1
        stock = int(pdata.get("stock", 0) or 0)
        low_level = int(pdata.get("lowStockLevel", 5) or 5)
        total_stock_units += stock
        if stock <= low_level:
            low_stock_items.append(
                {
                    "id": psnap.id,
                    "name": str(pdata.get("name", "")),
                    "category": str(pdata.get("category", "")),
                    "size": str(pdata.get("size", "")),
                    "barcode": str(pdata.get("barcode", "")),
                    "stock": stock,
                    "lowStockLevel": low_level,
                }
            )

    low_stock_items.sort(key=lambda x: x["stock"])

    daily_series = [
        {"date": d, "label": d[5:], "sales": _round2(val)}
        for d, val in daily_totals.items()
    ]

    return {
        "todaySales": _round2(today_sales),
        "todayBills": today_bills,
        "monthSales": _round2(month_sales),
        "monthBills": month_bills,
        "filteredSales": _round2(filtered_sales),
        "filteredBills": filtered_bills,
        "paymentBreakdown": payment_totals,
        "topProducts": top_products,
        "lowStockItems": low_stock_items,
        "totalProducts": total_products,
        "totalStockUnits": total_stock_units,
        "dailySeries": daily_series,
    }


@https_fn.on_call(
    cors=options.CorsOptions(cors_origins="*", cors_methods=["POST", "OPTIONS"])
)
def create_staff_user(req: https_fn.CallableRequest) -> dict[str, Any]:
    """Allow an Admin to create a new Cashier or Admin account without signing out."""
    _verify_staff(req, ("admin",))
    data = req.data if isinstance(req.data, dict) else {}

    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    role = str(data.get("role", "cashier")).strip().lower()

    if not name or len(name) > 100:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Staff name is required (max 100 characters).",
        )
    if not re.match(r"^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$", email):
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Please enter a valid email address.",
        )
    if len(password) < 6:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Password must be at least 6 characters.",
        )
    if role not in ("admin", "cashier"):
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Role must be admin or cashier.",
        )

    try:
        user_record = auth.create_user(
            email=email,
            password=password,
            display_name=name,
        )
    except Exception as exc:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.ALREADY_EXISTS,
            message=f"Could not create account: {exc}",
        ) from exc

    db = _get_db()
    db.collection("users").document(user_record.uid).set(
        {
            "uid": user_record.uid,
            "name": name,
            "email": email,
            "role": role,
            "active": True,
            "createdAt": firestore.SERVER_TIMESTAMP,
            "updatedAt": firestore.SERVER_TIMESTAMP,
        }
    )

    return {
        "uid": user_record.uid,
        "name": name,
        "email": email,
        "role": role,
    }


@https_fn.on_call(
    cors=options.CorsOptions(cors_origins="*", cors_methods=["POST", "OPTIONS"])
)
def seed_demo_data(req: https_fn.CallableRequest) -> dict[str, Any]:
    """Seed the 9 default categories, shop settings, and 15 demo footwear/accessory products."""
    _verify_staff(req, ("admin",))
    db = _get_db()

    # 1. Seed categories if not present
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

    # 2. Seed shop settings if missing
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

    # 3. Seed 15 demo products idempotently by barcode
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

    return {
        "categoriesAdded": cats_added,
        "productsAdded": products_added,
    }
