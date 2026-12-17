import { useAstra } from './hooks/useAstra';
import { CameraView } from './components/CameraView';
import { HUDOverlay } from './components/HUDOverlay';

export default function App() {
  const { connect, isConnected, messages, isRecording, sendVideoFrame, videoStream } = useAstra();

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-black">
      {/* Background Camera Feed */}
      <CameraView onFrame={sendVideoFrame} isActive={isConnected} stream={videoStream} />

      {/* HUD Overlay UI */}
      <HUDOverlay 
        isConnected={isConnected} 
        messages={messages} 
        isRecording={isRecording} 
        onConnect={connect} 
      />

      {/* Ambient Audio Visualizer (Bottom) */}
      <div className="fixed bottom-0 left-0 right-0 h-1 flex items-end gap-px px-1 pointer-events-none">
        {Array.from({ length: 100 }).map((_, i) => (
          <div 
            key={i} 
            className="flex-1 bg-hud-green/20"
            style={{ 
              height: `${Math.random() * 100}%`,
              opacity: isRecording ? 0.5 : 0.1
            }} 
          />
        ))}
      </div>
    </main>
  );
}
