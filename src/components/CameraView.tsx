import React, { useRef, useEffect } from 'react';

interface CameraViewProps {
  onFrame: (base64: string) => void;
  isActive: boolean;
  stream: MediaStream | null;
}

export const CameraView: React.FC<CameraViewProps> = ({ onFrame, isActive, stream }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (isActive && stream && videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [isActive, stream]);

  useEffect(() => {
    if (!isActive || !stream) return;

    const interval = setInterval(() => {
      if (videoRef.current && canvasRef.current) {
        const context = canvasRef.current.getContext('2d');
        if (context) {
          context.drawImage(videoRef.current, 0, 0, 320, 240);
          const base64 = canvasRef.current.toDataURL('image/jpeg', 0.5).split(',')[1];
          onFrame(base64);
        }
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [isActive, stream, onFrame]);

  return (
    <div className="fixed inset-0 z-0 bg-black">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="w-full h-full object-cover opacity-60 grayscale brightness-75 contrast-125"
      />
      <canvas ref={canvasRef} width={320} height={240} className="hidden" />
      <div className="scanline" />
    </div>
  );
};
