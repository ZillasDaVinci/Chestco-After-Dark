import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, AlertTriangle, ExternalLink, Eye, Pause, Play, Scan, Upload, Video } from 'lucide-react';

/**
 * PARANORMAL WATCH — COURTHOUSE PROTOTYPE
 *
 * Intentionally NOT routed, imported, or enabled anywhere in the public app.
 * FOX 29's West Chester webcam must NOT be embedded, proxied, recorded, or
 * processed until the rights holder grants the necessary permissions.
 *
 * This component demonstrates the actual browser-side motion-analysis overlay
 * using a visitor-selected LOCAL video file. No uploads or external calls.
 */
const CAMERA = {
  name: 'Historic Chester County Courthouse',
  location: 'West Chester, Pennsylvania',
  owner: 'FOX 29 Philadelphia',
  source: 'https://www.fox29.com/west-chester-webcam',
} as const;

type Detection = { x: number; y: number; width: number; height: number; cells: number };

export function ParanormalWatchCourthousePrototype() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const sampleRef = useRef<HTMLCanvasElement | null>(null);
  const previousRef = useRef<Uint8ClampedArray | null>(null);
  const frameRef = useRef<number | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [sensitivity, setSensitivity] = useState(30);
  const [motion, setMotion] = useState(0);
  const [detections, setDetections] = useState(0);
  const [error, setError] = useState('');

  const reset = useCallback(() => {
    previousRef.current = null;
    setMotion(0);
    setDetections(0);
    const canvas = overlayRef.current;
    canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
  }, []);

  const loadLocalVideo = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      setError('Please select a video file supported by your browser.');
      return;
    }
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setLocalUrl(url);
    setError('');
    setPlaying(false);
    reset();
  };

  useEffect(() => {
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    const overlay = overlayRef.current;
    if (!video || !overlay || !localUrl || !enabled) {
      reset();
      return;
    }
    if (!sampleRef.current) sampleRef.current = document.createElement('canvas');
    const sample = sampleRef.current;
    const w = 160, h = 90, cell = 8;
    sample.width = w;
    sample.height = h;
    const ctx = sample.getContext('2d', { willReadFrequently: true });
    const out = overlay.getContext('2d');
    if (!ctx || !out) {
      setError('Canvas analysis is unavailable on this device.');
      return;
    }
    overlay.width = w;
    overlay.height = h;
    let lastSample = 0;
    let disposed = false;
    const tick = (now: number) => {
      if (disposed) return;
      frameRef.current = requestAnimationFrame(tick);
      if (video.paused || video.readyState < 2 || now - lastSample < 160) return;
      lastSample = now;
      try {
        ctx.drawImage(video, 0, 0, w, h);
        const pixels = ctx.getImageData(0, 0, w, h).data;
        const prev = previousRef.current;
        previousRef.current = new Uint8ClampedArray(pixels);
        out.clearRect(0, 0, w, h);
        if (!prev) return;
        const threshold = 75 - sensitivity * 0.55;
        const cols = w / cell, rows = Math.ceil(h / cell);
        const active = new Set<number>();
        for (let cy = 0; cy < rows; cy++) {
          for (let cx = 0; cx < cols; cx++) {
            let changed = 0, samples = 0;
            for (let y = cy * cell; y < Math.min((cy + 1) * cell, h); y += 2) {
              for (let x = cx * cell; x < (cx + 1) * cell; x += 2) {
                const i = (y * w + x) * 4;
                const diff = (Math.abs(pixels[i] - prev[i]) + Math.abs(pixels[i + 1] - prev[i + 1]) + Math.abs(pixels[i + 2] - prev[i + 2])) / 3;
                if (diff > threshold) changed++;
                samples++;
              }
            }
            if (changed / samples > 0.22) active.add(cy * cols + cx);
          }
        }
        const boxes: Detection[] = [];
        while (active.size) {
          const start = active.values().next().value as number;
          active.delete(start);
          const queue = [start];
          let minX = start % cols, maxX = minX, minY = Math.floor(start / cols), maxY = minY;
          let cells = 0;
          while (queue.length) {
            const index = queue.pop()!;
            cells++;
            const x = index % cols, y = Math.floor(index / cols);
            minX = Math.min(minX, x); maxX = Math.max(maxX, x);
            minY = Math.min(minY, y); maxY = Math.max(maxY, y);
            for (const neighbor of [index - 1, index + 1, index - cols, index + cols]) {
              const nx = neighbor % cols, ny = Math.floor(neighbor / cols);
              if (nx < 0 || nx >= cols || ny < 0 || ny >= rows || Math.abs(nx - x) + Math.abs(ny - y) !== 1) continue;
              if (active.delete(neighbor)) queue.push(neighbor);
            }
          }
          if (cells >= 2) boxes.push({ x: minX * cell, y: minY * cell, width: (maxX - minX + 1) * cell, height: (maxY - minY + 1) * cell, cells });
        }
        const totalCells = boxes.reduce((sum, b) => sum + b.cells, 0);
        setMotion(Math.min(100, Math.round(totalCells / (cols * rows) * 100)));
        setDetections(boxes.length);
        out.strokeStyle = '#4df3b3';
        out.fillStyle = '#4df3b3';
        out.lineWidth = 1;
        out.font = '5px monospace';
        boxes.forEach((b, i) => {
          out.strokeRect(b.x, b.y, b.width, b.height);
          out.fillText('MOTION ' + String(i + 1).padStart(2, '0'), b.x, Math.max(5, b.y - 2));
        });
      } catch {
        setError('Frame analysis failed. Use a local video your browser can decode.');
        setEnabled(false);
      }
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => {
      disposed = true;
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      out.clearRect(0, 0, w, h);
      previousRef.current = null;
    };
  }, [localUrl, enabled, sensitivity, reset]);

  const togglePlayback = async () => {
    const video = videoRef.current;
    if (!video) return;
    if (!video.paused) { video.pause(); return; }
    try { await video.play(); setError(''); }
    catch { setError('Playback was blocked or the file is unsupported.'); }
  };

  return (
    <section className="mx-auto max-w-5xl space-y-5 rounded-2xl border border-emerald-800/40 bg-[#090e11] p-4 text-[#e7f5ef] md:p-7" aria-label="Paranormal Watch prototype">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono uppercase tracking-[0.2em] text-emerald-300">
          <Eye size={18} /> Paranormal Watch <span className="rounded border border-amber-600 px-2 py-1 text-amber-300">Prototype · Not live</span>
        </div>
        <h2 className="text-2xl font-semibold">{CAMERA.name}</h2>
        <p className="text-sm text-slate-400">{CAMERA.location} · Camera operated by {CAMERA.owner}</p>
      </header>

      <div className="rounded-lg border border-amber-700/50 bg-amber-950/30 p-3 text-sm text-amber-100">
        <AlertTriangle className="mr-2 inline" size={16} />
        FOX 29 footage is not connected. Permission for embedding and automated frame analysis has not been confirmed. This prototype processes only a video you select locally; it does not upload or retain it.
      </div>

      <div className="relative aspect-video overflow-hidden rounded-xl border border-emerald-900 bg-black">
        {localUrl ? (
          <>
            <video ref={videoRef} src={localUrl} playsInline muted loop onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} className="h-full w-full object-contain" />
            <canvas ref={overlayRef} className="pointer-events-none absolute inset-0 h-full w-full object-contain" aria-hidden="true" />
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-slate-400">
            <Video size={36} className="text-emerald-400" />
            <span className="font-mono text-sm">CAM 001 · AWAITING FEED AUTHORIZATION</span>
            <span className="max-w-sm px-5 text-xs">Load a local test video to demonstrate real motion detection and tracking boxes.</span>
          </div>
        )}
        <div className="pointer-events-none absolute left-3 top-3 rounded bg-black/70 px-2 py-1 font-mono text-[10px] text-emerald-300">
          {localUrl ? 'LOCAL TEST FOOTAGE' : 'NO LIVE FEED'} · {enabled ? 'MOTION SCAN ON' : 'SCAN OFF'}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-emerald-700 px-3 py-2 text-sm hover:bg-emerald-950">
          <Upload size={16} /> Load local test video
          <input className="sr-only" type="file" accept="video/*" onChange={(e) => loadLocalVideo(e.target.files?.[0])} />
        </label>
        <button type="button" disabled={!localUrl} onClick={togglePlayback} className="inline-flex items-center gap-2 rounded-lg border border-emerald-700 px-3 py-2 text-sm disabled:opacity-40">
          {playing ? <Pause size={16} /> : <Play size={16} />} {playing ? 'Pause' : 'Play'}
        </button>
        <button type="button" onClick={() => setEnabled((v) => !v)} className="inline-flex items-center gap-2 rounded-lg border border-emerald-700 px-3 py-2 text-sm">
          <Scan size={16} /> Tracking {enabled ? 'on' : 'off'}
        </button>
        <a href={CAMERA.source} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm text-emerald-300 underline">
          View original FOX 29 webcam <ExternalLink size={14} />
        </a>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-emerald-900 p-3"><span className="text-xs text-slate-400">Motion coverage</span><p className="font-mono text-xl text-emerald-300">{motion}%</p></div>
        <div className="rounded-lg border border-emerald-900 p-3"><span className="text-xs text-slate-400">Moving regions</span><p className="font-mono text-xl text-emerald-300">{detections}</p></div>
        <div className="rounded-lg border border-emerald-900 p-3"><span className="text-xs text-slate-400">Analysis mode</span><p className="flex items-center gap-2 font-mono text-sm text-emerald-300"><Activity size={16} /> Frame difference</p></div>
      </div>
      <label className="flex items-center gap-3 text-sm">
        Sensitivity
        <input type="range" min="0" max="100" value={sensitivity} onChange={(e) => setSensitivity(Number(e.target.value))} className="flex-1 accent-emerald-400" />
        <span className="w-8 font-mono">{sensitivity}</span>
      </label>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <p className="text-xs leading-relaxed text-slate-400">
        This is ordinary pixel-motion detection, not a scientific ghost detector. Weather, lighting changes, camera shake, compression, vehicles, people, and animals can trigger boxes. No footage is recorded, uploaded, or shared.
      </p>
    </section>
  );
}
