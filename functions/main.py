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

if not firebase_admin._apps:
    firebase_admin.initialize_app()

REGION = os.environ.get("FUNCTIONS_REGION", "asia-south1")
IST = timezone(timedelta(hours=5, minutes=30))

options.set_global_options(region=REGION)

ALLOWED_PAYMENT_MODES = {"cash": "Cash", "upi": "UPI", "card": "Card"}
ALLOWED_REFUND_MODES = {"cash": "Cash", "upi": "UPI", "credit note": "Credit note"}
ALLOWED_RETURN_REASONS = ("Size issue", "Defect", "Changed mind", "Other")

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

DEMO_CUSTOMERS = [
    {"name": "Rahul Sharma", "mobile": "9876543210", "totalSpent": 2499.0, "billCount": 1},
    {"name": "Priya Nair", "mobile": "9845012345", "totalSpent": 1998.0, "billCount": 1},
    {"name": "Karthik Reddy", "mobile": "9900112233", "totalSpent": 3298.0, "billCount": 2},
    {"name": "Ananya Verma", "mobile": "9740055667", "totalSpent": 899.0, "billCount": 1},
]


def _get_db():
    return firestore.client()


def _round2(value: float) -> float:
    return round(float(value) + 1e-9, 2)


def _clean_mobile(mobile: str) -> str:
    return re.sub(r"\D+", "", str(mobile or ""))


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


def _verify_staff(req: https_fn.CallableRequest, allowed_roles: tuple[str, ...]) -> dict[str, Any]:
    """Verify Firebase Auth token, active status, and role in Firestore."""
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
            message="Your staff account is deactivated. Contact the shop owner.",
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


def _get_shop_settings(db) -> dict[str, Any]:
    snap = db.collection("settings").document("shop").get()
    data = snap.to_dict() if snap.exists else {}
    data = data or {}
    return {
        "shopName": data.get("shopName", "StepStyle Footwear & Accessories"),
        "address": data.get("address", ""),
        "phone": data.get("phone", ""),
        "gstNumber": data.get("gstNumber", ""),
        "footerMessage": data.get("footerMessage", "Thank you, visit again!"),
        "pricesIncludeGst": data.get("pricesIncludeGst", True) is not False,
        "maxCashierDiscountPercent": float(data.get("maxCashierDiscountPercent", 10.0) or 10.0),
        "billPrefix": str(data.get("billPrefix") or "INV-"),
        "paperWidth": str(data.get("paperWidth") or "80mm"),
        "defaultGstPercent": float(data.get("defaultGstPercent", 12.0) or 12.0),
        "defaultBeepEnabled": data.get("defaultBeepEnabled", True) is not False,
        "logoUrl": str(data.get("logoUrl") or ""),
    }


def _write_audit(
    db,
    action: str,
    staff: dict[str, Any],
    details: dict[str, Any],
    transaction: firestore.Transaction | None = None,
) -> None:
    log_ref = db.collection("auditLogs").document()
    payload = {
        "action": action,
        "userId": staff["uid"],
        "userName": staff["name"],
        "userRole": staff["role"],
        "details": details,
        "createdAt": firestore.SERVER_TIMESTAMP,
        "createdAtIso": datetime.now(IST).isoformat(),
    }
    if transaction is not None:
        transaction.set(log_ref, payload)
    else:
        log_ref.set(payload)


def _compute_bill_totals(
    resolved_items: list[dict[str, Any]],
    discount_type: str,
    discount_value: float,
    prices_include_gst: bool,
) -> dict[str, Any]:
    """
    Server-authoritative GST & discount calculation.
    Supports line discounts + whole-bill discount and GST-inclusive vs GST-exclusive MRP.
    """
    gross_before_discount = _round2(sum(item["lineGross"] for item in resolved_items))
    after_line_discounts = _round2(sum(item["lineAfterLineDiscount"] for item in resolved_items))
    line_discount_total = _round2(sum(item["lineDiscount"] for item in resolved_items))

    if discount_type == "percent":
        pct = min(max(float(discount_value), 0.0), 100.0)
        bill_discount = _round2(after_line_discounts * pct / 100.0)
    else:
        bill_discount = _round2(min(max(float(discount_value), 0.0), after_line_discounts))

    bill_ratio = (
        (after_line_discounts - bill_discount) / after_line_discounts
        if after_line_discounts > 0
        else 1.0
    )

    slabs: dict[float, dict[str, float]] = {}
    total_taxable = 0.0
    total_gst = 0.0
    grand_total = 0.0

    for item in resolved_items:
        line_net = _round2(item["lineAfterLineDiscount"] * bill_ratio)
        rate = float(item["gstPercent"])

        if prices_include_gst:
            taxable = _round2(line_net / (1.0 + rate / 100.0)) if rate > 0 else line_net
            line_gst = _round2(line_net - taxable)
            line_final = line_net
        else:
            taxable = line_net
            line_gst = _round2(taxable * rate / 100.0)
            line_final = _round2(taxable + line_gst)

        item["netPaidTotal"] = line_final
        item["taxableAmount"] = taxable
        item["gstAmount"] = line_gst
        item["lineTotal"] = line_final

        total_taxable = _round2(total_taxable + taxable)
        total_gst = _round2(total_gst + line_gst)
        grand_total = _round2(grand_total + line_final)

        if rate not in slabs:
            slabs[rate] = {"rate": rate, "taxableAmount": 0.0, "cgst": 0.0, "sgst": 0.0, "totalTax": 0.0}
        slabs[rate]["taxableAmount"] = _round2(slabs[rate]["taxableAmount"] + taxable)
        slabs[rate]["totalTax"] = _round2(slabs[rate]["totalTax"] + line_gst)

    tax_slabs = []
    for rate in sorted(slabs.keys()):
        slab = slabs[rate]
        slab_cgst = _round2(slab["totalTax"] / 2.0)
        slab_sgst = _round2(slab["totalTax"] - slab_cgst)
        slab["cgst"] = slab_cgst
        slab["sgst"] = slab_sgst
        tax_slabs.append(slab)

    cgst = _round2(total_gst / 2.0)
    sgst = _round2(total_gst - cgst)
    total_discount = _round2(line_discount_total + bill_discount)
    effective_discount_pct = (
        _round2((total_discount / gross_before_discount) * 100.0)
        if gross_before_discount > 0
        else 0.0
    )

    return {
        "grossAmount": gross_before_discount,
        "subtotal": total_taxable,
        "gst": total_gst,
        "cgst": cgst,
        "sgst": sgst,
        "discount": total_discount,
        "lineDiscountTotal": line_discount_total,
        "billDiscount": bill_discount,
        "effectiveDiscountPercent": effective_discount_pct,
        "total": grand_total,
        "taxSlabs": tax_slabs,
    }


def _verify_admin_override(db, admin_approval: Any) -> dict[str, Any] | None:
    if not isinstance(admin_approval, dict):
        return None

    pin = str(admin_approval.get("pin", "")).strip()
    if pin:
        sec_snap = db.collection("settings").document("security").get()
        stored_pin = str((sec_snap.to_dict() or {}).get("adminApprovalPin", "")).strip()
        if stored_pin and pin == stored_pin:
            return {"method": "pin", "approverName": "Owner PIN"}

    id_token = str(admin_approval.get("idToken", "")).strip()
    if id_token:
        try:
            decoded = auth.verify_id_token(id_token)
            approver_uid = decoded.get("uid")
            if approver_uid:
                approver_snap = db.collection("users").document(approver_uid).get()
                adata = approver_snap.to_dict() or {}
                if approver_snap.exists and adata.get("active") is not False and str(adata.get("role", "")).lower() == "admin":
                    return {
                        "method": "password",
                        "approverUid": approver_uid,
                        "approverName": adata.get("name") or adata.get("email", "Admin"),
                    }
        except Exception:
            return None

    return None


@https_fn.on_call(
    cors=options.CorsOptions(cors_origins="*", cors_methods=["POST", "OPTIONS"])
)
def create_bill(req: https_fn.CallableRequest) -> dict[str, Any]:
    """Validate items & stock, enforce discount limits, support split payments & customer, save bill atomically."""
    staff = _verify_staff(req, ("admin", "cashier"))
    data = req.data if isinstance(req.data, dict) else {}
    db = _get_db()
    settings = _get_shop_settings(db)

    raw_items = data.get("items")
    if not isinstance(raw_items, list) or len(raw_items) == 0:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Cart is empty. Add at least one item before saving the bill.",
        )

    items_by_product: dict[str, dict[str, Any]] = {}
    manual_items: list[dict[str, Any]] = []
    for entry in raw_items:
        if not isinstance(entry, dict):
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                message="Invalid cart item format.",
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

        line_disc_type = str(entry.get("discountType", "amount")).lower()
        if line_disc_type not in ("amount", "percent"):
            line_disc_type = "amount"
        try:
            line_disc_val = max(0.0, float(entry.get("discountValue", 0) or 0))
        except (TypeError, ValueError):
            line_disc_val = 0.0

        is_no_barcode = bool(entry.get("noBarcode"))
        if is_no_barcode:
            manual_price = _round2(max(0.0, float(entry.get("price", 0) or 0)))
            manual_gst = _round2(min(100.0, max(0.0, float(entry.get("gstPercent", 0) or 0))))
            manual_cat = str(entry.get("category", "Other Accessories")).strip()[:100] or "Other Accessories"
            manual_name = str(entry.get("name", "")).strip()[:200] or f"{manual_cat} (No Barcode)"
            manual_items.append(
                {
                    "productId": str(entry.get("productId") or f"manual-{len(manual_items) + 1}"),
                    "name": manual_name,
                    "category": manual_cat,
                    "price": manual_price,
                    "gstPercent": manual_gst,
                    "qty": qty,
                    "discountType": line_disc_type,
                    "discountValue": line_disc_val,
                }
            )
            continue

        product_id = str(entry.get("productId", "")).strip()
        if not product_id:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                message="Each item must include a productId.",
            )

        if product_id in items_by_product:
            items_by_product[product_id]["qty"] += qty
        else:
            items_by_product[product_id] = {
                "qty": qty,
                "discountType": line_disc_type,
                "discountValue": line_disc_val,
            }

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

    raw_payments = data.get("payments")
    normalized_payments: list[dict[str, Any]] = []
    if isinstance(raw_payments, list) and len(raw_payments) > 0:
        for p in raw_payments:
            if not isinstance(p, dict):
                continue
            mode_key = str(p.get("mode", "")).strip().lower()
            if mode_key not in ALLOWED_PAYMENT_MODES:
                raise https_fn.HttpsError(
                    code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                    message="Each payment mode must be Cash, UPI, or Card.",
                )
            try:
                amt = _round2(float(p.get("amount", 0)))
            except (TypeError, ValueError) as exc:
                raise https_fn.HttpsError(
                    code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                    message="Payment amount must be a valid number.",
                ) from exc
            if amt <= 0:
                raise https_fn.HttpsError(
                    code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                    message="Each payment part must be greater than zero.",
                )
            entry_p: dict[str, Any] = {"mode": ALLOWED_PAYMENT_MODES[mode_key], "amount": amt}
            if p.get("receivedAmount") is not None and p.get("receivedAmount") != "":
                entry_p["receivedAmount"] = _round2(float(p.get("receivedAmount")))
            normalized_payments.append(entry_p)
    else:
        raw_mode = str(data.get("paymentMode", "Cash")).strip().lower()
        if raw_mode not in ALLOWED_PAYMENT_MODES:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                message="Payment mode must be Cash, UPI, or Card.",
            )
        normalized_payments = [{"mode": ALLOWED_PAYMENT_MODES[raw_mode], "amount": None}]

    cust_input = data.get("customer") if isinstance(data.get("customer"), dict) else {}
    cust_name = str(cust_input.get("name", "")).strip()
    cust_mobile = _clean_mobile(str(cust_input.get("mobile", "")))
    if cust_mobile and (len(cust_mobile) < 10 or len(cust_mobile) > 15):
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Customer mobile number should be 10 to 15 digits (or leave empty).",
        )

    counter_ref = db.collection("counters").document("billNumber")
    bill_ref = db.collection("bills").document()
    product_refs = {pid: db.collection("products").document(pid) for pid in items_by_product}
    customer_ref = db.collection("customers").document(cust_mobile) if cust_mobile else None

    @firestore.transactional
    def _run_bill_transaction(transaction: firestore.Transaction) -> dict[str, Any]:
        counter_snap = counter_ref.get(transaction=transaction)
        customer_snap = customer_ref.get(transaction=transaction) if customer_ref else None
        product_snaps = {pid: ref.get(transaction=transaction) for pid, ref in product_refs.items()}

        resolved_items: list[dict[str, Any]] = []
        stock_updates: list[tuple[Any, int]] = []

        for pid, item_req in items_by_product.items():
            snap = product_snaps[pid]
            if not snap.exists:
                raise https_fn.HttpsError(
                    code=https_fn.FunctionsErrorCode.NOT_FOUND,
                    message="One of the products in the cart no longer exists.",
                )
            pdata = snap.to_dict() or {}
            name = str(pdata.get("name", "Product"))
            current_stock = int(pdata.get("stock", 0))
            qty = item_req["qty"]
            if current_stock < qty:
                raise https_fn.HttpsError(
                    code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                    message=f"Not enough stock for {name} (only {current_stock} left).",
                )

            selling_price = _round2(float(pdata.get("sellingPrice", 0)))
            gst_percent = _round2(float(pdata.get("gstPercent", 0)))
            line_gross = _round2(selling_price * qty)

            if item_req["discountType"] == "percent":
                pct = min(item_req["discountValue"], 100.0)
                line_disc = _round2(line_gross * pct / 100.0)
            else:
                line_disc = _round2(min(item_req["discountValue"], line_gross))
            line_after_disc = _round2(line_gross - line_disc)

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
                    "lineGross": line_gross,
                    "lineSubtotal": line_gross,
                    "lineDiscountType": item_req["discountType"],
                    "lineDiscountValue": _round2(item_req["discountValue"]),
                    "lineDiscount": line_disc,
                    "lineAfterLineDiscount": line_after_disc,
                    "noBarcode": False,
                }
            )
            stock_updates.append((product_refs[pid], current_stock - qty))

        for mitem in manual_items:
            m_gross = _round2(mitem["price"] * mitem["qty"])
            if mitem["discountType"] == "percent":
                pct = min(mitem["discountValue"], 100.0)
                m_disc = _round2(m_gross * pct / 100.0)
            else:
                m_disc = _round2(min(mitem["discountValue"], m_gross))
            m_after = _round2(m_gross - m_disc)
            resolved_items.append(
                {
                    "productId": mitem["productId"],
                    "name": mitem["name"],
                    "barcode": "",
                    "size": "",
                    "color": "",
                    "category": mitem["category"],
                    "qty": mitem["qty"],
                    "price": mitem["price"],
                    "gstPercent": mitem["gstPercent"],
                    "lineGross": m_gross,
                    "lineSubtotal": m_gross,
                    "lineDiscountType": mitem["discountType"],
                    "lineDiscountValue": _round2(mitem["discountValue"]),
                    "lineDiscount": m_disc,
                    "lineAfterLineDiscount": m_after,
                    "noBarcode": True,
                }
            )

        totals = _compute_bill_totals(
            resolved_items,
            discount_type,
            discount_value,
            settings["pricesIncludeGst"],
        )

        override_info = None
        max_disc_pct = settings["maxCashierDiscountPercent"]
        if staff["role"] != "admin" and totals["effectiveDiscountPercent"] > max_disc_pct + 0.01:
            override_info = _verify_admin_override(db, data.get("adminApproval"))
            if override_info is None:
                raise https_fn.HttpsError(
                    code=https_fn.FunctionsErrorCode.PERMISSION_DENIED,
                    message=f"Discount ({totals['effectiveDiscountPercent']:.1f}%) exceeds cashier limit ({max_disc_pct:.0f}%). Admin PIN or password required.",
                )

        if len(normalized_payments) == 1 and normalized_payments[0]["amount"] is None:
            normalized_payments[0]["amount"] = totals["total"]

        payments_sum = _round2(sum(p["amount"] for p in normalized_payments))
        if abs(payments_sum - totals["total"]) > 0.05:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                message=f"Payment parts (₹{payments_sum:.2f}) must equal Grand Total (₹{totals['total']:.2f}).",
            )

        payment_mode_summary = " + ".join(p["mode"] for p in normalized_payments)
        amount_received = data.get("amountReceived")
        cash_parts = [p for p in normalized_payments if p["mode"] == "Cash"]
        paid_cash_received = None
        change_amount = 0.0
        if cash_parts:
            cash_part_total = _round2(sum(p["amount"] for p in cash_parts))
            rec_val = cash_parts[0].get("receivedAmount")
            if rec_val is None and amount_received not in (None, ""):
                rec_val = _round2(float(amount_received))
            if rec_val is not None:
                if rec_val + 0.01 < cash_part_total:
                    raise https_fn.HttpsError(
                        code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                        message=f"Cash received (₹{rec_val:.2f}) is less than cash payment amount (₹{cash_part_total:.2f}).",
                    )
                paid_cash_received = rec_val
                change_amount = _round2(max(rec_val - cash_part_total, 0.0))

        last_seq = 0
        if counter_snap.exists:
            last_seq = int((counter_snap.to_dict() or {}).get("current", 0))
        next_seq = last_seq + 1
        bill_prefix = settings["billPrefix"] or "INV-"
        bill_number = f"{bill_prefix}{next_seq:06d}"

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

        final_cust_name = cust_name
        if customer_ref is not None:
            existing_cust = customer_snap.to_dict() if (customer_snap and customer_snap.exists) else {}
            existing_cust = existing_cust or {}
            if not final_cust_name:
                final_cust_name = str(existing_cust.get("name") or "Walk-in Customer")
            prev_spent = float(existing_cust.get("totalSpent", 0) or 0)
            prev_count = int(existing_cust.get("billCount", 0) or 0)
            cust_payload: dict[str, Any] = {
                "mobile": cust_mobile,
                "name": final_cust_name,
                "totalSpent": _round2(prev_spent + totals["total"]),
                "billCount": prev_count + 1,
                "lastVisitAt": firestore.SERVER_TIMESTAMP,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            }
            if not (customer_snap and customer_snap.exists):
                cust_payload["createdAt"] = firestore.SERVER_TIMESTAMP
            transaction.set(customer_ref, cust_payload, merge=True)

        now_iso = datetime.now(IST).isoformat()
        discount_details = {
            "billDiscountType": discount_type,
            "billDiscountValue": _round2(discount_value),
            "billDiscountAmount": totals["billDiscount"],
            "lineDiscountAmount": totals["lineDiscountTotal"],
            "totalDiscount": totals["discount"],
            "effectiveDiscountPercent": totals["effectiveDiscountPercent"],
            "approvedBy": override_info["approverName"] if override_info else None,
        }

        bill_payload = {
            "billNumber": bill_number,
            "billSeq": next_seq,
            "status": "Paid",
            "items": resolved_items,
            "grossAmount": totals["grossAmount"],
            "subtotal": totals["subtotal"],
            "gst": totals["gst"],
            "cgst": totals["cgst"],
            "sgst": totals["sgst"],
            "taxSlabs": totals["taxSlabs"],
            "pricesIncludeGst": settings["pricesIncludeGst"],
            "discount": totals["discount"],
            "discountType": discount_type,
            "discountValue": _round2(discount_value),
            "discountDetails": discount_details,
            "total": totals["total"],
            "payments": normalized_payments,
            "paymentMode": payment_mode_summary,
            "amountReceived": paid_cash_received if paid_cash_received is not None else totals["total"],
            "changeAmount": change_amount,
            "customerId": cust_mobile or None,
            "customerName": final_cust_name or "",
            "customerMobile": cust_mobile or "",
            "cashierId": staff["uid"],
            "cashierName": staff["name"],
            "createdAt": firestore.SERVER_TIMESTAMP,
            "createdAtIso": now_iso,
        }
        transaction.set(bill_ref, bill_payload)

        if override_info is not None:
            _write_audit(
                db,
                "DISCOUNT_OVERRIDE",
                staff,
                {
                    "billId": bill_ref.id,
                    "billNumber": bill_number,
                    "effectiveDiscountPercent": totals["effectiveDiscountPercent"],
                    "discountAmount": totals["discount"],
                    "approvedBy": override_info["approverName"],
                },
                transaction=transaction,
            )

        return {
            "id": bill_ref.id,
            **{k: v for k, v in bill_payload.items() if k != "createdAt"},
        }

    transaction = db.transaction()
    return _run_bill_transaction(transaction)


@https_fn.on_call(
    cors=options.CorsOptions(cors_origins="*", cors_methods=["POST", "OPTIONS"])
)
def cancel_bill(req: https_fn.CallableRequest) -> dict[str, Any]:
    """Admin-only: cancel a saved bill with mandatory reason, restore unreturned stock, and log audit."""
    staff = _verify_staff(req, ("admin",))
    data = req.data if isinstance(req.data, dict) else {}

    bill_id = str(data.get("billId", "")).strip()
    reason = str(data.get("reason", "")).strip()
    if not bill_id:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="billId is required.",
        )
    if len(reason) < 3:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Please enter a reason for cancelling this bill.",
        )

    db = _get_db()
    bill_ref = db.collection("bills").document(bill_id)

    returned_by_pid: dict[str, int] = {}
    for rsnap in db.collection("returns").where(filter=FieldFilter("billId", "==", bill_id)).stream():
        rdata = rsnap.to_dict() or {}
        for ritem in rdata.get("items", []):
            pid = str(ritem.get("productId", ""))
            returned_by_pid[pid] = returned_by_pid.get(pid, 0) + int(ritem.get("qty", 0) or 0)

    @firestore.transactional
    def _run_cancel(transaction: firestore.Transaction) -> dict[str, Any]:
        bill_snap = bill_ref.get(transaction=transaction)
        if not bill_snap.exists:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.NOT_FOUND,
                message="Bill not found.",
            )
        bdata = bill_snap.to_dict() or {}
        if bdata.get("status") == "Cancelled":
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                message="This bill is already cancelled.",
            )

        items = bdata.get("items", [])
        product_refs = {
            str(it.get("productId")): db.collection("products").document(str(it.get("productId")))
            for it in items
            if it.get("productId")
        }
        product_snaps = {pid: ref.get(transaction=transaction) for pid, ref in product_refs.items()}

        cust_id = bdata.get("customerId")
        cust_ref = db.collection("customers").document(cust_id) if cust_id else None
        cust_snap = cust_ref.get(transaction=transaction) if cust_ref else None

        for it in items:
            pid = str(it.get("productId", ""))
            if not pid or pid not in product_snaps:
                continue
            psnap = product_snaps[pid]
            if not psnap.exists:
                continue
            orig_qty = int(it.get("qty", 0) or 0)
            already_ret = returned_by_pid.get(pid, 0)
            restore_qty = max(0, orig_qty - already_ret)
            if restore_qty > 0:
                curr_stock = int((psnap.to_dict() or {}).get("stock", 0) or 0)
                transaction.update(
                    product_refs[pid],
                    {"stock": curr_stock + restore_qty, "updatedAt": firestore.SERVER_TIMESTAMP},
                )

        if cust_ref and cust_snap and cust_snap.exists:
            cdata = cust_snap.to_dict() or {}
            new_spent = max(0.0, _round2(float(cdata.get("totalSpent", 0) or 0) - float(bdata.get("total", 0) or 0)))
            transaction.update(
                cust_ref,
                {"totalSpent": new_spent, "updatedAt": firestore.SERVER_TIMESTAMP},
            )

        now_iso = datetime.now(IST).isoformat()
        transaction.update(
            bill_ref,
            {
                "status": "Cancelled",
                "cancelledBy": staff["uid"],
                "cancelledByName": staff["name"],
                "cancelReason": reason,
                "cancelledAt": firestore.SERVER_TIMESTAMP,
                "cancelledAtIso": now_iso,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            },
        )

        _write_audit(
            db,
            "BILL_CANCEL",
            staff,
            {
                "billId": bill_id,
                "billNumber": bdata.get("billNumber", ""),
                "reason": reason,
                "total": float(bdata.get("total", 0) or 0),
            },
            transaction=transaction,
        )

        return {"id": bill_id, "billNumber": bdata.get("billNumber", ""), "status": "Cancelled"}

    return _run_cancel(db.transaction())


@https_fn.on_call(
    cors=options.CorsOptions(cors_origins="*", cors_methods=["POST", "OPTIONS"])
)
def process_return(req: https_fn.CallableRequest) -> dict[str, Any]:
    """Process item return/exchange against a bill: prevent duplicate/over-return, restore stock, save return record."""
    staff = _verify_staff(req, ("admin", "cashier"))
    data = req.data if isinstance(req.data, dict) else {}

    bill_id = str(data.get("billId", "")).strip()
    raw_items = data.get("items")
    reason = str(data.get("reason", "")).strip()
    raw_refund_mode = str(data.get("refundMode", "Cash")).strip().lower()
    notes = str(data.get("notes", "")).strip()

    if not bill_id:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Please select a bill first.",
        )
    if not isinstance(raw_items, list) or len(raw_items) == 0:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Select at least one item to return.",
        )
    if reason not in ALLOWED_RETURN_REASONS:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Select a valid return reason.",
        )
    if raw_refund_mode not in ALLOWED_REFUND_MODES:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Refund mode must be Cash, UPI, or Credit note.",
        )
    refund_mode = ALLOWED_REFUND_MODES[raw_refund_mode]

    req_qty_by_pid: dict[str, int] = {}
    for entry in raw_items:
        pid = str((entry or {}).get("productId", "")).strip()
        qty = int((entry or {}).get("qty", 0) or 0)
        if pid and qty > 0:
            req_qty_by_pid[pid] = req_qty_by_pid.get(pid, 0) + qty

    if not req_qty_by_pid:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Return quantity must be at least 1.",
        )

    db = _get_db()
    bill_ref = db.collection("bills").document(bill_id)
    counter_ref = db.collection("counters").document("returnNumber")
    return_ref = db.collection("returns").document()

    already_returned: dict[str, int] = {}
    for rsnap in db.collection("returns").where(filter=FieldFilter("billId", "==", bill_id)).stream():
        rdata = rsnap.to_dict() or {}
        for rit in rdata.get("items", []):
            rpid = str(rit.get("productId", ""))
            already_returned[rpid] = already_returned.get(rpid, 0) + int(rit.get("qty", 0) or 0)

    @firestore.transactional
    def _run_return(transaction: firestore.Transaction) -> dict[str, Any]:
        bill_snap = bill_ref.get(transaction=transaction)
        counter_snap = counter_ref.get(transaction=transaction)
        if not bill_snap.exists:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.NOT_FOUND,
                message="Original bill not found.",
            )
        bdata = bill_snap.to_dict() or {}
        if bdata.get("status") == "Cancelled":
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                message="Cannot process a return for a cancelled bill.",
            )

        bill_items_map = {str(it.get("productId")): it for it in bdata.get("items", [])}
        product_refs = {pid: db.collection("products").document(pid) for pid in req_qty_by_pid}
        product_snaps = {pid: ref.get(transaction=transaction) for pid, ref in product_refs.items()}

        returned_items: list[dict[str, Any]] = []
        refund_amount = 0.0

        for pid, req_qty in req_qty_by_pid.items():
            if pid not in bill_items_map:
                raise https_fn.HttpsError(
                    code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                    message="Selected item was not part of this bill.",
                )
            orig_item = bill_items_map[pid]
            sold_qty = int(orig_item.get("qty", 0) or 0)
            prev_ret = already_returned.get(pid, 0)
            remaining = sold_qty - prev_ret
            if remaining <= 0:
                raise https_fn.HttpsError(
                    code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                    message=f"{orig_item.get('name')} has already been fully returned.",
                )
            if req_qty > remaining:
                raise https_fn.HttpsError(
                    code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                    message=f"Cannot return {req_qty} of {orig_item.get('name')} (only {remaining} remaining).",
                )

            paid_total_for_line = float(
                orig_item.get("netPaidTotal", orig_item.get("lineTotal", orig_item.get("lineSubtotal", 0))) or 0
            )
            unit_refund = _round2(paid_total_for_line / sold_qty) if sold_qty > 0 else 0.0
            line_refund = _round2(unit_refund * req_qty)
            refund_amount = _round2(refund_amount + line_refund)

            returned_items.append(
                {
                    "productId": pid,
                    "name": str(orig_item.get("name", "Product")),
                    "barcode": str(orig_item.get("barcode", "")),
                    "size": str(orig_item.get("size", "")),
                    "qty": req_qty,
                    "unitPrice": unit_refund,
                    "refundLineTotal": line_refund,
                }
            )

        for pid, req_qty in req_qty_by_pid.items():
            psnap = product_snaps[pid]
            if psnap.exists:
                curr_stock = int((psnap.to_dict() or {}).get("stock", 0) or 0)
                transaction.update(
                    product_refs[pid],
                    {"stock": curr_stock + req_qty, "updatedAt": firestore.SERVER_TIMESTAMP},
                )

        last_seq = 0
        if counter_snap.exists:
            last_seq = int((counter_snap.to_dict() or {}).get("current", 0))
        next_seq = last_seq + 1
        return_number = f"RET-{next_seq:06d}"
        transaction.set(
            counter_ref,
            {"current": next_seq, "updatedAt": firestore.SERVER_TIMESTAMP},
            merge=True,
        )

        now_iso = datetime.now(IST).isoformat()
        ret_payload = {
            "returnNumber": return_number,
            "billId": bill_id,
            "billNumber": bdata.get("billNumber", ""),
            "items": returned_items,
            "reason": reason,
            "notes": notes,
            "refundMode": refund_mode,
            "refundAmount": refund_amount,
            "customerId": bdata.get("customerId") or None,
            "customerName": bdata.get("customerName") or "",
            "customerMobile": bdata.get("customerMobile") or "",
            "createdBy": staff["uid"],
            "createdByName": staff["name"],
            "createdAt": firestore.SERVER_TIMESTAMP,
            "createdAtIso": now_iso,
        }
        transaction.set(return_ref, ret_payload)

        _write_audit(
            db,
            "RETURN_PROCESSED",
            staff,
            {
                "returnId": return_ref.id,
                "returnNumber": return_number,
                "billId": bill_id,
                "billNumber": bdata.get("billNumber", ""),
                "reason": reason,
                "refundMode": refund_mode,
                "refundAmount": refund_amount,
            },
            transaction=transaction,
        )

        return {"id": return_ref.id, **{k: v for k, v in ret_payload.items() if k != "createdAt"}}

    return _run_return(db.transaction())


@https_fn.on_call(
    cors=options.CorsOptions(cors_origins="*", cors_methods=["POST", "OPTIONS"])
)
def record_stock_in(req: https_fn.CallableRequest) -> dict[str, Any]:
    """Admin-only: record Stock In (purchase entry) or Stock Adjustment with audit trail."""
    staff = _verify_staff(req, ("admin",))
    data = req.data if isinstance(req.data, dict) else {}

    product_id = str(data.get("productId", "")).strip()
    entry_type = str(data.get("type", "in")).strip().lower()
    supplier = str(data.get("supplier", "")).strip()
    reason = str(data.get("reason", "")).strip()
    entry_date = str(data.get("entryDate", "")).strip() or datetime.now(IST).date().isoformat()

    if not product_id:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Select a product first.",
        )
    if entry_type not in ("in", "adjustment"):
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Entry type must be 'in' or 'adjustment'.",
        )
    try:
        quantity = int(data.get("quantity", 0))
    except (TypeError, ValueError) as exc:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Quantity must be a whole number.",
        ) from exc

    if entry_type == "in" and quantity <= 0:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Stock-in quantity must be positive.",
        )
    if entry_type == "adjustment":
        if quantity == 0:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                message="Adjustment quantity cannot be zero.",
            )
        if not reason:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                message="Please enter a reason for the stock adjustment (e.g., Damaged, Lost, Count fix).",
            )

    cost_price_raw = data.get("costPrice")
    cost_price: float | None = None
    if cost_price_raw not in (None, ""):
        cost_price = _round2(max(0.0, float(cost_price_raw)))

    db = _get_db()
    prod_ref = db.collection("products").document(product_id)
    entry_ref = db.collection("stockEntries").document()

    @firestore.transactional
    def _run_stock(transaction: firestore.Transaction) -> dict[str, Any]:
        psnap = prod_ref.get(transaction=transaction)
        if not psnap.exists:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.NOT_FOUND,
                message="Product not found.",
            )
        pdata = psnap.to_dict() or {}
        prev_stock = int(pdata.get("stock", 0) or 0)
        new_stock = prev_stock + quantity
        if new_stock < 0:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
                message=f"Stock cannot go below zero (current stock is {prev_stock}).",
            )

        prod_update: dict[str, Any] = {
            "stock": new_stock,
            "updatedAt": firestore.SERVER_TIMESTAMP,
        }
        if entry_type == "in" and cost_price is not None and cost_price > 0:
            prod_update["costPrice"] = cost_price
        transaction.update(prod_ref, prod_update)

        now_iso = datetime.now(IST).isoformat()
        entry_payload = {
            "productId": product_id,
            "productName": str(pdata.get("name", "")),
            "barcode": str(pdata.get("barcode", "")),
            "quantity": quantity,
            "previousStock": prev_stock,
            "newStock": new_stock,
            "costPrice": cost_price if cost_price is not None else float(pdata.get("costPrice", 0) or 0),
            "supplier": supplier,
            "type": entry_type,
            "reason": reason or ("Purchase stock in" if entry_type == "in" else ""),
            "entryDate": entry_date,
            "createdBy": staff["uid"],
            "createdByName": staff["name"],
            "createdAt": firestore.SERVER_TIMESTAMP,
            "createdAtIso": now_iso,
        }
        transaction.set(entry_ref, entry_payload)

        _write_audit(
            db,
            "STOCK_IN" if entry_type == "in" else "STOCK_ADJUSTMENT",
            staff,
            {
                "productId": product_id,
                "productName": str(pdata.get("name", "")),
                "quantity": quantity,
                "previousStock": prev_stock,
                "newStock": new_stock,
                "supplier": supplier,
                "reason": reason,
            },
            transaction=transaction,
        )

        return {"id": entry_ref.id, **{k: v for k, v in entry_payload.items() if k != "createdAt"}}

    return _run_stock(db.transaction())


@https_fn.on_call(
    cors=options.CorsOptions(cors_origins="*", cors_methods=["POST", "OPTIONS"])
)
def generate_barcode(req: https_fn.CallableRequest) -> dict[str, str]:
    """Generate a guaranteed-unique Code128 numeric barcode for a new product."""
    _verify_staff(req, ("admin",))
    db = _get_db()
    products_ref = db.collection("products")

    for _ in range(15):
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


@https_fn.on_call(
    cors=options.CorsOptions(cors_origins="*", cors_methods=["POST", "OPTIONS"])
)
def day_summary(req: https_fn.CallableRequest) -> dict[str, Any]:
    """Admin-only: daily closing summary for a given YYYY-MM-DD date (IST)."""
    _verify_staff(req, ("admin",))
    data = req.data if isinstance(req.data, dict) else {}

    date_str = str(data.get("date", "")).strip() or datetime.now(IST).date().isoformat()
    try:
        target_date = datetime.strptime(date_str, "%Y-%m-%d").date()
    except ValueError as exc:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Invalid date format. Use YYYY-MM-DD.",
        ) from exc

    db = _get_db()
    paid_bills = 0
    cancelled_bills = 0
    cancelled_total = 0.0
    gross_sales = 0.0
    discounts_given = 0.0
    cgst_total = 0.0
    sgst_total = 0.0
    payment_totals = {"Cash": 0.0, "UPI": 0.0, "Card": 0.0}

    for snap in db.collection("bills").order_by("createdAt", direction=firestore.Query.DESCENDING).limit(2000).stream():
        b = snap.to_dict() or {}
        dt = _to_ist_datetime(b.get("createdAt")) or _to_ist_datetime(b.get("createdAtIso"))
        if dt is None or dt.date() != target_date:
            continue

        total = float(b.get("total", 0) or 0)
        if b.get("status") == "Cancelled":
            cancelled_bills += 1
            cancelled_total = _round2(cancelled_total + total)
            continue

        paid_bills += 1
        gross_sales = _round2(gross_sales + total)
        discounts_given = _round2(discounts_given + float(b.get("discount", 0) or 0))
        gst_val = float(b.get("gst", 0) or 0)
        cgst_val = float(b.get("cgst", _round2(gst_val / 2.0)) or 0)
        sgst_val = float(b.get("sgst", _round2(gst_val - cgst_val)) or 0)
        cgst_total = _round2(cgst_total + cgst_val)
        sgst_total = _round2(sgst_total + sgst_val)

        payments = b.get("payments")
        if isinstance(payments, list) and payments:
            for p in payments:
                m = str(p.get("mode", "Cash"))
                if m in payment_totals:
                    payment_totals[m] = _round2(payment_totals[m] + float(p.get("amount", 0) or 0))
        else:
            m = str(b.get("paymentMode", "Cash"))
            if m in payment_totals:
                payment_totals[m] = _round2(payment_totals[m] + total)

    returns_count = 0
    returns_total = 0.0
    refund_breakdown = {"Cash": 0.0, "UPI": 0.0, "Credit note": 0.0}
    for rsnap in db.collection("returns").order_by("createdAt", direction=firestore.Query.DESCENDING).limit(1000).stream():
        r = rsnap.to_dict() or {}
        dt = _to_ist_datetime(r.get("createdAt")) or _to_ist_datetime(r.get("createdAtIso"))
        if dt is None or dt.date() != target_date:
            continue
        amt = float(r.get("refundAmount", 0) or 0)
        returns_count += 1
        returns_total = _round2(returns_total + amt)
        rmode = str(r.get("refundMode", "Cash"))
        if rmode in refund_breakdown:
            refund_breakdown[rmode] = _round2(refund_breakdown[rmode] + amt)

    net_sales = _round2(gross_sales - returns_total)

    return {
        "date": target_date.isoformat(),
        "paidBills": paid_bills,
        "cancelledBills": cancelled_bills,
        "cancelledTotal": cancelled_total,
        "totalSales": gross_sales,
        "discountsGiven": discounts_given,
        "cgst": cgst_total,
        "sgst": sgst_total,
        "paymentBreakdown": payment_totals,
        "returnsCount": returns_count,
        "returnsTotal": returns_total,
        "refundBreakdown": refund_breakdown,
        "netSales": net_sales,
    }


@https_fn.on_call(
    cors=options.CorsOptions(cors_origins="*", cors_methods=["POST", "OPTIONS"])
)
def sales_report(req: https_fn.CallableRequest) -> dict[str, Any]:
    """Return aggregated sales (excluding cancelled bills), category/cashier splits, best/slowest items, and low-stock."""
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
    cancelled_in_range = 0
    payment_totals = {"Cash": 0.0, "UPI": 0.0, "Card": 0.0}
    product_stats: dict[str, dict[str, Any]] = {}
    category_stats: dict[str, dict[str, Any]] = {}
    cashier_stats: dict[str, dict[str, Any]] = {}
    daily_totals: dict[str, float] = {}

    for offset in range(13, -1, -1):
        d = (today_date - timedelta(days=offset)).isoformat()
        daily_totals[d] = 0.0

    for snap in bills_stream:
        bill = snap.to_dict() or {}
        dt = _to_ist_datetime(bill.get("createdAt")) or _to_ist_datetime(bill.get("createdAtIso"))
        total = float(bill.get("total", 0) or 0)
        is_cancelled = bill.get("status") == "Cancelled"

        if dt is not None:
            b_date = dt.date()
            in_range = True
            if start_filter and dt < start_filter:
                in_range = False
            if end_filter and dt > end_filter:
                in_range = False
        else:
            b_date = None
            in_range = not (start_filter or end_filter)

        if is_cancelled:
            if in_range:
                cancelled_in_range += 1
            continue

        if b_date is not None:
            if b_date == today_date:
                today_sales += total
                today_bills += 1
            if b_date >= month_start_date:
                month_sales += total
                month_bills += 1
            date_key = b_date.isoformat()
            if date_key in daily_totals:
                daily_totals[date_key] = _round2(daily_totals[date_key] + total)

        if in_range:
            filtered_sales += total
            filtered_bills += 1

            payments = bill.get("payments")
            if isinstance(payments, list) and payments:
                for p in payments:
                    pm = str(p.get("mode", "Cash"))
                    if pm in payment_totals:
                        payment_totals[pm] = _round2(payment_totals[pm] + float(p.get("amount", 0) or 0))
            else:
                mode = str(bill.get("paymentMode", "Cash"))
                if mode in payment_totals:
                    payment_totals[mode] = _round2(payment_totals[mode] + total)

            cid = str(bill.get("cashierId") or "unknown")
            cname = str(bill.get("cashierName") or "Staff")
            if cid not in cashier_stats:
                cashier_stats[cid] = {"cashierId": cid, "name": cname, "bills": 0, "sales": 0.0}
            cashier_stats[cid]["bills"] += 1
            cashier_stats[cid]["sales"] = _round2(cashier_stats[cid]["sales"] + total)

            for item in bill.get("items", []):
                pid = str(item.get("productId") or item.get("name") or "unknown")
                qty = int(item.get("qty", 0) or 0)
                cat = str(item.get("category") or "Other")
                line_rev = float(item.get("netPaidTotal", item.get("lineTotal", item.get("lineSubtotal", 0))) or 0)
                if pid not in product_stats:
                    product_stats[pid] = {
                        "productId": pid,
                        "name": str(item.get("name", "Product")),
                        "category": cat,
                        "qtySold": 0,
                        "revenue": 0.0,
                    }
                product_stats[pid]["qtySold"] += qty
                product_stats[pid]["revenue"] = _round2(product_stats[pid]["revenue"] + line_rev)

                if cat not in category_stats:
                    category_stats[cat] = {"category": cat, "qtySold": 0, "revenue": 0.0}
                category_stats[cat]["qtySold"] += qty
                category_stats[cat]["revenue"] = _round2(category_stats[cat]["revenue"] + line_rev)

    returns_in_range = 0.0
    for rsnap in db.collection("returns").order_by("createdAt", direction=firestore.Query.DESCENDING).limit(1000).stream():
        rdata = rsnap.to_dict() or {}
        dt = _to_ist_datetime(rdata.get("createdAt")) or _to_ist_datetime(rdata.get("createdAtIso"))
        in_range = True
        if dt is not None:
            if start_filter and dt < start_filter:
                in_range = False
            if end_filter and dt > end_filter:
                in_range = False
        elif start_filter or end_filter:
            in_range = False
        if in_range:
            returns_in_range = _round2(returns_in_range + float(rdata.get("refundAmount", 0) or 0))

    top_products = sorted(
        product_stats.values(),
        key=lambda x: (x["qtySold"], x["revenue"]),
        reverse=True,
    )[:10]

    low_stock_items: list[dict[str, Any]] = []
    all_products_sales: list[dict[str, Any]] = []
    total_products = 0
    total_stock_units = 0

    for psnap in db.collection("products").stream():
        pdata = psnap.to_dict() or {}
        total_products += 1
        stock = int(pdata.get("stock", 0) or 0)
        low_level = int(pdata.get("lowStockLevel", 5) or 5)
        total_stock_units += stock
        sold_info = product_stats.get(psnap.id, {})
        all_products_sales.append(
            {
                "productId": psnap.id,
                "name": str(pdata.get("name", "")),
                "category": str(pdata.get("category", "")),
                "stock": stock,
                "qtySold": int(sold_info.get("qtySold", 0)),
                "revenue": float(sold_info.get("revenue", 0.0)),
            }
        )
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
    slowest_products = sorted(
        all_products_sales,
        key=lambda x: (x["qtySold"], x["revenue"]),
    )[:10]

    sales_by_category = sorted(
        category_stats.values(),
        key=lambda x: x["revenue"],
        reverse=True,
    )
    sales_by_cashier = sorted(
        cashier_stats.values(),
        key=lambda x: x["sales"],
        reverse=True,
    )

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
        "returnsTotal": returns_in_range,
        "netFilteredSales": _round2(filtered_sales - returns_in_range),
        "cancelledBills": cancelled_in_range,
        "paymentBreakdown": payment_totals,
        "topProducts": top_products,
        "slowestProducts": slowest_products,
        "salesByCategory": sales_by_category,
        "salesByCashier": sales_by_cashier,
        "lowStockItems": low_stock_items,
        "totalProducts": total_products,
        "totalStockUnits": total_stock_units,
        "dailySeries": daily_series,
    }


def _create_user_impl(staff: dict[str, Any], data: dict[str, Any]) -> dict[str, Any]:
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

    _write_audit(
        db,
        "USER_CREATED",
        staff,
        {"targetUid": user_record.uid, "name": name, "email": email, "role": role},
    )

    return {
        "uid": user_record.uid,
        "name": name,
        "email": email,
        "role": role,
        "active": True,
    }


@https_fn.on_call(
    cors=options.CorsOptions(cors_origins="*", cors_methods=["POST", "OPTIONS"])
)
def create_user(req: https_fn.CallableRequest) -> dict[str, Any]:
    """Admin-only: create a new Cashier or Admin user in Firebase Auth + Firestore."""
    staff = _verify_staff(req, ("admin",))
    data = req.data if isinstance(req.data, dict) else {}
    return _create_user_impl(staff, data)


@https_fn.on_call(
    cors=options.CorsOptions(cors_origins="*", cors_methods=["POST", "OPTIONS"])
)
def create_staff_user(req: https_fn.CallableRequest) -> dict[str, Any]:
    """Backwards-compatible alias for create_user."""
    staff = _verify_staff(req, ("admin",))
    data = req.data if isinstance(req.data, dict) else {}
    return _create_user_impl(staff, data)


@https_fn.on_call(
    cors=options.CorsOptions(cors_origins="*", cors_methods=["POST", "OPTIONS"])
)
def deactivate_user(req: https_fn.CallableRequest) -> dict[str, Any]:
    """Admin-only: activate or deactivate a staff user in BOTH Firebase Auth and Firestore."""
    staff = _verify_staff(req, ("admin",))
    data = req.data if isinstance(req.data, dict) else {}

    target_uid = str(data.get("uid", "")).strip()
    active = bool(data.get("active", False))
    new_role = str(data.get("role", "")).strip().lower()
    new_name = str(data.get("name", "")).strip()

    if not target_uid:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Target user uid is required.",
        )
    if target_uid == staff["uid"] and not active:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.FAILED_PRECONDITION,
            message="You cannot deactivate your own logged-in account.",
        )

    db = _get_db()
    user_ref = db.collection("users").document(target_uid)
    user_snap = user_ref.get()
    if not user_snap.exists:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.NOT_FOUND,
            message="User profile not found.",
        )

    update_fields: dict[str, Any] = {
        "active": active,
        "updatedAt": firestore.SERVER_TIMESTAMP,
    }
    if new_role in ("admin", "cashier"):
        update_fields["role"] = new_role
    if new_name:
        update_fields["name"] = new_name[:100]

    auth.update_user(target_uid, disabled=(not active))
    if not active:
        auth.revoke_refresh_tokens(target_uid)

    user_ref.update(update_fields)

    _write_audit(
        db,
        "USER_UPDATED",
        staff,
        {
            "targetUid": target_uid,
            "targetEmail": (user_snap.to_dict() or {}).get("email", ""),
            "active": active,
            "role": update_fields.get("role"),
        },
    )

    return {"uid": target_uid, "active": active}


@https_fn.on_call(
    cors=options.CorsOptions(cors_origins="*", cors_methods=["POST", "OPTIONS"])
)
def bulk_import_products(req: https_fn.CallableRequest) -> dict[str, Any]:
    """Admin-only (Phase 2): import validated products from CSV with auto-generated barcodes."""
    staff = _verify_staff(req, ("admin",))
    data = req.data if isinstance(req.data, dict) else {}
    rows = data.get("products")
    if not isinstance(rows, list) or not rows:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="No valid product rows provided.",
        )

    db = _get_db()
    existing_barcodes = {
        str((s.to_dict() or {}).get("barcode", ""))
        for s in db.collection("products").stream()
    }
    added = 0
    for r in rows[:300]:
        name = str((r or {}).get("name", "")).strip()
        if not name:
            continue
        barcode = str((r or {}).get("barcode", "")).strip()
        while not barcode or barcode in existing_barcodes:
            barcode = "890" + "".join(str(random.randint(0, 9)) for _ in range(10))
        existing_barcodes.add(barcode)

        db.collection("products").add(
            {
                "name": name[:200],
                "category": str(r.get("category", "Shoes")).strip()[:100] or "Shoes",
                "brand": str(r.get("brand", "")).strip()[:100],
                "size": str(r.get("size", "")).strip()[:50],
                "color": str(r.get("color", "")).strip()[:50],
                "barcode": barcode,
                "costPrice": _round2(max(0.0, float(r.get("costPrice", 0) or 0))),
                "sellingPrice": _round2(max(0.0, float(r.get("sellingPrice", 0) or 0))),
                "gstPercent": _round2(min(100.0, max(0.0, float(r.get("gstPercent", 12) or 0)))),
                "stock": max(0, int(float(r.get("stock", 0) or 0))),
                "lowStockLevel": max(0, int(float(r.get("lowStockLevel", 5) or 5))),
                "active": True,
                "createdAt": firestore.SERVER_TIMESTAMP,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            }
        )
        added += 1

    _write_audit(db, "PRODUCTS_CSV_IMPORT", staff, {"importedCount": added})
    return {"importedCount": added}


@https_fn.on_call(
    cors=options.CorsOptions(cors_origins="*", cors_methods=["POST", "OPTIONS"])
)
def seed_demo_data(req: https_fn.CallableRequest) -> dict[str, Any]:
    """Seed categories, shop settings, 15 demo products, 4 sample customers, and 1 sample return."""
    staff = _verify_staff(req, ("admin",))
    db = _get_db()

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

    # Seed 1 sample bill + 1 sample return if zero returns exist yet (for testing Returns & Day Summary)
    returns_added = 0
    if not list(db.collection("returns").limit(1).stream()):
        prod_docs = list(db.collection("products").limit(2).stream())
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

            sample_bill_ref = db.collection("bills").document("sample-bill-0001")
            if not sample_bill_ref.get().exists:
                sample_bill_ref.set(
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
                        "cashierId": staff["uid"],
                        "cashierName": staff["name"],
                        "createdAt": firestore.SERVER_TIMESTAMP,
                        "createdAtIso": now_iso,
                    }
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
                    "createdBy": staff["uid"],
                    "createdByName": staff["name"],
                    "createdAt": firestore.SERVER_TIMESTAMP,
                    "createdAtIso": now_iso,
                }
            )
            db.collection("counters").document("returnNumber").set(
                {"current": 1, "updatedAt": firestore.SERVER_TIMESTAMP},
                merge=True,
            )
            returns_added = 1

    return {
        "categoriesAdded": cats_added,
        "productsAdded": products_added,
        "customersAdded": customers_added,
        "returnsAdded": returns_added,
    }


@https_fn.on_call(
    cors=options.CorsOptions(cors_origins="*", cors_methods=["POST", "OPTIONS"])
)
def change_pos_passwords(req: https_fn.CallableRequest) -> dict[str, Any]:
    """Admin-only: update passwords for the hidden Owner and/or Cashier POS accounts."""
    staff = _verify_staff(req, ("admin",))
    data = req.data if isinstance(req.data, dict) else {}

    owner_password = str(data.get("ownerPassword", "") or "")
    cashier_password = str(data.get("cashierPassword", "") or "")

    if not owner_password and not cashier_password:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
            message="Enter at least one new password.",
        )

    targets: list[tuple[str, str, str, str, str]] = []
    if owner_password:
        if len(owner_password) < 6:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                message="Owner password must be at least 6 characters.",
            )
        targets.append(("Owner", "owner@stepstyle.local", owner_password, "Shop Owner", "admin"))

    if cashier_password:
        if len(cashier_password) < 6:
            raise https_fn.HttpsError(
                code=https_fn.FunctionsErrorCode.INVALID_ARGUMENT,
                message="Billing password must be at least 6 characters.",
            )
        targets.append(("Billing", "cashier@stepstyle.local", cashier_password, "Billing Counter", "cashier"))

    db = _get_db()
    updated_labels: list[str] = []

    for label, email, new_pwd, display_name, role in targets:
        try:
            user_record = auth.get_user_by_email(email)
            auth.update_user(user_record.uid, password=new_pwd, disabled=False)
            auth.revoke_refresh_tokens(user_record.uid)
        except auth.UserNotFoundError:
            user_record = auth.create_user(
                email=email,
                password=new_pwd,
                display_name=display_name,
            )

        db.collection("users").document(user_record.uid).set(
            {
                "uid": user_record.uid,
                "name": display_name,
                "email": email,
                "role": role,
                "active": True,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            },
            merge=True,
        )
        updated_labels.append(label)

    _write_audit(
        db,
        "PASSWORD_CHANGED",
        staff,
        {"updatedAccounts": updated_labels},
    )

    return {"updated": updated_labels}
