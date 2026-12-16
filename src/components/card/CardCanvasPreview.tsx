import React, {useEffect, useRef, useState} from 'react';
import {renderCardToCanvas} from '../../features/card-generator/card-renderer';
import type {FarmerRecord} from '../../types/farmer';
import type {CardSide, CardTemplate} from '../../types/template';

interface CardCanvasPreviewProps {
  template: CardTemplate;
  record: FarmerRecord | null;
  side: CardSide;
  dpi?: number;
  className?: string;
  testId?: string;
}

export const CardCanvasPreview: React.FC<CardCanvasPreviewProps> = ({
  template,
  record,
  side,
  dpi = 220,
  className = '',
  testId,
}) => {
  const containerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setRendering(true);

    void renderCardToCanvas(template, record, side, dpi).then((offscreen) => {
      if (cancelled) return;
      const target = containerCanvasRef.current;
      if (!target) return;
      target.width = offscreen.width;
      target.height = offscreen.height;
      const ctx = target.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, target.width, target.height);
        ctx.drawImage(offscreen, 0, 0);
      }
      setRendering(false);
    });

    return () => {
      cancelled = true;
    };
  }, [template, record, side, dpi]);

  return (
    <div
      className={`relative overflow-hidden rounded-lg border border-stone-200 dark:border-stone-700 bg-white shadow-sm ${className}`}
      style={{aspectRatio: `${template.dimensionsMm.width} / ${template.dimensionsMm.height}`}}
    >
      <canvas
        ref={containerCanvasRef}
        data-testid={testId}
        aria-label={`${template.templateName} — ${side} side preview`}
        className="block w-full h-full object-contain"
      />
      {rendering && (
        <div className="absolute inset-0 flex items-center justify-center bg-stone-50/70 dark:bg-stone-900/70 text-xs text-stone-500">
          Rendering preview...
        </div>
      )}
    </div>
  );
};
