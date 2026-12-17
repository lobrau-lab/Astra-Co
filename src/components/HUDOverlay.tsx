import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Activity, Shield, Crosshair, Zap, AlertTriangle, Radio } from 'lucide-react';

interface HUDOverlayProps {
  isConnected: boolean;
  messages: { role: 'user' | 'astra', text: string }[];
  isRecording: boolean;
  onConnect: () => void;
}

export const HUDOverlay: React.FC<HUDOverlayProps> = ({ isConnected, messages, isRecording, onConnect }) => {
  const lastAstraMessage = [...messages].reverse().find(m => m.role === 'astra');

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col p-6 font-mono">
      {/* Top Bar */}
      <div className="flex justify-between items-start">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-hud-green hud-text-glow">
            <Shield size={18} />
            <span className="text-xs font-bold tracking-widest uppercase">Astra Co-pilot v2.5</span>
          </div>
          <div className="text-[10px] text-hud-green/60 uppercase">
            System Status: {isConnected ? 'Operational' : 'Standby'}
          </div>
        </div>

        <div className="flex flex-col items-end gap-1">
          <div className="flex items-center gap-2 text-hud-blue hud-text-glow">
            <span className="text-xs font-bold tracking-widest uppercase">Tactical Feed</span>
            <Activity size={18} />
          </div>
          <div className="text-[10px] text-hud-blue/60 uppercase">
            Latency: 42ms | Signal: Optimal
          </div>
        </div>
      </div>

      {/* Center Reticle */}
      <div className="flex-1 flex items-center justify-center">
        <div className="relative w-64 h-64 border border-hud-green/20 rounded-full flex items-center justify-center">
          <div className="absolute inset-0 border-2 border-hud-green/10 rounded-full animate-pulse" />
          <Crosshair className="text-hud-green/40" size={32} />
          
          {/* Decorative corners */}
          <div className="absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-hud-green" />
          <div className="absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-hud-green" />
          <div className="absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-hud-green" />
          <div className="absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 border-hud-green" />
        </div>
      </div>

      {/* Bottom Interface */}
      <div className="mt-auto flex flex-col gap-4 items-center">
        <AnimatePresence mode="wait">
          {lastAstraMessage && (
            <motion.div
              key={lastAstraMessage.text}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className={`max-w-xl p-4 hud-glass rounded-lg border-l-4 ${
                lastAstraMessage.text.includes('[HUD]') ? 'border-hud-red' : 'border-hud-green'
              }`}
            >
              <div className="flex items-start gap-3">
                {lastAstraMessage.text.includes('[HUD]') ? (
                  <AlertTriangle className="text-hud-red shrink-0 mt-1" size={20} />
                ) : (
                  <Radio className="text-hud-green shrink-0 mt-1 animate-pulse" size={20} />
                )}
                <p className={`text-sm leading-relaxed ${
                  lastAstraMessage.text.includes('[HUD]') ? 'text-hud-red' : 'text-hud-green'
                }`}>
                  {lastAstraMessage.text}
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex gap-6 items-center pointer-events-auto">
          <div className="flex flex-col items-center gap-1">
            <div className="text-[10px] text-hud-green/60 uppercase">Power</div>
            <div className="w-12 h-1 bg-hud-green/20 rounded-full overflow-hidden">
              <div className="w-4/5 h-full bg-hud-green" />
            </div>
          </div>

          {!isConnected ? (
            <button
              onClick={onConnect}
              className="px-8 py-3 bg-hud-green/10 border border-hud-green text-hud-green rounded-full flex items-center gap-2 hover:bg-hud-green hover:text-black transition-all group"
            >
              <Zap size={18} className="group-hover:animate-bounce" />
              <span className="text-xs font-bold tracking-widest uppercase">Initialize Co-pilot</span>
            </button>
          ) : (
            <div className="flex items-center gap-3 px-6 py-2 hud-glass rounded-full">
              <div className={`w-2 h-2 rounded-full ${isRecording ? 'bg-hud-red animate-ping' : 'bg-hud-green'}`} />
              <span className="text-[10px] font-bold tracking-widest uppercase text-hud-green">
                {isRecording ? 'Listening...' : 'Connected'}
              </span>
            </div>
          )}

          <div className="flex flex-col items-center gap-1">
            <div className="text-[10px] text-hud-green/60 uppercase">Temp</div>
            <div className="w-12 h-1 bg-hud-green/20 rounded-full overflow-hidden">
              <div className="w-1/3 h-full bg-hud-green" />
            </div>
          </div>
        </div>
      </div>

      {/* Side Gauges */}
      <div className="fixed left-6 top-1/2 -translate-y-1/2 flex flex-col gap-8">
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="flex flex-col gap-1">
            <div className="w-1 h-8 bg-hud-green/20 rounded-full overflow-hidden">
              <motion.div 
                className="w-full bg-hud-green"
                animate={{ height: ['20%', '80%', '40%'] }}
                transition={{ duration: 2 + i, repeat: Infinity, ease: "easeInOut" }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="fixed right-6 top-1/2 -translate-y-1/2 flex flex-col gap-8 items-end">
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="flex flex-col gap-1 items-end">
            <div className="text-[8px] text-hud-green/40">SENS_{i}</div>
            <div className="w-8 h-1 bg-hud-green/20 rounded-full overflow-hidden">
              <motion.div 
                className="h-full bg-hud-green"
                animate={{ width: ['10%', '90%', '30%'] }}
                transition={{ duration: 1.5 + i, repeat: Infinity, ease: "easeInOut" }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
