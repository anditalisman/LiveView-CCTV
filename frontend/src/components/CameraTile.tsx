import { useEffect, useRef, useState, useCallback } from "react";
import type { Camera } from "../api/types";
import { HlsPlayer } from "./HlsPlayer";
import { StatusBadge } from "./StatusBadge";

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
const ZOOM_STEP = 0.5;

export function CameraTile({ camera }: { camera: Camera }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [forceHd, setForceHd] = useState(false);
  const [isPiP, setIsPiP] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(null);
  // true jika player benar-benar memainkan video (bukan sekadar status DB).
  const [hasVideo, setHasVideo] = useState(false);
  const onHasVideo = useCallback((v: boolean) => setHasVideo(v), []);

  const clampPan = useCallback((x: number, y: number, targetZoom: number) => {
    if (targetZoom <= 1) return { x: 0, y: 0 };
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x, y };
    const maxX = (rect.width * (targetZoom - 1)) / 2;
    const maxY = (rect.height * (targetZoom - 1)) / 2;
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  }, []);

  const applyZoom = useCallback(
    (nextZoom: number) => {
      const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(nextZoom * 100) / 100));
      setZoom(clamped);
      setPan((prev) => clampPan(prev.x, prev.y, clamped));
    },
    [clampPan]
  );

  const resetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    const handler = () => {
      const fs = document.fullscreenElement === containerRef.current;
      setIsFullscreen(fs);
      if (!fs) resetZoom();
    };
    document.addEventListener("fullscreenchange", handler);
    return () => document.removeEventListener("fullscreenchange", handler);
  }, [resetZoom]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      // Di grid normal, biarkan scroll halaman bekerja kecuali menahan Ctrl atau sudah zoom > 1.
      if (!isFullscreen && !e.ctrlKey && zoom <= 1) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.25 : -0.25;
      applyZoom(zoom + delta);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [isFullscreen, zoom, applyZoom]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const onEnter = () => setIsPiP(true);
    const onLeave = () => setIsPiP(false);
    video.addEventListener("enterpictureinpicture", onEnter);
    video.addEventListener("leavepictureinpicture", onLeave);
    return () => {
      video.removeEventListener("enterpictureinpicture", onEnter);
      video.removeEventListener("leavepictureinpicture", onLeave);
    };
  }, []);

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      containerRef.current?.requestFullscreen();
    }
  }

  async function togglePiP() {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (document.pictureInPictureElement === video) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      // Browser menolak (mis. video belum punya data atau PiP diblokir) -- biarkan saja.
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (zoom <= 1 || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.clientX;
    const dy = e.clientY - dragStartRef.current.clientY;
    setPan(clampPan(dragStartRef.current.panX + dx, dragStartRef.current.panY + dy, zoom));
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragStartRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStartRef.current = null;
    setIsDragging(false);
  }

  // Tampilkan overlay offline hanya jika status DB memang OFFLINE DAN stream tidak sedang diputar.
  const showOfflineOverlay = camera.status === "OFFLINE" && !hasVideo;
  const activeQuality = isFullscreen || forceHd ? "main" : "sub";
  const zoomLabel = `${Number.isInteger(zoom) ? zoom : zoom.toFixed(1)}x`;

  return (
    <div
      ref={containerRef}
      className="group relative aspect-video w-full overflow-hidden rounded-lg border border-gray-800 bg-[#11161d] select-none"
    >
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => {
          if (zoom > 1) resetZoom();
        }}
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: "center center",
        }}
        className={`h-full w-full ${isDragging ? "" : "transition-transform duration-100 ease-out"} ${
          zoom > 1 ? (isDragging ? "cursor-grabbing" : "cursor-grab") : ""
        }`}
      >
        {/* Main/sub stream: sub dipakai di grid (hemat bandwidth), main otomatis saat fullscreen atau HD aktif */}
        <HlsPlayer
          ref={videoRef}
          cameraId={camera.id}
          quality={activeQuality}
          className="h-full w-full"
          onHasVideo={onHasVideo}
        />
      </div>

      {showOfflineOverlay && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/80 text-sm text-gray-400">
          Kamera offline
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 bg-gradient-to-b from-black/70 to-transparent p-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-white">{camera.name}</div>
          <div className="truncate text-xs text-gray-300">{camera.location}</div>
        </div>
        <StatusBadge status={camera.status} />
      </div>

      <div className="absolute bottom-2 right-2 flex items-center gap-1.5 opacity-0 transition group-hover:opacity-100">
        <div className="flex items-center overflow-hidden rounded-md bg-black/60 text-white">
          <button
            onClick={() => applyZoom(zoom - ZOOM_STEP)}
            disabled={zoom <= MIN_ZOOM}
            title="Zoom Out"
            className="px-2 py-1 text-xs font-bold hover:bg-black/80 disabled:opacity-40"
          >
            −
          </button>
          {zoom > 1 && (
            <button
              onClick={resetZoom}
              title="Reset Zoom (1x)"
              className="border-x border-white/15 px-1.5 py-1 text-[11px] font-semibold text-blue-300 hover:bg-black/80"
            >
              {zoomLabel}
            </button>
          )}
          <button
            onClick={() => applyZoom(zoom + ZOOM_STEP)}
            disabled={zoom >= MAX_ZOOM}
            title="Zoom In (bisa juga scroll saat Fullscreen atau Ctrl+Scroll)"
            className="px-2 py-1 text-xs font-bold hover:bg-black/80 disabled:opacity-40"
          >
            +
          </button>
        </div>

        <button
          onClick={() => setForceHd((v) => !v)}
          title={activeQuality === "main" ? "Kualitas HD (Main Stream)" : "Kualitas SD (Sub Stream) — klik untuk HD"}
          className={`rounded-md px-2 py-1 text-[11px] font-bold transition ${
            activeQuality === "main"
              ? "bg-blue-600 text-white hover:bg-blue-500"
              : "bg-black/60 text-gray-200 hover:bg-black/80"
          }`}
        >
          HD
        </button>

        {document.pictureInPictureEnabled && (
          <button
            onClick={togglePiP}
            title="Picture-in-Picture"
            className="rounded-md bg-black/60 p-1.5 text-white hover:bg-black/80"
          >
            {isPiP ? (
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                <path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 16H5V5h14zM12 9h6v6h-6z" />
              </svg>
            ) : (
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                <path d="M19 11h-8v6h8zM21 3H3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 16.01H3V4.98h18z" />
              </svg>
            )}
          </button>
        )}

        <button
          onClick={toggleFullscreen}
          title="Fullscreen"
          className="rounded-md bg-black/60 p-1.5 text-white hover:bg-black/80"
        >
          {isFullscreen ? (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
              <path d="M9 9H5V7h2V5h2v4zm6 0V5h2v2h2v2h-4zm-6 6v4H7v-2H5v-2h4zm6 0h4v2h-2v2h-2v-4z" />
            </svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
              <path d="M7 5h4v2H7v4H5V5h2zm10 0h2v6h-2V7h-4V5h4zM7 19H5v-6h2v4h4v2H7zm10 0h-4v-2h4v-4h2v6h-2z" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}
