import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Crosshair,
  Eye,
  Info,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  RefreshCw,
  ScanSearch,
  Sparkles,
  Timer,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  DetectedObjectPin,
  HudAlert,
  ProbePoint,
  TacticalTimer,
  VisionFilter,
  VisionSource,
} from '../types/astra';

interface OpticalViewportProps {
  connectionState: 'idle' | 'connecting' | 'connected';
  interactionBusy: boolean;
  isSpeaking: boolean;
  isMicMuted: boolean;
  isAudioMuted: boolean;
  hasMic: boolean;
  micLevel: number;
  visionSource: VisionSource;
  videoStream: MediaStream | null;
  uploadedImage: { dataUrl: string; base64: string; mimeType: string; name: string } | null;
  visionFilter: VisionFilter;
  fps: 0.5 | 1;
  framesSent: number;
  activeAlert: HudAlert | null;
  detectedPins: DetectedObjectPin[];
  probePoint: ProbePoint | null;
  timers: TacticalTimer[];
  isScanning: boolean;
  onFrame: (base64: string, dataUrl?: string) => void;
  onStartCamera: () => void;
  onFlipCamera: () => void;
  onStartScreenShare: () => void;
  onUploadFile: (file: File) => void;
  onClearVision: () => void;
  onToggleMicMute: () => void;
  onToggleAudioMute: () => void;
  onCycleFilter: () => void;
  onSetProbePoint: (point: ProbePoint | null) => void;
  onClearPins: () => void;
  onDismissAlert: () => void;
  onRunDeepScan: (prompt?: string, deepReasoning?: boolean) => void;
}

const FILTER_CLASSES: Record<VisionFilter, string> = {
  natural: 'vision-natural',
  contrast: 'vision-contrast',
  monochrome: 'vision-monochrome',
  night: 'vision-night',
};

const FILTER_LABELS: Record<VisionFilter, string> = {
  natural: 'Natural',
  contrast: 'High Contrast',
  monochrome: 'Monochrome',
  night: 'Night Boost',
};

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const OpticalViewport: React.FC<OpticalViewportProps> = ({
  connectionState,
  interactionBusy,
  isSpeaking,
  isMicMuted,
  isAudioMuted,
  hasMic,
  micLevel,
  visionSource,
  videoStream,
  uploadedImage,
  visionFilter,
  fps,
  framesSent,
  activeAlert,
  detectedPins,
  probePoint,
  timers,
  isScanning,
  onFrame,
  onStartCamera,
  onFlipCamera,
  onStartScreenShare,
  onUploadFile,
  onClearVision,
  onToggleMicMute,
  onToggleAudioMute,
  onCycleFilter,
  onSetProbePoint,
  onClearPins,
  onDismissAlert,
  onRunDeepScan,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Attach live camera/screen MediaStream to <video>
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    if (videoStream && (visionSource === 'camera' || visionSource === 'screen')) {
      videoEl.srcObject = videoStream;
      videoEl.play().catch(() => {});
    } else {
      videoEl.srcObject = null;
    }
  }, [videoStream, visionSource]);

  // Capture & emit video frames at <= 1 FPS
  useEffect(() => {
    if (!videoStream || (visionSource !== 'camera' && visionSource !== 'screen')) return;

    const capture = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2 || video.videoWidth === 0) return;

      const targetW = 768;
      const aspect = video.videoHeight / video.videoWidth;
      const targetH = Math.max(240, Math.round(targetW * aspect));
      canvas.width = targetW;
      canvas.height = targetH;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, targetW, targetH);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
      const base64 = dataUrl.split(',')[1];
      if (base64) {
        onFrame(base64, dataUrl);
      }
    };

    // Grab an immediate initial frame once ready, then obey interval
    const initialTimer = window.setTimeout(capture, 400);
    const intervalMs = Math.round(1000 / fps);
    const interval = window.setInterval(capture, intervalMs);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [videoStream, visionSource, fps, onFrame]);

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (visionSource === 'none') return;
    // Don't drop probe when clicking buttons or pins
    if ((e.target as HTMLElement).closest('button')) return;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.max(2, Math.min(98, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(2, Math.min(98, ((e.clientY - rect.top) / rect.height) * 100));
    onSetProbePoint({ x, y });
    setSelectedPinId(null);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onUploadFile(file);
    }
  };

  const activeTimers = timers.filter((t) => t.status === 'running' || t.status === 'paused');
  const hasVisualFeed = visionSource !== 'none';

  return (
    <section className="relative flex-1 flex flex-col bg-[#07090E] overflow-hidden select-none">
      {/* Main Optical Stage */}
      <div
        ref={stageRef}
        onClick={handleStageClick}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`relative flex-1 flex items-center justify-center overflow-hidden bg-[#05070B] ${
          hasVisualFeed ? 'cursor-crosshair' : 'cursor-default'
        }`}
      >
        {/* Subtle optical grid hairlines */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(148,163,184,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.08) 1px, transparent 1px)',
            backgroundSize: '64px 64px',
          }}
        />

        {/* Video Stream Layer */}
        {(visionSource === 'camera' || visionSource === 'screen') && (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-contain transition-[filter] duration-200 ${FILTER_CLASSES[visionFilter]}`}
          />
        )}

        {/* Uploaded Image Layer */}
        {visionSource === 'image' && uploadedImage && (
          <img
            src={uploadedImage.dataUrl}
            alt={uploadedImage.name}
            referrerPolicy="no-referrer"
            className={`w-full h-full object-contain transition-[filter] duration-200 ${FILTER_CLASSES[visionFilter]}`}
          />
        )}

        {/* Hidden Frame Capture Canvas */}
        <canvas ref={canvasRef} className="hidden" />

        {/* Empty Sensor Stage */}
        {!hasVisualFeed && (
          <div className="relative z-10 max-w-lg mx-auto px-8 py-10 text-center">
            <div className="w-12 h-12 mx-auto mb-5 rounded-xl border border-slate-800 bg-[#0D1119] flex items-center justify-center text-cyan-400">
              <Eye size={22} />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-100 [text-wrap:balance]">
              Optical sensor standby
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-400">
              Connect a live camera, share your screen for workspace debugging, or drop a photo here
              for proactive spatial guidance.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onStartCamera}
                className="px-4 py-2.5 rounded-lg bg-cyan-500 text-slate-950 font-medium text-sm hover:bg-cyan-400 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Camera size={16} />
                Enable Camera
              </button>
              <button
                type="button"
                onClick={onStartScreenShare}
                className="px-4 py-2.5 rounded-lg border border-slate-700 bg-[#0D1119] text-slate-200 font-medium text-sm hover:border-slate-500 hover:bg-slate-900 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Monitor size={16} />
                Share Screen
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2.5 rounded-lg border border-slate-700 bg-[#0D1119] text-slate-200 font-medium text-sm hover:border-slate-500 hover:bg-slate-900 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Upload size={16} />
                Upload Image
              </button>
            </div>
          </div>
        )}

        {/* Drag-and-Drop Overlay */}
        {isDragging && (
          <div className="absolute inset-4 z-30 rounded-xl border border-dashed border-cyan-400 bg-cyan-950/30 flex items-center justify-center pointer-events-none">
            <div className="text-sm font-medium text-cyan-200">
              Drop image to inspect with Astra Vision
            </div>
          </div>
        )}

        {/* Calibrated Center Reticle (Subtle Optical Frame when active) */}
        {hasVisualFeed && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="relative w-44 h-44 opacity-45">
              <div className="absolute top-0 left-0 w-3.5 h-3.5 border-t border-l border-cyan-400" />
              <div className="absolute top-0 right-0 w-3.5 h-3.5 border-t border-r border-cyan-400" />
              <div className="absolute bottom-0 left-0 w-3.5 h-3.5 border-b border-l border-cyan-400" />
              <div className="absolute bottom-0 right-0 w-3.5 h-3.5 border-b border-r border-cyan-400" />
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-1.5 h-1.5 border border-cyan-400/70 rounded-full" />
              </div>
            </div>
          </div>
        )}

        {/* User-Placed Crosshair Target Probe */}
        {hasVisualFeed && probePoint && (
          <div
            style={{ left: `${probePoint.x}%`, top: `${probePoint.y}%` }}
            className="absolute z-20 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          >
            <div className="relative flex items-center justify-center">
              <div className="w-10 h-10 rounded-full border border-cyan-400/90 flex items-center justify-center bg-cyan-500/10">
                <Crosshair size={16} className="text-cyan-300" />
              </div>
              <div className="absolute left-12 top-1/2 -translate-y-1/2 whitespace-nowrap px-2 py-1 rounded bg-[#07090E]/90 border border-cyan-500/40 text-[11px] font-mono tabular-nums text-cyan-200">
                Target X {Math.round(probePoint.x)}% · Y {Math.round(probePoint.y)}%
              </div>
            </div>
          </div>
        )}

        {/* Detected Spatial Object Pins from Deep Scan */}
        {hasVisualFeed &&
          detectedPins.map((pin) => {
            const isSelected = selectedPinId === pin.id;
            const statusColor =
              pin.status === 'critical'
                ? 'border-rose-500 text-rose-300 bg-[#07090E]/92'
                : pin.status === 'attention'
                ? 'border-amber-500 text-amber-300 bg-[#07090E]/92'
                : 'border-cyan-500 text-cyan-200 bg-[#07090E]/92';
            const glyph =
              pin.status === 'critical' ? '✖' : pin.status === 'attention' ? '▲' : '●';

            return (
              <div
                key={pin.id}
                style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                className="absolute z-20 -translate-x-1/2 -translate-y-1/2"
              >
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    setSelectedPinId(isSelected ? null : pin.id);
                  }}
                  className={`px-2 py-1 rounded-md border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shadow-sm transition-transform hover:scale-105 cursor-pointer ${statusColor}`}
                >
                  <span aria-hidden="true" className="text-[10px]">
                    {glyph}
                  </span>
                  <span>{pin.label}</span>
                </button>
                {isSelected && pin.action && (
                  <div className="mt-1.5 w-56 p-2.5 rounded-lg bg-[#0D1119]/95 border border-slate-700 text-xs text-slate-200 leading-relaxed shadow-lg">
                    <div className="text-[11px] font-mono text-slate-400 mb-1">
                      Action · {pin.status}
                    </div>
                    {pin.action}
                  </div>
                )}
              </div>
            );
          })}

        {/* Top Optical Readout Strip (Real state only) */}
        <div className="pointer-events-none absolute top-4 left-4 right-4 z-20 flex items-start justify-between gap-4">
          <div className="pointer-events-auto flex flex-wrap items-center gap-3 px-3 py-1.5 rounded-lg bg-[#07090E]/85 border border-slate-800/90 text-xs text-slate-300">
            <span className="flex items-center gap-1.5 font-medium">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  connectionState === 'connected'
                    ? 'bg-emerald-400'
                    : connectionState === 'connecting'
                    ? 'bg-amber-400'
                    : 'bg-slate-500'
                }`}
              />
              {connectionState === 'connected'
                ? isSpeaking
                  ? 'Astra speaking'
                  : interactionBusy
                  ? 'Reasoning'
                  : 'Live link active'
                : connectionState === 'connecting'
                ? 'Connecting'
                : 'Standby'}
            </span>
            <span className="text-slate-600" aria-hidden="true">
              /
            </span>
            <span className="font-mono tabular-nums text-slate-400">
              {visionSource === 'none'
                ? 'No visual source'
                : visionSource === 'image'
                ? 'Static frame'
                : `${visionSource === 'camera' ? 'Camera' : 'Screen'} · ${fps} FPS`}
            </span>
            {framesSent > 0 && connectionState === 'connected' && (
              <>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono tabular-nums text-slate-400">
                  {framesSent} frames
                </span>
              </>
            )}
            {probePoint && (
              <>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => onSetProbePoint(null)}
                  className="text-cyan-400 hover:text-cyan-300 underline underline-offset-2 cursor-pointer"
                >
                  Clear target
                </button>
              </>
            )}
            {detectedPins.length > 0 && (
              <>
                <span className="text-slate-600" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={onClearPins}
                  className="text-slate-400 hover:text-slate-200 underline underline-offset-2 cursor-pointer"
                >
                  Clear {detectedPins.length} pins
                </button>
              </>
            )}
          </div>

          {/* Active Countdown Timers Readout */}
          {activeTimers.length > 0 && (
            <div className="pointer-events-auto flex flex-col gap-1.5 items-end">
              {activeTimers.slice(0, 3).map((timer) => (
                <div
                  key={timer.id}
                  className="px-3 py-1.5 rounded-lg bg-[#07090E]/90 border border-amber-500/40 flex items-center gap-2 text-xs"
                >
                  <Timer size={14} className="text-amber-400 shrink-0" />
                  <span className="text-slate-200 max-w-36 truncate">{timer.label}</span>
                  <span className="font-mono tabular-nums font-semibold text-amber-300">
                    {formatClock(timer.remainingSeconds)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Floating [HUD] Alert Banner (No border-l-4; crisp full hairline + explicit icon & text severity) */}
        {activeAlert && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-full max-w-xl px-4">
            <div
              className={`rounded-lg px-4 py-3 border bg-[#0B1018]/95 shadow-lg flex items-start gap-3 ${
                activeAlert.severity === 'critical'
                  ? 'border-rose-500/70'
                  : activeAlert.severity === 'advisory'
                  ? 'border-amber-500/60'
                  : 'border-cyan-500/50'
              }`}
            >
              <div
                className={`mt-0.5 shrink-0 ${
                  activeAlert.severity === 'critical'
                    ? 'text-rose-400'
                    : activeAlert.severity === 'advisory'
                    ? 'text-amber-400'
                    : 'text-cyan-400'
                }`}
              >
                {activeAlert.severity === 'info' ? (
                  <Info size={18} />
                ) : (
                  <AlertTriangle size={18} />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 text-xs">
                  <span
                    className={`font-mono font-semibold ${
                      activeAlert.severity === 'critical'
                        ? 'text-rose-300'
                        : activeAlert.severity === 'advisory'
                        ? 'text-amber-300'
                        : 'text-cyan-300'
                    }`}
                  >
                    [HUD] {activeAlert.severity === 'critical' ? 'Critical' : activeAlert.severity === 'advisory' ? 'Advisory' : 'Notice'}
                  </span>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-semibold text-slate-100 truncate">
                    {activeAlert.title}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-200 leading-snug">
                  {activeAlert.directive}
                </p>
              </div>
              <button
                type="button"
                onClick={onDismissAlert}
                aria-label="Dismiss alert"
                className="p-1 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
          </div>
        )}

        {/* Scanning Overlay Indicator */}
        {isScanning && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#07090E]/40">
            <div className="px-4 py-2.5 rounded-lg bg-[#0D1119] border border-cyan-500/50 flex items-center gap-2.5 text-sm text-cyan-200">
              <Loader2 size={16} className="animate-spin text-cyan-400" />
              Running deep spatial inspection…
            </div>
          </div>
        )}
      </div>

      {/* Bottom Sensor Control Dock */}
      <div className="border-t border-slate-800/90 bg-[#0B0F17] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Left: Audio & Real-Time Mic RMS Level */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMicMute}
            disabled={!hasMic && connectionState !== 'connected'}
            title={isMicMuted ? 'Unmute microphone' : 'Mute microphone'}
            className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              isMicMuted
                ? 'border-rose-500/50 bg-rose-950/30 text-rose-300'
                : 'border-slate-800 bg-[#111723] text-slate-200 hover:border-slate-700'
            }`}
          >
            {isMicMuted ? <MicOff size={15} /> : <Mic size={15} className="text-cyan-400" />}
            <span>{isMicMuted ? 'Mic Muted' : 'Mic On'}</span>
          </button>

          {/* Real Web Audio RMS Meter (10 calibrated segments driven by actual micLevel) */}
          <div
            aria-label="Live microphone input level"
            className="hidden sm:flex items-center gap-0.5 px-2 py-2 rounded-lg border border-slate-800/80 bg-[#07090E]"
          >
            {Array.from({ length: 10 }).map((_, idx) => {
              const threshold = (idx + 1) / 10;
              const active = !isMicMuted && micLevel >= threshold * 0.7;
              return (
                <div
                  key={idx}
                  className={`w-1 h-3.5 rounded-xs transition-colors duration-75 ${
                    active
                      ? idx >= 8
                        ? 'bg-amber-400'
                        : 'bg-cyan-400'
                      : 'bg-slate-800'
                  }`}
                />
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleAudioMute}
            title={isAudioMuted ? 'Unmute Astra voice' : 'Mute Astra voice'}
            className={`p-2 rounded-lg border transition-colors cursor-pointer ${
              isAudioMuted
                ? 'border-amber-500/50 bg-amber-950/30 text-amber-300'
                : 'border-slate-800 bg-[#111723] text-slate-300 hover:border-slate-700 hover:text-slate-100'
            }`}
          >
            {isAudioMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>

        {/* Center: Visual Sensor Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onStartCamera}
            className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              visionSource === 'camera'
                ? 'border-cyan-500/60 bg-cyan-950/30 text-cyan-200'
                : 'border-slate-800 bg-[#111723] text-slate-300 hover:border-slate-700'
            }`}
          >
            <Camera size={14} />
            Camera
          </button>

          {visionSource === 'camera' && (
            <button
              type="button"
              onClick={onFlipCamera}
              title="Switch front/rear camera"
              className="p-2 rounded-lg border border-slate-800 bg-[#111723] text-slate-300 hover:border-slate-700 hover:text-slate-100 transition-colors cursor-pointer"
            >
              <RefreshCw size={14} />
            </button>
          )}

          <button
            type="button"
            onClick={onStartScreenShare}
            className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              visionSource === 'screen'
                ? 'border-cyan-500/60 bg-cyan-950/30 text-cyan-200'
                : 'border-slate-800 bg-[#111723] text-slate-300 hover:border-slate-700'
            }`}
          >
            <Monitor size={14} />
            Screen
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              visionSource === 'image'
                ? 'border-cyan-500/60 bg-cyan-950/30 text-cyan-200'
                : 'border-slate-800 bg-[#111723] text-slate-300 hover:border-slate-700'
            }`}
          >
            <Upload size={14} />
            Photo
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadFile(file);
              e.target.value = '';
            }}
          />

          {hasVisualFeed && (
            <>
              <button
                type="button"
                onClick={onCycleFilter}
                className="px-3 py-2 rounded-lg border border-slate-800 bg-[#111723] text-xs font-medium text-slate-300 hover:border-slate-700 transition-colors whitespace-nowrap cursor-pointer"
              >
                Filter: {FILTER_LABELS[visionFilter]}
              </button>
              <button
                type="button"
                onClick={onClearVision}
                title="Stop visual source"
                className="p-2 rounded-lg border border-slate-800 bg-[#111723] text-slate-400 hover:text-rose-300 hover:border-rose-500/40 transition-colors cursor-pointer"
              >
                <X size={14} />
              </button>
            </>
          )}
        </div>

        {/* Right: Deep Tactical Scan Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onRunDeepScan('', false)}
            disabled={!hasVisualFeed || isScanning}
            className="px-3.5 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-xs hover:bg-cyan-400 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isScanning ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <ScanSearch size={14} />
            )}
            Deep Scan
          </button>
          <button
            type="button"
            onClick={() => onRunDeepScan('Perform thorough deep reasoning inspection and root-cause analysis.', true)}
            disabled={!hasVisualFeed || isScanning}
            title="High-reasoning deep inspection"
            className="px-3 py-2 rounded-lg border border-slate-700 bg-[#111723] text-slate-200 font-medium text-xs hover:border-cyan-500/50 hover:text-cyan-200 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Sparkles size={14} />
            Deep Analysis
          </button>
        </div>
      </div>
    </section>
  );
};
