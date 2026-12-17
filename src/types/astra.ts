export type MissionMode = 'general' | 'workshop' | 'workspace' | 'field' | 'culinary';

export type ThinkingDepth = 'minimal' | 'low' | 'medium' | 'high';

export type VisionFilter = 'natural' | 'contrast' | 'monochrome' | 'night';

export type VisionSource = 'camera' | 'screen' | 'image' | 'none';

export type AlertSeverity = 'info' | 'advisory' | 'critical';

export interface GroundedSource {
  url: string;
  title?: string;
}

export interface HudAlert {
  id: string;
  severity: AlertSeverity;
  title: string;
  directive: string;
  timestamp: number;
}

export interface DetectedObjectPin {
  id: string;
  label: string;
  status: 'nominal' | 'attention' | 'critical';
  action: string;
  /** Normalized horizontal position 0-100 */
  x: number;
  /** Normalized vertical position 0-100 */
  y: number;
}

export interface SpatialMemoryItem {
  id: string;
  item: string;
  location: string;
  observation: string;
  urgency: AlertSeverity;
  timestamp: number;
  thumbnail?: string;
}

export interface TacticalChecklistStep {
  id: string;
  text: string;
  done: boolean;
}

export interface TacticalChecklist {
  id: string;
  title: string;
  steps: TacticalChecklistStep[];
  createdAt: number;
}

export interface TacticalTimer {
  id: string;
  label: string;
  totalSeconds: number;
  remainingSeconds: number;
  status: 'running' | 'paused' | 'completed';
  createdAt: number;
}

export interface FeedEntry {
  id: string;
  role: 'user' | 'astra' | 'system' | 'tool';
  text: string;
  timestamp: number;
  isStreaming?: boolean;
  severity?: AlertSeverity;
  toolName?: string;
  sources?: GroundedSource[];
  directives?: string[];
  snapshot?: string;
}

export interface ProbePoint {
  /** 0-100 percentage */
  x: number;
  /** 0-100 percentage */
  y: number;
}

export interface DeepScanResult {
  hudAlert: {
    severity: AlertSeverity;
    title: string;
    directive: string;
  };
  summary: string;
  actionDirectives: string[];
  detectedObjects: DetectedObjectPin[];
  memoryEntry?: {
    item: string;
    location: string;
    observation: string;
    urgency: AlertSeverity;
  };
  sources?: GroundedSource[];
  groundedNote?: string;
}

export interface VoiceOption {
  id: string;
  displayName: string;
  description?: string;
}

export interface MissionModeConfig {
  id: MissionMode;
  label: string;
  shortLabel: string;
  description: string;
  quickPrompts: string[];
}

export const MISSION_MODES: MissionModeConfig[] = [
  {
    id: 'general',
    label: 'General Co-pilot',
    shortLabel: 'General',
    description: 'Balanced 24/7 observation, object recall, and proactive daily guidance.',
    quickPrompts: [
      'What needs attention in this view?',
      'Remember where I put my items here',
      'Give me the quickest next step',
    ],
  },
  {
    id: 'workshop',
    label: 'Workshop & Repair',
    shortLabel: 'Workshop',
    description: 'Hardware inspection, fasteners, tool identification, wiring, and repair steps.',
    quickPrompts: [
      'Inspect for loose parts or wear',
      'What tool fits this fastener?',
      'Generate a step-by-step fix checklist',
    ],
  },
  {
    id: 'workspace',
    label: 'Workspace & Code',
    shortLabel: 'Workspace',
    description: 'Screen-aware debugging, layout inspection, ergonomics, and focus cues.',
    quickPrompts: [
      'Spot any error or bug on screen',
      'Review this interface for clarity',
      'Summarize the key action items shown',
    ],
  },
  {
    id: 'field',
    label: 'Field & Exploration',
    shortLabel: 'Field',
    description: 'Plant health, signage, objects, landmarks, and web-verified lookups.',
    quickPrompts: [
      'Identify this and check its condition',
      'Look up care or spec details online',
      'Note this location in spatial memory',
    ],
  },
  {
    id: 'culinary',
    label: 'Kitchen & Prep',
    shortLabel: 'Kitchen',
    description: 'Cooking stages, doneness checks, ingredient swaps, and voice timers.',
    quickPrompts: [
      'Check doneness and next cooking step',
      'Set a timer for the current step',
      'Suggest a quick upgrade with these ingredients',
    ],
  },
];

export const DEFAULT_VOICES: VoiceOption[] = [
  { id: 'Zephyr', displayName: 'Zephyr', description: 'Crisp, calm tactical advisor' },
  { id: 'Puck', displayName: 'Puck', description: 'Upbeat, agile field companion' },
  { id: 'Charon', displayName: 'Charon', description: 'Deep, grounded briefing voice' },
  { id: 'Kore', displayName: 'Kore', description: 'Clear, precise analytical tone' },
  { id: 'Fenrir', displayName: 'Fenrir', description: 'Direct, high-alert command voice' },
  { id: 'Aoede', displayName: 'Aoede', description: 'Warm, articulate everyday guide' },
];
