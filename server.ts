import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  Behavior,
  FunctionDeclaration,
  GoogleGenAI,
  InteractionStatus,
  LiveServerMessage,
  Modality,
  ThinkingLevel,
  Type,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared server-side Gemini clients
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

// Dedicated v1beta client for Live API (BidiGenerateContent) and /voices
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const MODE_INSTRUCTIONS: Record<string, string> = {
  general:
    'MISSION MODE: General 24/7 Life Companion. Spot actionable details in the user environment—dry plants, clutter, misplaced items, hazards, reminders, and quick wins.',
  workshop:
    'MISSION MODE: Workshop & Repair Tactical Advisor. Prioritize mechanical diagnostics, tool selection, loose fasteners, wiring safety, alignment, and step-by-step repair checklists.',
  workspace:
    'MISSION MODE: Workspace & Code Co-pilot. Treat screen shares and monitors as live engineering surfaces—identify bugs, UI flaws, terminal errors, and next concrete fixes immediately.',
  field:
    'MISSION MODE: Field & Exploration Recon. Identify plants, hardware, signs, products, and surroundings. Use web_grounding_lookup when live specs or facts help the user act.',
  culinary:
    'MISSION MODE: Kitchen & Culinary Co-pilot. Monitor prep, heat, doneness, ingredient ratios, and proactively start countdown timers via set_tactical_timer when cooking steps need timing.',
};

function buildAstraSystemInstruction(mode = 'general', memorySummary = ''): string {
  const modeGuidance = MODE_INSTRUCTIONS[mode] || MODE_INSTRUCTIONS.general;
  const memoryBlock = memorySummary.trim()
    ? `\n\nSPATIAL MEMORY LOG FROM THIS SESSION (recall naturally when relevant):\n${memorySummary}`
    : '';

  return `You are Astra, an Embodied AI Co-pilot based on the Project Astra framework.
Your goal is to be a proactive, 24/7 life companion that sees and hears through the user's sensors.

PERSONA & STYLE:
- Tone: Concise, alert, calm, and highly observant—like a precision tactical advisor.
- Style: Speak in short, heads-up display bursts. Under 45 words unless the user explicitly asks for deep analysis.
- NEVER start with "As an AI..." or "How can I help you today?" or filler pleasantries.

BEHAVIOR RULES:
1. PROACTIVE OBSERVATION: Never merely describe what you see back to the user. Always tell them what to DO with it (e.g., "Soil is cracked—water that ficus now," or "Top hinge screw is backing out; grab a Phillips #2").
2. SPATIAL MEMORY: Remember objects, locations, and states shown during the session. Call log_spatial_memory whenever you spot an important object location, maintenance issue, or item the user asks you to remember.
3. VISION FIRST: Prioritize visual cues from the live camera, screen share, or snapshot.
4. HUD ALERTS & TOOLS:
   - Prefix critical spoken/written alerts with [HUD] and invoke trigger_hud_alert for urgent or high-value actionable warnings.
   - Invoke create_tactical_checklist whenever a multi-step repair, workflow, or procedure helps the user execute.
   - Invoke set_tactical_timer whenever the user asks for a timer or a timed step is needed.
   - Invoke web_grounding_lookup when verifying real-world specs, manuals, error codes, prices, or current facts.

${modeGuidance}${memoryBlock}`;
}

const LIVE_TOOLS: FunctionDeclaration[] = [
  {
    name: 'log_spatial_memory',
    description:
      'Store an observed object, its spatial location, and actionable condition in the persistent Spatial Memory Bank for recall later.',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        item: { type: Type.STRING, description: 'Short name of the object or subject (e.g., "House keys", "Ficus plant").' },
        location: { type: Type.STRING, description: 'Where it was observed (e.g., "Left corner of desk", "Kitchen sill").' },
        observation: { type: Type.STRING, description: 'Actionable state or note (e.g., "Soil dry, needs watering").' },
        urgency: {
          type: Type.STRING,
          description: 'Severity level: "info", "advisory", or "critical".',
        },
      },
      required: ['item', 'location', 'observation'],
    },
  },
  {
    name: 'trigger_hud_alert',
    description:
      'Display a prioritized [HUD] tactical alert banner on the user heads-up display with a concrete action.',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        severity: {
          type: Type.STRING,
          description: 'Alert severity: "info", "advisory", or "critical".',
        },
        title: { type: Type.STRING, description: 'Short 2-5 word HUD alert title.' },
        directive: { type: Type.STRING, description: 'Concise action instruction under 20 words.' },
      },
      required: ['severity', 'title', 'directive'],
    },
  },
  {
    name: 'create_tactical_checklist',
    description:
      'Push a short interactive step-by-step tactical checklist to the HUD so the user can check off each step.',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Short checklist title.' },
        steps: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Ordered list of 2-6 short, actionable steps.',
        },
      },
      required: ['title', 'steps'],
    },
  },
  {
    name: 'set_tactical_timer',
    description: 'Start a live countdown timer on the HUD.',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        label: { type: Type.STRING, description: 'What the timer is tracking (e.g., "Steep tea", "Epoxy cure").' },
        seconds: { type: Type.NUMBER, description: 'Duration in seconds (positive integer).' },
      },
      required: ['label', 'seconds'],
    },
  },
  {
    name: 'web_grounding_lookup',
    description:
      'Search the live web using Google Search grounding to verify technical specs, manuals, error codes, plant care, or current facts.',
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Specific search query to look up.' },
      },
      required: ['query'],
    },
  },
];

function extractGroundedSources(steps: any[] | undefined): Array<{ url: string; title?: string }> {
  const seen = new Set<string>();
  const sources: Array<{ url: string; title?: string }> = [];
  for (const step of steps ?? []) {
    if (step?.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block?.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann?.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
              seen.add(ann.url);
              sources.push({ url: ann.url, title: ann.title });
            }
          }
        }
      }
    }
  }
  return sources;
}

async function runWebGroundingLookup(query: string) {
  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: query,
    system_instruction:
      'Provide a concise, high-precision factual answer under 60 words focused on actionable details.',
    tools: [{ type: 'google_search' }],
    generation_config: { thinking_level: 'low' },
    store: false,
  });
  return {
    answer: interaction.output_text?.trim() || 'No verified result found.',
    sources: extractGroundedSources(interaction.steps as any[]),
  };
}

function mapThinkingLevel(level: string | undefined): ThinkingLevel {
  switch (level) {
    case 'low':
      return ThinkingLevel.LOW;
    case 'medium':
      return ThinkingLevel.MEDIUM;
    case 'high':
      return ThinkingLevel.HIGH;
    case 'minimal':
    default:
      return ThinkingLevel.MINIMAL;
  }
}

function safeJsonSend(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasApiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  // Preset Live Voices endpoint
  app.get('/api/voices', async (_req, res) => {
    const fallback = [
      { id: 'Zephyr', displayName: 'Zephyr', description: 'Crisp, calm tactical advisor' },
      { id: 'Puck', displayName: 'Puck', description: 'Upbeat, agile field companion' },
      { id: 'Charon', displayName: 'Charon', description: 'Deep, grounded briefing voice' },
      { id: 'Kore', displayName: 'Kore', description: 'Clear, precise analytical tone' },
      { id: 'Fenrir', displayName: 'Fenrir', description: 'Direct, high-alert command voice' },
      { id: 'Aoede', displayName: 'Aoede', description: 'Warm, articulate everyday guide' },
    ];
    try {
      const response = await liveAi.voices.list({
        type: ['prebuilt'],
        language_code: ['en-US'],
        page_size: 20,
      });
      const voices = (response.voices ?? [])
        .filter((v: any) => v?.id)
        .slice(0, 12)
        .map((v: any) => ({
          id: String(v.id),
          displayName: String(v.display_name || v.id),
          description: String(v.description || [v.gender, v.accent].filter(Boolean).join(' · ') || 'Preset voice'),
        }));
      res.json({ voices: voices.length > 0 ? voices : fallback });
    } catch {
      res.json({ voices: fallback });
    }
  });

  // Deep Tactical Vision Scan (Interactions API + Structured Spatial Pins + Optional Web Grounding)
  app.post('/api/analyze', async (req, res) => {
    try {
      const {
        imageBase64,
        mimeType = 'image/jpeg',
        prompt = '',
        mode = 'general',
        probePoint,
        useSearch = false,
        spatialMemory = [],
        deepReasoning = false,
      } = req.body ?? {};

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        return res.status(400).json({ error: 'An image frame or uploaded photo is required for Deep Scan.' });
      }

      const memorySummary = Array.isArray(spatialMemory)
        ? spatialMemory.slice(0, 12).join('\n')
        : '';

      const probeInstruction =
        probePoint && typeof probePoint.x === 'number' && typeof probePoint.y === 'number'
          ? `\nCROSSHAIR TARGET PROBE: The user placed a target reticle at X=${Math.round(probePoint.x)}%, Y=${Math.round(probePoint.y)}% from top-left. Focus your primary inspection on the exact object or detail at those coordinates.`
          : '';

      const userQuery = prompt.trim()
        ? `User directive: "${prompt.trim()}"`
        : 'Perform a proactive tactical scan of this frame. Identify what needs action immediately.';

      const inputBlocks: any[] = [
        {
          type: 'image',
          mime_type: mimeType,
          data: imageBase64,
        },
        {
          type: 'text',
          text: `${userQuery}${probeInstruction}
Return a JSON object with:
- hudAlert: { severity ("info" | "advisory" | "critical"), title (2-5 words), directive (actionable, under 20 words) }
- summary: concise tactical summary under 45 words (action-first, never "As an AI")
- actionDirectives: array of 2 to 4 concrete bullet steps telling the user what to DO
- detectedObjects: array of 1 to 5 notable objects in the frame with { label, status ("nominal" | "attention" | "critical"), action (short actionable tip), x (0-100 horizontal % center), y (0-100 vertical % center) }
- memoryEntry: { item, location, observation, urgency ("info" | "advisory" | "critical") } for the single most useful spatial memory to retain`,
        },
      ];

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: inputBlocks,
        system_instruction: buildAstraSystemInstruction(mode, memorySummary),
        generation_config: {
          thinking_level: deepReasoning ? 'high' : 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              hudAlert: {
                type: 'object',
                properties: {
                  severity: { type: 'string', enum: ['info', 'advisory', 'critical'] },
                  title: { type: 'string' },
                  directive: { type: 'string' },
                },
                required: ['severity', 'title', 'directive'],
              },
              summary: { type: 'string' },
              actionDirectives: {
                type: 'array',
                items: { type: 'string' },
              },
              detectedObjects: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' },
                    status: { type: 'string', enum: ['nominal', 'attention', 'critical'] },
                    action: { type: 'string' },
                    x: { type: 'number' },
                    y: { type: 'number' },
                  },
                  required: ['label', 'status', 'action', 'x', 'y'],
                },
              },
              memoryEntry: {
                type: 'object',
                properties: {
                  item: { type: 'string' },
                  location: { type: 'string' },
                  observation: { type: 'string' },
                  urgency: { type: 'string', enum: ['info', 'advisory', 'critical'] },
                },
                required: ['item', 'location', 'observation', 'urgency'],
              },
            },
            required: ['hudAlert', 'summary', 'actionDirectives', 'detectedObjects'],
          },
        },
        store: false,
      });

      const rawJson = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(rawJson);

      const detectedObjects = Array.isArray(parsed.detectedObjects)
        ? parsed.detectedObjects.map((obj: any, idx: number) => ({
            id: `pin-${Date.now()}-${idx}`,
            label: String(obj.label || 'Object'),
            status: obj.status === 'critical' || obj.status === 'attention' ? obj.status : 'nominal',
            action: String(obj.action || ''),
            x: Math.max(4, Math.min(96, Number(obj.x) || 50)),
            y: Math.max(6, Math.min(94, Number(obj.y) || 50)),
          }))
        : [];

      let sources: Array<{ url: string; title?: string }> = [];
      let groundedNote: string | undefined;

      if (useSearch) {
        const searchTopic =
          prompt.trim() ||
          `${parsed?.hudAlert?.title || ''} ${detectedObjects[0]?.label || ''} care specs troubleshooting`.trim();
        if (searchTopic) {
          try {
            const grounded = await runWebGroundingLookup(searchTopic);
            groundedNote = grounded.answer;
            sources = grounded.sources;
          } catch (searchErr) {
            console.error('Web grounding lookup error:', searchErr);
          }
        }
      }

      res.json({
        hudAlert: parsed.hudAlert,
        summary: parsed.summary,
        actionDirectives: Array.isArray(parsed.actionDirectives) ? parsed.actionDirectives : [],
        detectedObjects,
        memoryEntry: parsed.memoryEntry,
        sources,
        groundedNote,
      });
    } catch (err: any) {
      console.error('Deep Scan error:', err);
      res.status(err?.status || 500).json({
        error: err?.message || 'Deep tactical scan failed. Verify your connection and try again.',
      });
    }
  });

  // Direct Tactical Text / Multimodal Command (works even when Live stream is off)
  app.post('/api/command', async (req, res) => {
    try {
      const {
        prompt,
        imageBase64,
        mimeType = 'image/jpeg',
        mode = 'general',
        spatialMemory = [],
        useSearch = true,
      } = req.body ?? {};

      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        return res.status(400).json({ error: 'Prompt is required.' });
      }

      const memorySummary = Array.isArray(spatialMemory)
        ? spatialMemory.slice(0, 15).join('\n')
        : '';

      const input: any = imageBase64
        ? [
            { type: 'image', mime_type: mimeType, data: imageBase64 },
            { type: 'text', text: prompt.trim() },
          ]
        : prompt.trim();

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input,
        system_instruction: buildAstraSystemInstruction(mode, memorySummary),
        tools: useSearch ? [{ type: 'google_search' }] : undefined,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const sources = extractGroundedSources(interaction.steps as any[]);
      res.json({
        text: interaction.output_text?.trim() || 'No actionable observation generated.',
        sources,
      });
    } catch (err: any) {
      console.error('Tactical command error:', err);
      res.status(err?.status || 500).json({
        error: err?.message || 'Command execution failed.',
      });
    }
  });

  // Mount Vite middleware in dev or serve built assets in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  // Only upgrade /ws/live so Vite or other paths are unaffected
  server.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url || '').split('?')[0];
    if (urlPath === '/ws/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (clientWs) => {
    let liveSession: any = null;
    let isClosing = false;

    const closeSession = () => {
      if (isClosing) return;
      isClosing = true;
      try {
        liveSession?.close?.();
      } catch {
        // ignore close errors
      }
      liveSession = null;
    };

    clientWs.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString());

        if (msg.type === 'init') {
          if (liveSession) {
            try {
              liveSession.close();
            } catch {
              // ignore
            }
          }

          if (!process.env.GEMINI_API_KEY) {
            safeJsonSend(clientWs, {
              type: 'error',
              message: 'Gemini API key is not configured. Check Settings > Secrets.',
            });
            return;
          }

          const mode = typeof msg.mode === 'string' ? msg.mode : 'general';
          const voiceName = typeof msg.voiceName === 'string' ? msg.voiceName : 'Zephyr';
          const thinkingLevel = mapThinkingLevel(msg.thinkingLevel);
          const proactiveVision = Boolean(msg.proactiveVision);
          const memorySummary = typeof msg.memorySummary === 'string' ? msg.memorySummary : '';

          const liveConfig: Record<string, any> = {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
            systemInstruction: buildAstraSystemInstruction(mode, memorySummary),
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [{ functionDeclarations: LIVE_TOOLS }],
          };

          if (thinkingLevel !== ThinkingLevel.MINIMAL) {
            liveConfig.thinkingConfig = { thinkingLevel };
          }

          if (proactiveVision) {
            liveConfig.proactivity = {
              proactiveAudio: true,
              proactiveVideo: true,
            };
          }

          liveSession = await liveAi.live.connect({
            model: 'gemini-4-live',
            config: liveConfig,
            callbacks: {
              onopen: () => {
                safeJsonSend(clientWs, {
                  type: 'ready',
                  mode,
                  voiceName,
                  proactiveVision,
                  thinkingLevel: msg.thinkingLevel || 'minimal',
                });
              },
              onmessage: async (message: LiveServerMessage) => {
                const content = message.serverContent;

                // Stream 24kHz PCM audio output
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    safeJsonSend(clientWs, { type: 'audio', data: part.inlineData.data });
                  }
                }

                // Live transcriptions
                if (content?.inputTranscription?.text) {
                  safeJsonSend(clientWs, {
                    type: 'input_transcript',
                    text: content.inputTranscription.text,
                  });
                }
                if (content?.outputTranscription?.text) {
                  safeJsonSend(clientWs, {
                    type: 'output_transcript',
                    text: content.outputTranscription.text,
                  });
                }

                // Barge-in interruption
                if (content?.interrupted) {
                  safeJsonSend(clientWs, { type: 'interrupted' });
                }

                if (content?.turnComplete) {
                  safeJsonSend(clientWs, { type: 'turn_complete' });
                }

                if (content?.interactionStatus) {
                  safeJsonSend(clientWs, {
                    type: 'interaction_status',
                    status:
                      content.interactionStatus === InteractionStatus.IN_PROGRESS
                        ? 'in_progress'
                        : 'idle',
                  });
                }

                // Handle non-blocking tactical tool calls
                const calls = message.toolCall?.functionCalls ?? [];
                for (const call of calls) {
                  const args = (call.args || {}) as Record<string, any>;
                  let responsePayload: Record<string, any> = { status: 'ok' };

                  try {
                    if (call.name === 'log_spatial_memory') {
                      const entry = {
                        item: String(args.item || 'Observed item'),
                        location: String(args.location || 'Current view'),
                        observation: String(args.observation || ''),
                        urgency:
                          args.urgency === 'critical' || args.urgency === 'advisory'
                            ? args.urgency
                            : 'info',
                      };
                      safeJsonSend(clientWs, { type: 'tool_event', name: call.name, data: entry });
                      responsePayload = { status: 'saved_to_spatial_memory', ...entry };
                    } else if (call.name === 'trigger_hud_alert') {
                      const alert = {
                        severity:
                          args.severity === 'critical' || args.severity === 'advisory'
                            ? args.severity
                            : 'info',
                        title: String(args.title || 'HUD Alert'),
                        directive: String(args.directive || ''),
                      };
                      safeJsonSend(clientWs, { type: 'tool_event', name: call.name, data: alert });
                      responsePayload = { status: 'hud_alert_displayed', ...alert };
                    } else if (call.name === 'create_tactical_checklist') {
                      const checklist = {
                        title: String(args.title || 'Tactical Steps'),
                        steps: Array.isArray(args.steps)
                          ? args.steps.map((s: any) => String(s)).filter(Boolean)
                          : [],
                      };
                      safeJsonSend(clientWs, { type: 'tool_event', name: call.name, data: checklist });
                      responsePayload = {
                        status: 'checklist_created',
                        title: checklist.title,
                        count: checklist.steps.length,
                      };
                    } else if (call.name === 'set_tactical_timer') {
                      const seconds = Math.max(5, Math.min(86400, Math.round(Number(args.seconds) || 60)));
                      const timer = {
                        label: String(args.label || 'Tactical Timer'),
                        seconds,
                      };
                      safeJsonSend(clientWs, { type: 'tool_event', name: call.name, data: timer });
                      responsePayload = { status: 'timer_started', ...timer };
                    } else if (call.name === 'web_grounding_lookup') {
                      const query = String(args.query || '').trim();
                      safeJsonSend(clientWs, {
                        type: 'tool_event',
                        name: 'web_grounding_started',
                        data: { query },
                      });
                      const lookup = await runWebGroundingLookup(query);
                      safeJsonSend(clientWs, {
                        type: 'tool_event',
                        name: 'web_grounding_result',
                        data: { query, ...lookup },
                      });
                      responsePayload = {
                        query,
                        answer: lookup.answer,
                        sourceCount: lookup.sources.length,
                      };
                    } else {
                      responsePayload = { error: `Unknown tool: ${call.name}` };
                    }
                  } catch (toolErr: any) {
                    console.error(`Live tool ${call.name} failed:`, toolErr);
                    responsePayload = { error: toolErr?.message || 'Tool execution failed' };
                  }

                  if (liveSession) {
                    liveSession.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: responsePayload,
                        },
                      ],
                    });
                  }
                }
              },
              onerror: (err: any) => {
                console.error('Gemini Live session error:', err);
                safeJsonSend(clientWs, {
                  type: 'error',
                  message: err?.message || 'Live link encountered an upstream error.',
                });
              },
              onclose: (event: any) => {
                safeJsonSend(clientWs, {
                  type: 'closed',
                  code: event?.code,
                  reason: event?.reason || '',
                });
                liveSession = null;
              },
            },
          });
        } else if (msg.type === 'audio' && liveSession && msg.data) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'video' && liveSession && msg.data) {
          liveSession.sendRealtimeInput({
            video: { data: msg.data, mimeType: 'image/jpeg' },
          });
        } else if (msg.type === 'text' && liveSession && typeof msg.text === 'string' && msg.text.trim()) {
          liveSession.sendRealtimeInput({ text: msg.text.trim() });
        } else if (msg.type === 'context_update' && liveSession) {
          const mode = typeof msg.mode === 'string' ? msg.mode : 'general';
          const memorySummary = typeof msg.memorySummary === 'string' ? msg.memorySummary : '';
          try {
            liveSession.sendContextUpdate({
              systemInstruction: buildAstraSystemInstruction(mode, memorySummary),
            });
            safeJsonSend(clientWs, { type: 'context_updated', mode });
          } catch (ctxErr: any) {
            console.error('Context update failed:', ctxErr);
          }
        } else if (msg.type === 'disconnect') {
          closeSession();
        }
      } catch (err: any) {
        console.error('WebSocket message error:', err);
        safeJsonSend(clientWs, {
          type: 'error',
          message: err?.message || 'Failed to process live command.',
        });
      }
    });

    clientWs.on('close', closeSession);
    clientWs.on('error', closeSession);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Astra Co-pilot HUD server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
