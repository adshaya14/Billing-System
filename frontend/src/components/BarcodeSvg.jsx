import React, { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';

export default function BarcodeSvg({
  value,
  height = 38,
  width = 1.5,
  displayValue = false,
  fontSize = 11,
}) {
  const svgRef = useRef(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      JsBarcode(svgRef.current, String(value), {
        format: 'CODE128',
        width,
        height,
        displayValue,
        fontSize,
        margin: 0,
        background: '#ffffff',
        lineColor: '#000000',
      });
    } catch {
      // Ignore invalid temporary characters while typing
    }
  }, [value, height, width, displayValue, fontSize]);

  if (!value) return null;
  return <svg ref={svgRef} aria-label={`Barcode ${value}`} />;
}
