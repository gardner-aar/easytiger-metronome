import { useEffect, useState } from 'react';

interface QrCodeProps {
  text: string;
  className?: string;
  label: string;
}

// A QR code as one SVG path. qrcode-generator is imported on first render,
// so only a page that shows a code (the desktop panel) downloads it.
export function QrCode({ text, className, label }: QrCodeProps) {
  const [qr, setQr] = useState<{ size: number; path: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void import('qrcode-generator').then(({ default: qrcode }) => {
      if (cancelled) return;
      // M: ~15% error correction, enough for a code on a screen.
      const code = qrcode(0, 'M');
      code.addData(text);
      code.make();
      const size = code.getModuleCount();
      let path = '';
      for (let row = 0; row < size; row++) {
        for (let col = 0; col < size; col++) {
          if (code.isDark(row, col)) path += `M${col} ${row}h1v1h-1z`;
        }
      }
      setQr({ size, path });
    });
    return () => {
      cancelled = true;
    };
  }, [text]);

  // The 4-module quiet zone scanners need, all round.
  const box = qr ? qr.size + 8 : 33;
  return (
    <svg
      className={className}
      viewBox={`-4 -4 ${box} ${box}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      {qr && <path d={qr.path} fill="currentColor" />}
    </svg>
  );
}
