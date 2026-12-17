import { useState, useEffect, useRef, useCallback } from 'react';
import {
  DEFAULT_VOICES,
  DeepScanResult,
  DetectedObjectPin,
  FeedEntry,
  HudAlert,
  MissionMode,
  ProbePoint,
  SpatialMemoryItem,
  TacticalChecklist,
  TacticalTimer,
  ThinkingDepth,
  VisionFilter,
  VisionSource,
  VoiceOption,
} from '../types/astra';
import { MicCapturer, PcmAudioPlayer } from '../utils/audio';

const STORAGE_MEMORY_KEY = 'astra_spatial_memory_v2';
const STORAGE_CHECKLIST_KEY = 'astra_checklists_v2';

function loadStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useAstra() {
  // Connection & Live State
  const [connectionState, setConnectionState] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const [interactionBusy, setInteractionBusy] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [hasMic, setHasMic] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Vision Source State
  const [visionSource, setVisionSource] = useState<VisionSource>('none');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [videoStream, setVideoStream] = useState<MediaStream | null>(null);
  const [uploadedImage, setUploadedImage] = useState<{ dataUrl: string; base64: string; mimeType: string; name: string } | null>(null);
  const [visionFilter, setVisionFilter] = useState<VisionFilter>('natural');
  const [fps, setFps] = useState<0.5 | 1>(1);
  const [framesSent, setFramesSent] = useState(0);

  // Co-pilot Settings
  const [missionMode, setMissionMode] = useState<MissionMode>('general');
  const [thinkingDepth, setThinkingDepth] = useState<ThinkingDepth>('low');
  const [proactiveVision, setProactiveVision] = useState(true);
  const [voiceName, setVoiceName] = useState('Zephyr');
  const [availableVoices, setAvailableVoices] = useState<VoiceOption[]>(DEFAULT_VOICES);
  const [webGroundingEnabled, setWebGroundingEnabled] = useState(true);

  // Intelligence & Tactical Overlays
  const [feed, setFeed] = useState<FeedEntry[]>([
    {
      id: 'welcome-entry',
      role: 'system',
      text: 'Astra Optical Co-pilot ready. Start a Live Session for real-time voice + vision, share your screen, or upload an image for a Deep Tactical Scan.',
      timestamp: Date.now(),
    },
  ]);
  const [activeAlert, setActiveAlert] = useState<HudAlert | null>(null);
  const [detectedPins, setDetectedPins] = useState<DetectedObjectPin[]>([]);
  const [probePoint, setProbePoint] = useState<ProbePoint | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isSendingCommand, setIsSendingCommand] = useState(false);

  // Spatial Memory, Checklists & Timers
  const [spatialMemory, setSpatialMemory] = useState<SpatialMemoryItem[]>(() =>
    loadStored<SpatialMemoryItem[]>(STORAGE_MEMORY_KEY, [])
  );
  const [checklists, setChecklists] = useState<TacticalChecklist[]>(() =>
    loadStored<TacticalChecklist[]>(STORAGE_CHECKLIST_KEY, [])
  );
  const [timers, setTimers] = useState<TacticalTimer[]>([]);

  // Refs for stable callbacks
  const wsRef = useRef<WebSocket | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const micCapturerRef = useRef<MicCapturer | null>(null);
  const audioPlayerRef = useRef<PcmAudioPlayer | null>(null);
  const latestFrameRef = useRef<{ base64: string; mimeType: string; dataUrl?: string } | null>(null);
  const activeOutputIdRef = useRef<string | null>(null);
  const activeInputIdRef = useRef<string | null>(null);
  const spatialMemoryRef = useRef(spatialMemory);
  spatialMemoryRef.current = spatialMemory;

  // Persist memory & checklists
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_MEMORY_KEY, JSON.stringify(spatialMemory.slice(0, 60)));
    } catch {
      // storage quota
    }
  }, [spatialMemory]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CHECKLIST_KEY, JSON.stringify(checklists.slice(0, 20)));
    } catch {
      // storage quota
    }
  }, [checklists]);

  // Fetch available preset voices
  useEffect(() => {
    fetch('/api/voices')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.voices && Array.isArray(data.voices) && data.voices.length > 0) {
          setAvailableVoices(data.voices);
        }
      })
      .catch(() => {});
  }, []);

  // Initialize audio player
  useEffect(() => {
    const player = new PcmAudioPlayer((speaking) => setIsSpeaking(speaking));
    audioPlayerRef.current = player;
    return () => {
      player.close();
      audioPlayerRef.current = null;
    };
  }, []);

  // Countdown timer ticker
  useEffect(() => {
    const hasRunning = timers.some((t) => t.status === 'running');
    if (!hasRunning) return;

    const id = window.setInterval(() => {
      setTimers((prev) =>
        prev.map((timer) => {
          if (timer.status !== 'running') return timer;
          const next = timer.remainingSeconds - 1;
          if (next <= 0) {
            audioPlayerRef.current?.playCueTone('timer');
            setActiveAlert({
              id: `timer-done-${timer.id}`,
              severity: 'advisory',
              title: 'Timer Complete',
              directive: `${timer.label} finished. Take action now.`,
              timestamp: Date.now(),
            });
            return { ...timer, remainingSeconds: 0, status: 'completed' };
          }
          return { ...timer, remainingSeconds: next };
        })
      );
    }, 1000);

    return () => clearInterval(id);
  }, [timers]);

  const buildMemorySummary = useCallback((items: SpatialMemoryItem[]) => {
    if (items.length === 0) return '';
    return items
      .slice(0, 12)
      .map((m) => `- ${m.item} (${m.location}): ${m.observation}`)
      .join('\n');
  }, []);

  const appendFeed = useCallback((entry: Omit<FeedEntry, 'id' | 'timestamp'>) => {
    setFeed((prev) => [
      ...prev.slice(-80),
      {
        ...entry,
        id: `feed-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: Date.now(),
      },
    ]);
  }, []);

  const stopVideoTracks = useCallback(() => {
    if (videoStreamRef.current) {
      videoStreamRef.current.getTracks().forEach((t) => t.stop());
      videoStreamRef.current = null;
    }
    setVideoStream(null);
  }, []);

  const stopAudioCapture = useCallback(() => {
    micCapturerRef.current?.stop();
    micCapturerRef.current = null;
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach((t) => t.stop());
      audioStreamRef.current = null;
    }
    setHasMic(false);
    setMicLevel(0);
  }, []);

  const acquireCameraStream = useCallback(async (preferredFacing: 'environment' | 'user') => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera API unavailable in this browser context.');
    }
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: preferredFacing },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
    } catch {
      // Fallback to any available camera (solves desktop "object cannot be found")
      return await navigator.mediaDevices.getUserMedia({ video: true });
    }
  }, []);

  const startCamera = useCallback(
    async (nextFacing?: 'environment' | 'user') => {
      const targetFacing = nextFacing ?? facingMode;
      setErrorBanner(null);
      try {
        stopVideoTracks();
        const stream = await acquireCameraStream(targetFacing);
        videoStreamRef.current = stream;
        setVideoStream(stream);
        setUploadedImage(null);
        setVisionSource('camera');
        setFacingMode(targetFacing);
        setDetectedPins([]);
      } catch (err: any) {
        setErrorBanner(
          err?.message || 'Camera access unavailable. You can share your screen or upload an image instead.'
        );
      }
    },
    [acquireCameraStream, facingMode, stopVideoTracks]
  );

  const flipCamera = useCallback(async () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    await startCamera(next);
  }, [facingMode, startCamera]);

  const startScreenShare = useCallback(async () => {
    setErrorBanner(null);
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setErrorBanner('Screen sharing is not supported in this browser.');
      return;
    }
    try {
      stopVideoTracks();
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 5, max: 10 } },
        audio: false,
      });
      const [track] = stream.getVideoTracks();
      if (track) {
        track.onended = () => {
          setVideoStream(null);
          videoStreamRef.current = null;
          setVisionSource('none');
        };
      }
      videoStreamRef.current = stream;
      setVideoStream(stream);
      setUploadedImage(null);
      setVisionSource('screen');
      setDetectedPins([]);
      setProbePoint(null);
    } catch (err: any) {
      if (err?.name !== 'AbortError' && err?.name !== 'NotAllowedError') {
        setErrorBanner(err?.message || 'Unable to start screen share.');
      }
    }
  }, [stopVideoTracks]);

  const loadImageFile = useCallback(
    (file: File) => {
      setErrorBanner(null);
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (!match) {
          setErrorBanner('Unsupported image file format.');
          return;
        }
        stopVideoTracks();
        const mimeType = match[1];
        const base64 = match[2];
        setUploadedImage({ dataUrl, base64, mimeType, name: file.name });
        latestFrameRef.current = { base64, mimeType, dataUrl };
        setVisionSource('image');
        setDetectedPins([]);
        setProbePoint(null);

        // If Live session is active, push the uploaded image right into the live visual stream!
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'video', data: base64 }));
          setFramesSent((n) => n + 1);
          appendFeed({
            role: 'system',
            text: `Loaded "${file.name}" into Astra's live vision feed.`,
            snapshot: dataUrl,
          });
        }
      };
      reader.readAsDataURL(file);
    },
    [appendFeed, stopVideoTracks]
  );

  const clearVisionSource = useCallback(() => {
    stopVideoTracks();
    setUploadedImage(null);
    latestFrameRef.current = null;
    setVisionSource('none');
    setDetectedPins([]);
    setProbePoint(null);
  }, [stopVideoTracks]);

  const disconnect = useCallback(() => {
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'disconnect' }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    stopAudioCapture();
    audioPlayerRef.current?.interrupt();
    setConnectionState('idle');
    setInteractionBusy(false);
    activeOutputIdRef.current = null;
    activeInputIdRef.current = null;
  }, [stopAudioCapture]);

  // Connect to Gemini 4 Live via Server WebSocket Bridge
  const connect = useCallback(async () => {
    if (connectionState !== 'idle') return;
    setErrorBanner(null);
    setConnectionState('connecting');

    // Unlock playback audio context immediately inside user gesture
    await audioPlayerRef.current?.ensureContext();

    // Request mic immediately on user gesture (graceful fallback if unavailable)
    let micStream: MediaStream | null = null;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      audioStreamRef.current = micStream;
      setHasMic(true);
    } catch (micErr: any) {
      setHasMic(false);
      setErrorBanner(
        `Microphone unavailable (${micErr?.message || 'permission denied'}). Connected in text + vision mode.`
      );
    }

    // Start camera if no vision source is active yet (graceful fallback if no webcam)
    if (visionSource === 'none') {
      try {
        const camStream = await acquireCameraStream(facingMode);
        videoStreamRef.current = camStream;
        setVideoStream(camStream);
        setVisionSource('camera');
      } catch {
        // Fine — user can use voice-only, screen share, or uploaded image
      }
    }

    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${wsProtocol}//${window.location.host}/ws/live`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'init',
          mode: missionMode,
          voiceName,
          thinkingLevel: thinkingDepth,
          proactiveVision,
          memorySummary: buildMemorySummary(spatialMemoryRef.current),
        })
      );
    };

    ws.onmessage = async (event) => {
      try {
        const msg = JSON.parse(event.data);

        if (msg.type === 'ready') {
          setConnectionState('connected');
          appendFeed({
            role: 'system',
            text: `Live link established (${voiceName} voice · ${proactiveVision ? 'Proactive Vision on' : 'On-demand vision'}).`,
          });

          // Start 16kHz mic capture if stream available
          if (micStream) {
            const capturer = new MicCapturer();
            capturer.setMuted(isMicMuted);
            micCapturerRef.current = capturer;
            await capturer.start(
              micStream,
              (base64) => {
                if (wsRef.current?.readyState === WebSocket.OPEN) {
                  wsRef.current.send(JSON.stringify({ type: 'audio', data: base64 }));
                }
              },
              (level) => setMicLevel(level)
            );
          }

          // If a static photo is loaded, immediately send it to the live model
          if (latestFrameRef.current?.base64) {
            ws.send(JSON.stringify({ type: 'video', data: latestFrameRef.current.base64 }));
            setFramesSent((n) => n + 1);
          }
        } else if (msg.type === 'audio' && msg.data) {
          audioPlayerRef.current?.enqueuePcm24kBase64(msg.data);
        } else if (msg.type === 'interrupted') {
          audioPlayerRef.current?.interrupt();
          activeOutputIdRef.current = null;
        } else if (msg.type === 'interaction_status') {
          setInteractionBusy(msg.status === 'in_progress');
        } else if (msg.type === 'input_transcript' && msg.text) {
          activeOutputIdRef.current = null;
          setFeed((prev) => {
            if (activeInputIdRef.current) {
              return prev.map((item) =>
                item.id === activeInputIdRef.current
                  ? { ...item, text: item.text + msg.text }
                  : item
              );
            }
            const id = `user-${Date.now()}`;
            activeInputIdRef.current = id;
            return [
              ...prev.slice(-80),
              { id, role: 'user', text: msg.text, timestamp: Date.now(), isStreaming: true },
            ];
          });
        } else if (msg.type === 'output_transcript' && msg.text) {
          activeInputIdRef.current = null;
          setFeed((prev) => {
            if (activeOutputIdRef.current) {
              return prev.map((item) =>
                item.id === activeOutputIdRef.current
                  ? { ...item, text: item.text + msg.text }
                  : item
              );
            }
            const id = `astra-${Date.now()}`;
            activeOutputIdRef.current = id;
            return [
              ...prev.slice(-80),
              { id, role: 'astra', text: msg.text, timestamp: Date.now(), isStreaming: true },
            ];
          });
        } else if (msg.type === 'turn_complete') {
          const finishedOut = activeOutputIdRef.current;
          const finishedIn = activeInputIdRef.current;
          activeOutputIdRef.current = null;
          activeInputIdRef.current = null;
          setFeed((prev) =>
            prev.map((item) =>
              item.id === finishedOut || item.id === finishedIn
                ? { ...item, isStreaming: false }
                : item
            )
          );
        } else if (msg.type === 'tool_event') {
          if (msg.name === 'log_spatial_memory' && msg.data) {
            const newItem: SpatialMemoryItem = {
              id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              item: msg.data.item,
              location: msg.data.location,
              observation: msg.data.observation,
              urgency: msg.data.urgency || 'info',
              timestamp: Date.now(),
              thumbnail: latestFrameRef.current?.dataUrl,
            };
            setSpatialMemory((prev) => [newItem, ...prev.slice(0, 59)]);
            appendFeed({
              role: 'tool',
              toolName: 'Spatial Memory',
              text: `Logged "${newItem.item}" (${newItem.location}): ${newItem.observation}`,
              severity: newItem.urgency,
            });
          } else if (msg.name === 'trigger_hud_alert' && msg.data) {
            const alert: HudAlert = {
              id: `alert-${Date.now()}`,
              severity: msg.data.severity || 'advisory',
              title: msg.data.title || 'HUD Alert',
              directive: msg.data.directive || '',
              timestamp: Date.now(),
            };
            setActiveAlert(alert);
            audioPlayerRef.current?.playCueTone('alert');
            appendFeed({
              role: 'tool',
              toolName: 'HUD Alert',
              text: `[HUD] ${alert.title}: ${alert.directive}`,
              severity: alert.severity,
            });
          } else if (msg.name === 'create_tactical_checklist' && msg.data) {
            const checklist: TacticalChecklist = {
              id: `chk-${Date.now()}`,
              title: msg.data.title || 'Tactical Steps',
              steps: (msg.data.steps || []).map((stepText: string, i: number) => ({
                id: `step-${Date.now()}-${i}`,
                text: stepText,
                done: false,
              })),
              createdAt: Date.now(),
            };
            setChecklists((prev) => [checklist, ...prev]);
            appendFeed({
              role: 'tool',
              toolName: 'Checklist',
              text: `Created "${checklist.title}" (${checklist.steps.length} steps).`,
              directives: msg.data.steps,
            });
          } else if (msg.name === 'set_tactical_timer' && msg.data) {
            const secs = Number(msg.data.seconds) || 60;
            const timer: TacticalTimer = {
              id: `tmr-${Date.now()}`,
              label: msg.data.label || 'Timer',
              totalSeconds: secs,
              remainingSeconds: secs,
              status: 'running',
              createdAt: Date.now(),
            };
            setTimers((prev) => [timer, ...prev]);
            appendFeed({
              role: 'tool',
              toolName: 'Timer',
              text: `Started countdown: ${timer.label} (${Math.floor(secs / 60)}m ${secs % 60}s).`,
            });
          } else if (msg.name === 'web_grounding_started' && msg.data) {
            appendFeed({
              role: 'tool',
              toolName: 'Web Lookup',
              text: `Searching live web for "${msg.data.query}"…`,
            });
          } else if (msg.name === 'web_grounding_result' && msg.data) {
            appendFeed({
              role: 'tool',
              toolName: 'Web Grounding',
              text: msg.data.answer || 'Search completed.',
              sources: msg.data.sources || [],
            });
          }
        } else if (msg.type === 'context_updated') {
          appendFeed({
            role: 'system',
            text: `Switched live context to ${msg.mode} mode without dropping stream.`,
          });
        } else if (msg.type === 'error') {
          setErrorBanner(msg.message || 'Live session error.');
          appendFeed({ role: 'system', text: `Error: ${msg.message || 'Live session error.'}` });
        } else if (msg.type === 'closed') {
          setConnectionState('idle');
          stopAudioCapture();
          setInteractionBusy(false);
        }
      } catch (err) {
        console.error('Failed to handle WS event:', err);
      }
    };

    ws.onerror = () => {
      setErrorBanner('WebSocket connection to Astra server failed.');
      setConnectionState('idle');
      stopAudioCapture();
    };

    ws.onclose = () => {
      setConnectionState('idle');
      stopAudioCapture();
      setInteractionBusy(false);
      wsRef.current = null;
    };
  }, [
    acquireCameraStream,
    appendFeed,
    buildMemorySummary,
    connectionState,
    facingMode,
    isMicMuted,
    missionMode,
    proactiveVision,
    stopAudioCapture,
    thinkingDepth,
    visionSource,
    voiceName,
  ]);

  // Mid-session context update when missionMode changes while connected
  const changeMissionMode = useCallback(
    (nextMode: MissionMode) => {
      setMissionMode(nextMode);
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'context_update',
            mode: nextMode,
            memorySummary: buildMemorySummary(spatialMemoryRef.current),
          })
        );
      }
    },
    [buildMemorySummary]
  );

  // Sync mute toggles
  const toggleMicMute = useCallback(() => {
    setIsMicMuted((prev) => {
      const next = !prev;
      micCapturerRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const toggleAudioMute = useCallback(() => {
    setIsAudioMuted((prev) => {
      const next = !prev;
      audioPlayerRef.current?.setMuted(next);
      return next;
    });
  }, []);

  // Video frame sender invoked by OpticalViewport at <= 1 FPS
  const handleVideoFrame = useCallback((base64: string, dataUrl?: string) => {
    latestFrameRef.current = { base64, mimeType: 'image/jpeg', dataUrl };
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'video', data: base64 }));
      setFramesSent((n) => n + 1);
    }
  }, []);

  // Deep Tactical Vision Scan (uses server-side gemini-4-hydrogen Interactions API)
  const runDeepScan = useCallback(
    async (customPrompt = '', deepReasoning = false) => {
      const frame = latestFrameRef.current;
      if (!frame?.base64) {
        setErrorBanner('Start the camera, share your screen, or upload an image before running a Deep Scan.');
        return;
      }

      setErrorBanner(null);
      setIsScanning(true);
      audioPlayerRef.current?.playCueTone('scan');

      try {
        const res = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: frame.base64,
            mimeType: frame.mimeType,
            prompt: customPrompt,
            mode: missionMode,
            probePoint,
            useSearch: webGroundingEnabled,
            spatialMemory: spatialMemoryRef.current
              .slice(0, 12)
              .map((m) => `${m.item} (${m.location}): ${m.observation}`),
            deepReasoning,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Deep scan request failed.');
        }

        const result = data as DeepScanResult;

        // Update HUD alert banner
        if (result.hudAlert) {
          setActiveAlert({
            id: `scan-alert-${Date.now()}`,
            severity: result.hudAlert.severity,
            title: result.hudAlert.title,
            directive: result.hudAlert.directive,
            timestamp: Date.now(),
          });
        }

        // Update spatial bounding pins over the viewport
        setDetectedPins(result.detectedObjects || []);

        // Auto-log spatial memory with thumbnail
        if (result.memoryEntry?.item) {
          const mem: SpatialMemoryItem = {
            id: `mem-${Date.now()}`,
            item: result.memoryEntry.item,
            location: result.memoryEntry.location || 'Current frame',
            observation: result.memoryEntry.observation || result.summary,
            urgency: result.memoryEntry.urgency || 'info',
            timestamp: Date.now(),
            thumbnail: frame.dataUrl,
          };
          setSpatialMemory((prev) => [mem, ...prev.slice(0, 59)]);
        }

        // Push to Tactical Feed
        appendFeed({
          role: 'astra',
          text: result.groundedNote
            ? `${result.summary}\n\nVerified context: ${result.groundedNote}`
            : result.summary,
          severity: result.hudAlert?.severity,
          directives: result.actionDirectives,
          sources: result.sources,
          snapshot: frame.dataUrl,
        });
      } catch (err: any) {
        setErrorBanner(err?.message || 'Deep scan failed.');
      } finally {
        setIsScanning(false);
      }
    },
    [appendFeed, missionMode, probePoint, webGroundingEnabled]
  );

  // Send a typed tactical command (routes into Live session if connected, or /api/command if standby)
  const sendDirective = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      setErrorBanner(null);

      appendFeed({ role: 'user', text: trimmed });

      // Route directly into Gemini 4 Live if active
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'text', text: trimmed }));
        return;
      }

      // Otherwise run fast grounded multimodal command via /api/command
      setIsSendingCommand(true);
      try {
        const frame = latestFrameRef.current;
        const res = await fetch('/api/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: trimmed,
            imageBase64: frame?.base64,
            mimeType: frame?.mimeType || 'image/jpeg',
            mode: missionMode,
            spatialMemory: spatialMemoryRef.current
              .slice(0, 12)
              .map((m) => `${m.item} (${m.location}): ${m.observation}`),
            useSearch: webGroundingEnabled,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Command failed.');
        }

        const isHudCritical = String(data.text || '').includes('[HUD]');
        if (isHudCritical) {
          setActiveAlert({
            id: `cmd-alert-${Date.now()}`,
            severity: 'advisory',
            title: 'Tactical Directive',
            directive: String(data.text).replace(/\[HUD\]\s*/g, '').slice(0, 120),
            timestamp: Date.now(),
          });
        }

        appendFeed({
          role: 'astra',
          text: data.text,
          sources: data.sources,
          severity: isHudCritical ? 'advisory' : 'info',
        });
      } catch (err: any) {
        setErrorBanner(err?.message || 'Unable to reach Astra backend.');
      } finally {
        setIsSendingCommand(false);
      }
    },
    [appendFeed, missionMode, webGroundingEnabled]
  );

  // Spatial Memory management
  const addManualMemory = useCallback(
    (item: string, location: string, observation: string) => {
      if (!item.trim()) return;
      const entry: SpatialMemoryItem = {
        id: `mem-${Date.now()}`,
        item: item.trim(),
        location: location.trim() || 'Current scene',
        observation: observation.trim() || 'Noted by operator',
        urgency: 'info',
        timestamp: Date.now(),
        thumbnail: latestFrameRef.current?.dataUrl,
      };
      setSpatialMemory((prev) => {
        const next = [entry, ...prev.slice(0, 59)];
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({
              type: 'context_update',
              mode: missionMode,
              memorySummary: buildMemorySummary(next),
            })
          );
        }
        return next;
      });
    },
    [buildMemorySummary, missionMode]
  );

  const deleteMemoryItem = useCallback((id: string) => {
    setSpatialMemory((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const clearSpatialMemory = useCallback(() => {
    setSpatialMemory([]);
  }, []);

  // Checklist management
  const addChecklistFromDirectives = useCallback((title: string, steps: string[]) => {
    if (steps.length === 0) return;
    setChecklists((prev) => [
      {
        id: `chk-${Date.now()}`,
        title,
        steps: steps.map((s, idx) => ({ id: `st-${Date.now()}-${idx}`, text: s, done: false })),
        createdAt: Date.now(),
      },
      ...prev,
    ]);
  }, []);

  const toggleChecklistStep = useCallback((checklistId: string, stepId: string) => {
    setChecklists((prev) =>
      prev.map((chk) =>
        chk.id === checklistId
          ? {
              ...chk,
              steps: chk.steps.map((s) => (s.id === stepId ? { ...s, done: !s.done } : s)),
            }
          : chk
      )
    );
  }, []);

  const deleteChecklist = useCallback((checklistId: string) => {
    setChecklists((prev) => prev.filter((c) => c.id !== checklistId));
  }, []);

  // Timer management
  const addTimer = useCallback((label: string, seconds: number) => {
    const cleanSecs = Math.max(5, Math.round(seconds));
    setTimers((prev) => [
      {
        id: `tmr-${Date.now()}`,
        label: label.trim() || 'Timer',
        totalSeconds: cleanSecs,
        remainingSeconds: cleanSecs,
        status: 'running',
        createdAt: Date.now(),
      },
      ...prev,
    ]);
  }, []);

  const toggleTimerPause = useCallback((id: string) => {
    setTimers((prev) =>
      prev.map((t) =>
        t.id === id && t.status !== 'completed'
          ? { ...t, status: t.status === 'running' ? 'paused' : 'running' }
          : t
      )
    );
  }, []);

  const deleteTimer = useCallback((id: string) => {
    setTimers((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Export Session Brief as Markdown
  const exportSessionBrief = useCallback(() => {
    const lines: string[] = [
      `# Astra Co-pilot Session Brief`,
      `Exported: ${new Date().toLocaleString()}`,
      `Mission Mode: ${missionMode}`,
      '',
      '## Spatial Memory Bank',
      ...(spatialMemory.length
        ? spatialMemory.map(
            (m) => `- **${m.item}** (${m.location}) — ${m.observation} [${m.urgency}]`
          )
        : ['_No spatial memory items logged._']),
      '',
      '## Tactical Checklists',
      ...(checklists.length
        ? checklists.flatMap((c) => [
            `### ${c.title}`,
            ...c.steps.map((s) => `- [${s.done ? 'x' : ' '}] ${s.text}`),
            '',
          ])
        : ['_No checklists recorded._']),
      '',
      '## Tactical Feed Log',
      ...feed.map(
        (f) =>
          `- **${f.role.toUpperCase()}** (${new Date(f.timestamp).toLocaleTimeString()}): ${f.text}`
      ),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `astra-session-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [checklists, feed, missionMode, spatialMemory]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      disconnect();
      stopVideoTracks();
    };
  }, [disconnect, stopVideoTracks]);

  return {
    // Live connection
    connectionState,
    isConnected: connectionState === 'connected',
    interactionBusy,
    isSpeaking,
    isMicMuted,
    isAudioMuted,
    hasMic,
    micLevel,
    errorBanner,
    dismissError: () => setErrorBanner(null),
    connect,
    disconnect,
    toggleMicMute,
    toggleAudioMute,

    // Vision
    visionSource,
    facingMode,
    videoStream,
    uploadedImage,
    visionFilter,
    setVisionFilter,
    fps,
    setFps,
    framesSent,
    startCamera,
    flipCamera,
    startScreenShare,
    loadImageFile,
    clearVisionSource,
    handleVideoFrame,

    // Config
    missionMode,
    changeMissionMode,
    thinkingDepth,
    setThinkingDepth,
    proactiveVision,
    setProactiveVision,
    voiceName,
    setVoiceName,
    availableVoices,
    webGroundingEnabled,
    setWebGroundingEnabled,

    // Overlays & Scanning
    feed,
    activeAlert,
    dismissAlert: () => setActiveAlert(null),
    detectedPins,
    clearPins: () => setDetectedPins([]),
    probePoint,
    setProbePoint,
    isScanning,
    isSendingCommand,
    runDeepScan,
    sendDirective,

    // Memory, Checklists, Timers
    spatialMemory,
    addManualMemory,
    deleteMemoryItem,
    clearSpatialMemory,
    checklists,
    addChecklistFromDirectives,
    toggleChecklistStep,
    deleteChecklist,
    timers,
    addTimer,
    toggleTimerPause,
    deleteTimer,
    exportSessionBrief,
  };
}
