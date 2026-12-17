import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  Brain,
  Check,
  CheckSquare,
  Download,
  ExternalLink,
  ListChecks,
  Loader2,
  Pause,
  Play,
  Plus,
  Search,
  Send,
  SlidersHorizontal,
  Timer,
  Trash2,
} from 'lucide-react';
import {
  FeedEntry,
  MISSION_MODES,
  MissionMode,
  SpatialMemoryItem,
  TacticalChecklist,
  TacticalTimer,
  ThinkingDepth,
  VisionFilter,
  VoiceOption,
} from '../types/astra';

type RailTab = 'feed' | 'memory' | 'tasks' | 'config';

interface IntelligenceRailProps {
  isConnected: boolean;
  missionMode: MissionMode;
  feed: FeedEntry[];
  isSendingCommand: boolean;
  spatialMemory: SpatialMemoryItem[];
  checklists: TacticalChecklist[];
  timers: TacticalTimer[];
  voiceName: string;
  availableVoices: VoiceOption[];
  thinkingDepth: ThinkingDepth;
  proactiveVision: boolean;
  webGroundingEnabled: boolean;
  visionFilter: VisionFilter;
  fps: 0.5 | 1;
  onSendDirective: (text: string) => void;
  onAddChecklistFromDirectives: (title: string, steps: string[]) => void;
  onAddManualMemory: (item: string, location: string, observation: string) => void;
  onDeleteMemory: (id: string) => void;
  onClearMemory: () => void;
  onToggleStep: (checklistId: string, stepId: string) => void;
  onDeleteChecklist: (checklistId: string) => void;
  onAddTimer: (label: string, seconds: number) => void;
  onToggleTimerPause: (id: string) => void;
  onDeleteTimer: (id: string) => void;
  onChangeMode: (mode: MissionMode) => void;
  onChangeVoice: (voice: string) => void;
  onChangeThinkingDepth: (depth: ThinkingDepth) => void;
  onToggleProactiveVision: (enabled: boolean) => void;
  onToggleWebGrounding: (enabled: boolean) => void;
  onChangeVisionFilter: (filter: VisionFilter) => void;
  onChangeFps: (fps: 0.5 | 1) => void;
  onExportBrief: () => void;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const IntelligenceRail: React.FC<IntelligenceRailProps> = ({
  isConnected,
  missionMode,
  feed,
  isSendingCommand,
  spatialMemory,
  checklists,
  timers,
  voiceName,
  availableVoices,
  thinkingDepth,
  proactiveVision,
  webGroundingEnabled,
  visionFilter,
  fps,
  onSendDirective,
  onAddChecklistFromDirectives,
  onAddManualMemory,
  onDeleteMemory,
  onClearMemory,
  onToggleStep,
  onDeleteChecklist,
  onAddTimer,
  onToggleTimerPause,
  onDeleteTimer,
  onChangeMode,
  onChangeVoice,
  onChangeThinkingDepth,
  onToggleProactiveVision,
  onToggleWebGrounding,
  onChangeVisionFilter,
  onChangeFps,
  onExportBrief,
}) => {
  const [activeTab, setActiveTab] = useState<RailTab>('feed');
  const [commandInput, setCommandInput] = useState('');
  const [memorySearch, setMemorySearch] = useState('');
  const [newMemItem, setNewMemItem] = useState('');
  const [newMemLoc, setNewMemLoc] = useState('');
  const [newMemObs, setNewMemObs] = useState('');
  const [timerLabel, setTimerLabel] = useState('');
  const [timerMinutes, setTimerMinutes] = useState('3');
  const feedEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeTab === 'feed') {
      feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [feed, activeTab]);

  const currentModeConfig = MISSION_MODES.find((m) => m.id === missionMode) || MISSION_MODES[0];

  const handleSubmitCommand = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commandInput.trim() || isSendingCommand) return;
    onSendDirective(commandInput);
    setCommandInput('');
  };

  const handleAddMemorySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemItem.trim()) return;
    onAddManualMemory(newMemItem, newMemLoc, newMemObs);
    setNewMemItem('');
    setNewMemLoc('');
    setNewMemObs('');
  };

  const handleAddTimerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const mins = parseFloat(timerMinutes);
    if (Number.isNaN(mins) || mins <= 0) return;
    onAddTimer(timerLabel || `${mins}m timer`, Math.round(mins * 60));
    setTimerLabel('');
  };

  const filteredMemory = spatialMemory.filter((m) => {
    if (!memorySearch.trim()) return true;
    const q = memorySearch.toLowerCase();
    return (
      m.item.toLowerCase().includes(q) ||
      m.location.toLowerCase().includes(q) ||
      m.observation.toLowerCase().includes(q)
    );
  });

  const openTaskCount = checklists.reduce(
    (sum, c) => sum + c.steps.filter((s) => !s.done).length,
    0
  );

  return (
    <aside className="w-full lg:w-[390px] xl:w-[420px] shrink-0 border-l border-slate-800/90 bg-[#0B0F17] flex flex-col h-full overflow-hidden">
      {/* Segmented Panel Navigation */}
      <div className="px-4 pt-3 pb-2.5 border-b border-slate-800/80">
        <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#07090E] border border-slate-800/80">
          {(
            [
              { id: 'feed', label: 'Feed', count: null },
              { id: 'memory', label: 'Memory', count: spatialMemory.length || null },
              { id: 'tasks', label: 'Tasks', count: openTaskCount + timers.length || null },
              { id: 'config', label: 'Setup', count: null },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-2 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#161E2E] text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== null && (
                  <span className="font-mono tabular-nums text-[11px] text-cyan-400">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: LIVE TACTICAL FEED */}
      {activeTab === 'feed' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
            {feed.map((entry) => (
              <div
                key={entry.id}
                className={`rounded-lg border p-3.5 text-sm ${
                  entry.role === 'user'
                    ? 'bg-[#111827] border-slate-800 text-slate-200'
                    : entry.role === 'tool'
                    ? 'bg-[#0D141F] border-cyan-900/60 text-slate-200'
                    : entry.role === 'system'
                    ? 'bg-[#090D14] border-slate-800/70 text-slate-400'
                    : entry.severity === 'critical'
                    ? 'bg-[#170D14] border-rose-500/40 text-slate-100'
                    : 'bg-[#0E1420] border-slate-800 text-slate-100'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-1.5">
                  <span className="font-medium text-slate-300">
                    {entry.role === 'astra'
                      ? 'Astra'
                      : entry.role === 'user'
                      ? 'You'
                      : entry.role === 'tool'
                      ? entry.toolName || 'Tool'
                      : 'System'}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500">
                    {formatTime(entry.timestamp)}
                  </span>
                </div>

                {entry.snapshot && (
                  <div className="mb-2.5 rounded-md overflow-hidden border border-slate-800 bg-black">
                    <img
                      src={entry.snapshot}
                      alt="Captured optical frame"
                      referrerPolicy="no-referrer"
                      className="w-full max-h-32 object-cover"
                    />
                  </div>
                )}

                <div className="prose prose-invert prose-sm max-w-none leading-relaxed text-slate-200 [&>p]:my-1 [&>ul]:my-1.5 [&>ul]:pl-4">
                  <ReactMarkdown>{entry.text}</ReactMarkdown>
                </div>

                {entry.directives && entry.directives.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-slate-800/80">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-medium text-cyan-300">Action steps</span>
                      <button
                        type="button"
                        onClick={() =>
                          onAddChecklistFromDirectives(
                            `${currentModeConfig.shortLabel} Steps`,
                            entry.directives!
                          )
                        }
                        className="text-xs text-slate-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                      >
                        <ListChecks size={13} />
                        Save checklist
                      </button>
                    </div>
                    <ul className="space-y-1 text-xs text-slate-300">
                      {entry.directives.map((step, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="font-mono text-cyan-400 mt-0.5">{idx + 1}.</span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {entry.sources && entry.sources.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-slate-800/80 space-y-1">
                    <div className="text-[11px] font-medium text-slate-400">Verified sources</div>
                    {entry.sources.slice(0, 4).map((src, i) => (
                      <a
                        key={i}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 text-xs text-cyan-400 hover:text-cyan-300 truncate"
                      >
                        <ExternalLink size={12} className="shrink-0" />
                        <span className="truncate">{src.title || src.url}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <div ref={feedEndRef} />
          </div>

          {/* Quick Prompts + Directive Input */}
          <div className="border-t border-slate-800/90 p-3.5 bg-[#090D14] space-y-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {currentModeConfig.quickPrompts.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onSendDirective(q)}
                  disabled={isSendingCommand}
                  className="px-2.5 py-1 rounded-md border border-slate-800 bg-[#0F1521] text-xs text-slate-300 hover:border-slate-600 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                >
                  {q}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmitCommand} className="flex items-center gap-2">
              <input
                type="text"
                value={commandInput}
                onChange={(e) => setCommandInput(e.target.value)}
                placeholder={
                  isConnected
                    ? 'Send live directive to Astra…'
                    : 'Ask Astra about this view or anything…'
                }
                className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#07090E] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/70"
              />
              <button
                type="submit"
                disabled={!commandInput.trim() || isSendingCommand}
                aria-label="Send directive"
                className="p-2.5 rounded-lg bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
              >
                {isSendingCommand ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Send size={16} />
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 2: SPATIAL MEMORY BANK */}
      {activeTab === 'memory' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-4 border-b border-slate-800/80 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
                <Brain size={14} className="text-cyan-400" />
                <span>Spatial Memory Bank</span>
              </div>
              {spatialMemory.length > 0 && (
                <button
                  type="button"
                  onClick={onClearMemory}
                  className="text-xs text-slate-400 hover:text-rose-300 cursor-pointer"
                >
                  Clear all
                </button>
              )}
            </div>

            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
              />
              <input
                type="text"
                value={memorySearch}
                onChange={(e) => setMemorySearch(e.target.value)}
                placeholder="Search remembered objects or locations…"
                className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#07090E] border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/60"
              />
            </div>

            <form onSubmit={handleAddMemorySubmit} className="space-y-2 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newMemItem}
                  onChange={(e) => setNewMemItem(e.target.value)}
                  placeholder="Object (e.g., Spare key)"
                  className="px-2.5 py-1.5 rounded-md bg-[#07090E] border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/60"
                />
                <input
                  type="text"
                  value={newMemLoc}
                  onChange={(e) => setNewMemLoc(e.target.value)}
                  placeholder="Location (e.g., Top drawer)"
                  className="px-2.5 py-1.5 rounded-md bg-[#07090E] border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/60"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newMemObs}
                  onChange={(e) => setNewMemObs(e.target.value)}
                  placeholder="Actionable note…"
                  className="flex-1 px-2.5 py-1.5 rounded-md bg-[#07090E] border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/60"
                />
                <button
                  type="submit"
                  disabled={!newMemItem.trim()}
                  className="px-3 py-1.5 rounded-md bg-slate-800 text-slate-100 text-xs font-medium hover:bg-slate-700 disabled:opacity-40 cursor-pointer flex items-center gap-1 whitespace-nowrap"
                >
                  <Plus size={13} />
                  Log
                </button>
              </div>
            </form>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {filteredMemory.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500 leading-relaxed">
                No spatial memories logged yet. Astra automatically remembers items during Live
                sessions and Deep Scans, or you can pin notes above.
              </div>
            ) : (
              filteredMemory.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-800 bg-[#0F1521] p-3 flex gap-3"
                >
                  {item.thumbnail && (
                    <img
                      src={item.thumbnail}
                      alt={item.item}
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-md object-cover border border-slate-800 shrink-0 bg-black"
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-medium text-sm text-slate-100 truncate">
                        {item.item}
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteMemory(item.id)}
                        aria-label={`Delete ${item.item}`}
                        className="text-slate-500 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {item.location} ·{' '}
                      <span className="font-mono tabular-nums">{formatTime(item.timestamp)}</span>
                    </div>
                    <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                      {item.observation}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: TACTICAL CHECKLISTS & COUNTDOWN TIMERS */}
      {activeTab === 'tasks' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-6">
          {/* Timers Section */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
              <Timer size={14} className="text-amber-400" />
              <span>Countdown Timers</span>
            </div>

            <form onSubmit={handleAddTimerSubmit} className="flex gap-2">
              <input
                type="text"
                value={timerLabel}
                onChange={(e) => setTimerLabel(e.target.value)}
                placeholder="Label (e.g., Steep tea)"
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md bg-[#07090E] border border-slate-800 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/60"
              />
              <input
                type="number"
                min="0.1"
                step="0.5"
                value={timerMinutes}
                onChange={(e) => setTimerMinutes(e.target.value)}
                aria-label="Minutes"
                className="w-16 px-2 py-1.5 rounded-md bg-[#07090E] border border-slate-800 text-xs font-mono tabular-nums text-slate-200 focus:outline-none focus:border-cyan-500/60"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-md bg-slate-800 text-slate-100 text-xs font-medium hover:bg-slate-700 cursor-pointer whitespace-nowrap"
              >
                Start (m)
              </button>
            </form>

            {timers.length > 0 && (
              <div className="space-y-2">
                {timers.map((timer) => {
                  const pct =
                    timer.totalSeconds > 0
                      ? Math.round((timer.remainingSeconds / timer.totalSeconds) * 100)
                      : 0;
                  return (
                    <div
                      key={timer.id}
                      className="rounded-lg border border-slate-800 bg-[#0F1521] p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-200 truncate">
                          {timer.label}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`font-mono tabular-nums text-sm font-semibold ${
                              timer.status === 'completed' ? 'text-emerald-400' : 'text-amber-300'
                            }`}
                          >
                            {timer.status === 'completed'
                              ? 'Done'
                              : formatDuration(timer.remainingSeconds)}
                          </span>
                          {timer.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => onToggleTimerPause(timer.id)}
                              className="p-1 rounded text-slate-400 hover:text-slate-100 cursor-pointer"
                            >
                              {timer.status === 'running' ? (
                                <Pause size={13} />
                              ) : (
                                <Play size={13} />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteTimer(timer.id)}
                            className="p-1 rounded text-slate-500 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                      <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-amber-400 transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Checklists Section */}
          <div className="space-y-3 pt-2 border-t border-slate-800/80">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
              <CheckSquare size={14} className="text-cyan-400" />
              <span>Tactical Checklists</span>
            </div>

            {checklists.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 leading-relaxed">
                Ask Astra to create a step-by-step repair, recipe, or workflow checklist during a
                Live session, or save steps from any Deep Scan.
              </div>
            ) : (
              <div className="space-y-3">
                {checklists.map((list) => {
                  const doneCount = list.steps.filter((s) => s.done).length;
                  return (
                    <div
                      key={list.id}
                      className="rounded-lg border border-slate-800 bg-[#0F1521] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-sm font-medium text-slate-100 truncate">
                          {list.title}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono tabular-nums text-xs text-slate-400">
                            {doneCount}/{list.steps.length}
                          </span>
                          <button
                            type="button"
                            onClick={() => onDeleteChecklist(list.id)}
                            className="text-slate-500 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {list.steps.map((step) => (
                          <button
                            key={step.id}
                            type="button"
                            onClick={() => onToggleStep(list.id, step.id)}
                            className="w-full text-left flex items-start gap-2.5 py-1 group cursor-pointer"
                          >
                            <span
                              className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                step.done
                                  ? 'bg-cyan-500 border-cyan-500 text-slate-950'
                                  : 'border-slate-600 group-hover:border-cyan-400'
                              }`}
                            >
                              {step.done && <Check size={11} strokeWidth={3} />}
                            </span>
                            <span
                              className={`text-xs leading-relaxed ${
                                step.done ? 'line-through text-slate-500' : 'text-slate-200'
                              }`}
                            >
                              {step.text}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: CONFIGURATION & EXPORT */}
      {activeTab === 'config' && (
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
            <SlidersHorizontal size={14} className="text-cyan-400" />
            <span>Co-pilot Configuration</span>
          </div>

          {/* Mission Mode */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-medium">Mission Profile</span>
              {isConnected && (
                <span className="text-cyan-400 text-[11px]">Live-switches without disconnect</span>
              )}
            </div>
            <div className="space-y-1.5">
              {MISSION_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeMode(m.id)}
                  className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                    missionMode === m.id
                      ? 'border-cyan-500/60 bg-cyan-950/25'
                      : 'border-slate-800 bg-[#0F1521] hover:border-slate-700'
                  }`}
                >
                  <div className="text-xs font-medium text-slate-100">{m.label}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{m.description}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Voice Selector */}
          <div className="space-y-1.5">
            <label htmlFor="astra-voice-select" className="block text-xs font-medium text-slate-300">
              Live Voice Persona
            </label>
            <select
              id="astra-voice-select"
              value={voiceName}
              onChange={(e) => onChangeVoice(e.target.value)}
              disabled={isConnected}
              className="w-full px-3 py-2 rounded-lg bg-[#07090E] border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-cyan-500/60 disabled:opacity-50"
            >
              {availableVoices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.displayName} {v.description ? `— ${v.description}` : ''}
                </option>
              ))}
            </select>
            {isConnected && (
              <p className="text-[11px] text-slate-500">
                Reconnect Live Session to apply voice or reasoning changes.
              </p>
            )}
          </div>

          {/* Reasoning Depth */}
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-slate-300">Live Reasoning Depth</div>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#07090E] border border-slate-800">
              {(['minimal', 'low', 'medium', 'high'] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  disabled={isConnected}
                  onClick={() => onChangeThinkingDepth(level)}
                  className={`py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer disabled:opacity-50 ${
                    thinkingDepth === level
                      ? 'bg-[#161E2E] text-cyan-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {level}
                </button>
              ))}
            </div>
          </div>

          {/* Toggles */}
          <div className="space-y-3 pt-1 border-t border-slate-800/80">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-slate-200">Proactive Vision</div>
                <div className="text-[11px] text-slate-400">
                  Astra watches silently and speaks unprompted when action is needed
                </div>
              </div>
              <input
                type="checkbox"
                checked={proactiveVision}
                disabled={isConnected}
                onChange={(e) => onToggleProactiveVision(e.target.checked)}
                className="w-4 h-4 accent-cyan-500 cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs font-medium text-slate-200">Google Search Grounding</div>
                <div className="text-[11px] text-slate-400">
                  Verify live specs, manuals, and facts during scans & commands
                </div>
              </div>
              <input
                type="checkbox"
                checked={webGroundingEnabled}
                onChange={(e) => onToggleWebGrounding(e.target.checked)}
                className="w-4 h-4 accent-cyan-500 cursor-pointer"
              />
            </label>
          </div>

          {/* Optical Sensor Sampling */}
          <div className="grid grid-cols-2 gap-3 pt-1 border-t border-slate-800/80">
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-300">Vision Rate</div>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#07090E] border border-slate-800">
                {([0.5, 1] as const).map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => onChangeFps(rate)}
                    className={`py-1 rounded text-xs font-mono tabular-nums cursor-pointer ${
                      fps === rate ? 'bg-[#161E2E] text-cyan-300' : 'text-slate-400'
                    }`}
                  >
                    {rate} FPS
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="vision-filter-select" className="block text-xs font-medium text-slate-300">
                Optical Filter
              </label>
              <select
                id="vision-filter-select"
                value={visionFilter}
                onChange={(e) => onChangeVisionFilter(e.target.value as VisionFilter)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#07090E] border border-slate-800 text-xs text-slate-200"
              >
                <option value="natural">Natural</option>
                <option value="contrast">High Contrast</option>
                <option value="monochrome">Monochrome</option>
                <option value="night">Night Boost</option>
              </select>
            </div>
          </div>

          {/* Export Session Brief */}
          <div className="pt-3 border-t border-slate-800/80">
            <button
              type="button"
              onClick={onExportBrief}
              className="w-full px-4 py-2.5 rounded-lg border border-slate-700 bg-[#111723] text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-cyan-200 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download size={14} />
              Export Session Brief (.md)
            </button>
          </div>
        </div>
      )}
    </aside>
  );
};
