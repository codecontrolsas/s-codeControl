'use client';

import { Eraser } from 'lucide-react';
import { forwardRef, useCallback, useEffect, useRef, useState } from 'react';

import { Button } from '@/shared/components/ui/button';
import {
  hasEnoughInk,
  SIGNATURE_ASPECT_RATIO,
  SIGNATURE_EXPORT_HEIGHT,
  SIGNATURE_EXPORT_WIDTH,
  type SignatureStroke,
} from '@/shared/lib/signature';
import { cn } from '@/shared/lib/utils';

const INK = '#111827';
/** Grosor del trazo relativo al ancho del recuadro. */
const LINE_WIDTH = 0.008;

function drawStrokes(ctx: CanvasRenderingContext2D, strokes: SignatureStroke[], width: number) {
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineWidth = width * LINE_WIDTH;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const stroke of strokes) {
    ctx.beginPath();
    if (stroke.length === 1) {
      // Un toque suelto (el punto de una "i") no genera línea: se dibuja a mano.
      ctx.arc(stroke[0].x * width, stroke[0].y * width, (width * LINE_WIDTH) / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    stroke.forEach((point, i) => {
      if (i === 0) ctx.moveTo(point.x * width, point.y * width);
      else ctx.lineTo(point.x * width, point.y * width);
    });
    ctx.stroke();
  }
}

/** Exporta con fondo blanco: transparente no se vería en el visor en modo oscuro. */
function exportPng(strokes: SignatureStroke[]): string {
  const canvas = document.createElement('canvas');
  canvas.width = SIGNATURE_EXPORT_WIDTH;
  canvas.height = SIGNATURE_EXPORT_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawStrokes(ctx, strokes, canvas.width);
  return canvas.toDataURL('image/png');
}

interface SignaturePadProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onChange'> {
  /** Recibe el PNG como data URL, o '' mientras no haya una firma válida. */
  onChange: (dataUrl: string) => void;
}

/**
 * Recuadro para firmar con el dedo, lápiz o mouse.
 *
 * Los trazos se guardan como puntos relativos al ancho y no como píxeles: al
 * girar el celular el canvas cambia de tamaño (y se borra), y así se redibuja.
 */
export const SignaturePad = forwardRef<HTMLDivElement, SignaturePadProps>(function SignaturePad(
  { onChange, className, ...props },
  ref
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<SignatureStroke[]>([]);
  const activePointerRef = useRef<number | null>(null);
  const [isEmpty, setIsEmpty] = useState(true);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawStrokes(ctx, strokesRef.current, canvas.width);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => {
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(canvas.clientWidth * ratio);
      canvas.height = Math.round(canvas.clientHeight * ratio);
      redraw();
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [redraw]);

  const toPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.width };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    // Un solo trazo a la vez: la palma apoyada no tiene que dibujar.
    if (activePointerRef.current !== null || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    activePointerRef.current = event.pointerId;
    strokesRef.current.push([toPoint(event)]);
    setIsEmpty(false);
    redraw();
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerRef.current !== event.pointerId) return;
    strokesRef.current[strokesRef.current.length - 1].push(toPoint(event));
    redraw();
  };

  const handlePointerEnd = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerRef.current !== event.pointerId) return;
    activePointerRef.current = null;
    onChange(hasEnoughInk(strokesRef.current) ? exportPng(strokesRef.current) : '');
  };

  const handleClear = () => {
    strokesRef.current = [];
    activePointerRef.current = null;
    setIsEmpty(true);
    redraw();
    onChange('');
  };

  return (
    <div ref={ref} role="group" className={cn('w-full max-w-md space-y-2', className)} {...props}>
      <div
        className={cn(
          'relative w-full overflow-hidden rounded-md border-2 border-dashed bg-white',
          props['aria-invalid'] ? 'border-destructive' : 'border-input'
        )}
        style={{ aspectRatio: SIGNATURE_ASPECT_RATIO }}
      >
        <canvas
          ref={canvasRef}
          aria-label="Recuadro para firmar"
          className="absolute inset-0 h-full w-full cursor-crosshair touch-none select-none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
        />
        {isEmpty && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-gray-500">
            Firmá acá
          </span>
        )}
      </div>
      <Button type="button" variant="outline" size="sm" onClick={handleClear} disabled={isEmpty}>
        <Eraser className="mr-2 h-4 w-4" />
        Borrar firma
      </Button>
    </div>
  );
});
