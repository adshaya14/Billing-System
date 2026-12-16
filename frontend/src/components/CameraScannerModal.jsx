import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { AlertIcon, CameraIcon } from './Icons';

export default function CameraScannerModal({ open, onScan, onClose }) {
  const [error, setError] = useState('');
  const [lastScannedText, setLastScannedText] = useState('');
  const lastScanRef = useRef({ code: '', time: 0 });
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!open) return undefined;

    let cancelled = false;
    const scanner = new Html5Qrcode('pos-camera-reader', {
      formatsToSupport: [
        Html5QrcodeSupportedFormats.CODE_128,
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E,
        Html5QrcodeSupportedFormats.CODE_39,
        Html5QrcodeSupportedFormats.QR_CODE,
      ],
      verbose: false,
    });

    async function start() {
      setError('');
      try {
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 250, height: 120 } },
          (decodedText) => {
            const code = String(decodedText || '').trim();
            if (!code) return;
            const now = Date.now();
            if (lastScanRef.current.code === code && now - lastScanRef.current.time < 900) {
              return;
            }
            lastScanRef.current = { code, time: now };
            setLastScannedText(code);
            onScanRef.current?.(code);
          },
          () => {}
        );
      } catch (err) {
        if (cancelled) return;
        const msg = String(err?.message || err || '');
        if (/permission|denied|notallowed/i.test(msg)) {
          setError(
            'Camera permission was denied. Please allow camera access in your browser settings and try again.'
          );
        } else if (/notfound|no camera|device/i.test(msg)) {
          setError('No camera found on this device. Use a USB barcode scanner or Search by name.');
        } else {
          setError('Could not start camera scanner. Check browser permissions or use Search by name.');
        }
      }
    }

    start();

    return () => {
      cancelled = true;
      if (scanner.isScanning) {
        scanner.stop().catch(() => {}).finally(() => {
          try {
            scanner.clear();
          } catch {
            // ignore
          }
        });
      } else {
        try {
          scanner.clear();
        } catch {
          // ignore
        }
      }
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Scan with camera">
      <div className="modal-card" style={{ maxWidth: 480 }}>
        <div className="modal-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <CameraIcon size={20} />
            <h2 className="modal-title">Scan with Camera</h2>
          </span>
          <button type="button" className="btn btn-sm btn-outline" onClick={onClose}>
            Close
          </button>
        </div>

        {error ? (
          <div className="alert-banner alert-error" role="alert">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <AlertIcon size={18} />
              <span>{error}</span>
            </span>
          </div>
        ) : (
          <>
            <div id="pos-camera-reader" className="camera-reader-box" />
            <p style={{ margin: '10px 0 0', fontSize: '0.88rem', color: 'var(--color-text-secondary)' }}>
              Point camera at barcode. Items add automatically — keep scanning or click Close when done.
            </p>
            {lastScannedText && (
              <div className="badge badge-info" style={{ marginTop: 8 }}>
                Last scanned: <code>{lastScannedText}</code>
              </div>
            )}
          </>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done Scanning
          </button>
        </div>
      </div>
    </div>
  );
}
