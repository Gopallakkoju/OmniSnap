import { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, Upload, X } from 'lucide-react';

interface LiveCameraModalProps {
  open: boolean;
  onClose: () => void;
  onCaptureFile: (file: File) => void;
  onFallbackFilePick: () => void;
}

export function LiveCameraModal({
  open,
  onClose,
  onCaptureFile,
  onFallbackFilePick,
}: LiveCameraModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  useEffect(() => {
    if (!open) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      return;
    }

    let cancelled = false;

    async function startCamera() {
      setIsStarting(true);
      setCameraError(null);

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Live camera streaming is not supported in this browser context. You can still upload or capture an image file directly.'
        );
        setIsStarting(false);
        return;
      }

      try {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1600 },
            height: { ideal: 1200 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (err: unknown) {
        if (!cancelled) {
          const msg =
            err instanceof Error ? err.message : 'Camera permission was denied.';
          setCameraError(
            `Unable to start live camera (${msg}). You can upload a photo from your device instead.`
          );
        }
      } finally {
        if (!cancelled) {
          setIsStarting(false);
        }
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [open, facingMode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `camera-snap-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        onCaptureFile(file);
        onClose();
      },
      'image/jpeg',
      0.92
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Live Camera Capture"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-[14px] border border-[#27272A] bg-[#111115] overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#27272A]">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#6366F1]" />
            <h2 className="text-sm font-semibold text-[#F4F4F6]">
              Live Camera Capture
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close camera modal"
            className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#F4F4F6] hover:bg-[#18181D] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {cameraError ? (
            <div className="rounded-[14px] border border-[#27272A] bg-[#09090B] p-6 text-center space-y-4">
              <p className="text-xs text-[#A1A1AA] leading-relaxed">
                {cameraError}
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onFallbackFilePick();
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#6366F1] rounded-lg hover:bg-[#5558E6] transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Choose Photo From Device</span>
              </button>
            </div>
          ) : (
            <>
              <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden border border-[#27272A] bg-[#09090B] flex items-center justify-center">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                {isStarting && (
                  <div className="absolute inset-0 flex items-center justify-center bg-[#09090B]/80 text-xs text-[#A1A1AA]">
                    Starting camera...
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setFacingMode((prev) =>
                      prev === 'environment' ? 'user' : 'environment'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#A1A1AA] bg-[#18181D] border border-[#27272A] rounded-lg hover:text-[#F4F4F6] hover:border-[#3F3F46] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Switch Camera</span>
                </button>

                <button
                  type="button"
                  disabled={isStarting}
                  onClick={handleCapture}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#10B981] rounded-lg hover:bg-[#059669] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Capture &amp; Analyze</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
