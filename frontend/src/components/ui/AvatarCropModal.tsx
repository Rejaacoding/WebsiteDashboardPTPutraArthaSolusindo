import { useEffect, useRef, useState } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import { AppModal } from "./AppModal";

const CROP_VIEW_SIZE = 240;
const OUTPUT_SIZE = 256;

interface AvatarCropModalProps {
  open: boolean;
  imageSrc: string | null;
  saving: boolean;
  onClose: () => void;
  onConfirm: (croppedDataUrl: string) => void;
}

export function AvatarCropModal({
  open,
  imageSrc,
  saving,
  onClose,
  onConfirm,
}: AvatarCropModalProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [natural, setNatural] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({ active: false, startX: 0, startY: 0, originX: 0, originY: 0 });

  useEffect(() => {
    if (open) {
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    }
  }, [open, imageSrc]);

  const baseScale = Math.max(
    CROP_VIEW_SIZE / Math.max(natural.w, 1),
    CROP_VIEW_SIZE / Math.max(natural.h, 1)
  );
  const effectiveScale = baseScale * zoom;
  const renderedW = natural.w * effectiveScale;
  const renderedH = natural.h * effectiveScale;

  function clampOffset(x: number, y: number, nextZoom = zoom) {
    const scale = baseScale * nextZoom;
    const maxX = Math.max(0, (natural.w * scale - CROP_VIEW_SIZE) / 2);
    const maxY = Math.max(0, (natural.h * scale - CROP_VIEW_SIZE) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, x)),
      y: Math.min(maxY, Math.max(-maxY, y)),
    };
  }

  function handleZoomChange(nextZoom: number) {
    const clampedZoom = Math.min(3, Math.max(1, nextZoom));
    setZoom(clampedZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, clampedZoom));
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset(clampOffset(dragRef.current.originX + dx, dragRef.current.originY + dy));
  }

  function handlePointerUp() {
    dragRef.current.active = false;
  }

  function handleSaveCrop() {
    const img = imgRef.current;
    if (!img || !imageSrc) return;

    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const ratio = OUTPUT_SIZE / CROP_VIEW_SIZE;
    const drawW = renderedW * ratio;
    const drawH = renderedH * ratio;
    const drawX = (OUTPUT_SIZE - drawW) / 2 + offset.x * ratio;
    const drawY = (OUTPUT_SIZE - drawH) / 2 + offset.y * ratio;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    ctx.drawImage(img, drawX, drawY, drawW, drawH);

    onConfirm(canvas.toDataURL("image/jpeg", 0.88));
  }

  return (
    <AppModal
      open={open}
      onClose={saving ? () => {} : onClose}
      title="Sesuaikan foto profil"
      subtitle="Geser foto dan atur perbesaran agar posisi wajah pas di dalam lingkaran."
    >
      <div className="flex flex-col items-center gap-4">
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="relative touch-none select-none overflow-hidden rounded-full border-[3px] border-pr bg-field shadow-inner cursor-grab active:cursor-grabbing"
          style={{ width: CROP_VIEW_SIZE, height: CROP_VIEW_SIZE }}
        >
          {imageSrc && (
            <img
              ref={imgRef}
              src={imageSrc}
              alt="Pratinjau crop foto profil"
              draggable={false}
              onLoad={(e) => {
                const el = e.currentTarget;
                setNatural({
                  w: el.naturalWidth || 1,
                  h: el.naturalHeight || 1,
                });
                setZoom(1);
                setOffset({ x: 0, y: 0 });
              }}
              className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
              style={{
                width: `${renderedW}px`,
                height: `${renderedH}px`,
                transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
              }}
            />
          )}
        </div>

        <div className="flex w-full max-w-[280px] items-center gap-2.5">
          <button
            type="button"
            aria-label="Perkecil foto"
            onClick={() => handleZoomChange(zoom - 0.15)}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-ctrl-border bg-card text-ink hover:bg-soft"
          >
            <ZoomOut className="h-4 w-4" aria-hidden="true" />
          </button>
          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={zoom}
            aria-label="Perbesaran foto"
            onChange={(e) => handleZoomChange(Number(e.target.value))}
            className="h-2 flex-1 cursor-pointer accent-pr"
          />
          <button
            type="button"
            aria-label="Perbesar foto"
            onClick={() => handleZoomChange(zoom + 0.15)}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-ctrl-border bg-card text-ink hover:bg-soft"
          >
            <ZoomIn className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex w-full justify-end gap-2 border-t border-line pt-3">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[44px] rounded-[12px] border border-ctrl-border bg-card px-4 py-2 text-xs font-bold text-ink hover:bg-soft disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={saving || !imageSrc}
            onClick={handleSaveCrop}
            className="min-h-[44px] rounded-[12px] bg-pr px-5 py-2 text-xs font-bold text-ink hover:bg-pr-hover disabled:opacity-50"
          >
            {saving ? "Menyimpan..." : "Simpan foto"}
          </button>
        </div>
      </div>
    </AppModal>
  );
}
