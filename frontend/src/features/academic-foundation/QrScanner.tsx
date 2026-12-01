import { useEffect, useRef, useState } from 'react';

type Detector = { detect(source: CanvasImageSource): Promise<Array<{ rawValue: string }>> };
type DetectorConstructor = new (options: { formats: string[] }) => Detector;

/**
 * Reads a QR with the tablet camera. Uses the browser's BarcodeDetector when it exists and
 * falls back to jsQR (bundled, works offline on the school LAN). The text read is handed to
 * the server as-is: what the QR means is decided there, so the school's own QR can replace
 * EVAL's card later without touching this component.
 */
export function QrScanner({ onCode, onCancel }: { onCode: (code: string) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [manual, setManual] = useState('');

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const canvas = document.createElement('canvas');
    const stop = () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setProblem('Este dispositivo no permite usar la cámara aquí.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch {
        setProblem('No se pudo abrir la cámara. Revisa el permiso de cámara del navegador.');
        return;
      }
      if (stopped || !video.current) {
        stop();
        return;
      }
      video.current.srcObject = stream;
      await video.current.play().catch(() => undefined);
      const Native = (globalThis as { BarcodeDetector?: DetectorConstructor }).BarcodeDetector;
      const detector = Native ? new Native({ formats: ['qr_code'] }) : null;
      type Decode = (
        data: Uint8ClampedArray,
        width: number,
        height: number,
        options?: { inversionAttempts?: 'dontInvert' },
      ) => { data: string } | null;
      // jsQR is CommonJS: depending on the bundler the function is the module itself or its default export.
      const loaded = detector ? null : ((await import('jsqr')) as unknown as { default: Decode | { default: Decode } });
      const decode: Decode | null = loaded
        ? typeof loaded.default === 'function'
          ? loaded.default
          : loaded.default.default
        : null;
      const tick = async () => {
        if (stopped || !video.current) return;
        const element = video.current;
        let found: string | null = null;
        try {
          if (element.readyState >= 2 && element.videoWidth > 0) {
            if (detector) {
              found = (await detector.detect(element))[0]?.rawValue ?? null;
            } else if (decode) {
              const scale = Math.min(1, 640 / Math.max(element.videoWidth, element.videoHeight));
              canvas.width = Math.round(element.videoWidth * scale);
              canvas.height = Math.round(element.videoHeight * scale);
              const context = canvas.getContext('2d', { willReadFrequently: true });
              if (context) {
                context.drawImage(element, 0, 0, canvas.width, canvas.height);
                const image = context.getImageData(0, 0, canvas.width, canvas.height);
                found =
                  decode(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
              }
            }
          }
        } catch {
          /* keep scanning */
        }
        if (found && !stopped) {
          stop();
          onCode(found);
          return;
        }
        timer = setTimeout(() => void tick(), 200);
      };
      void tick();
    }
    void start();
    return stop;
  }, [onCode]);

  return (
    <div className="eval-qr-scanner space-y-3">
      {problem ? (
        <p
          role="alert"
          className="text-xs text-amber-200 bg-amber-500/10 border border-amber-400/30 rounded-lg px-3 py-2"
        >
          {problem}
        </p>
      ) : (
        <div className="relative overflow-hidden rounded-xl border border-white/20 bg-black aspect-square">
          <video
            ref={video}
            muted
            playsInline
            className="w-full h-full object-cover"
            aria-label="Vista de la cámara para leer tu tarjeta QR"
          />
          <div
            className="absolute inset-[18%] border-2 border-accent rounded-lg pointer-events-none"
            aria-hidden="true"
          />
        </div>
      )}
      <p className="text-[11px] text-slate-300 text-center">
        Acerca tu tarjeta a la cámara hasta que se lea el código.
      </p>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (manual.trim()) onCode(manual.trim());
        }}
      >
        <label htmlFor="eval-qr-manual" className="sr-only">
          Código de la tarjeta
        </label>
        <input
          id="eval-qr-manual"
          value={manual}
          onChange={(event) => setManual(event.target.value)}
          autoComplete="off"
          placeholder="¿Lector de códigos? Escanea aquí"
          className="flex-1 min-w-0 bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-accent"
        />
        <button type="submit" className="px-3 py-2 rounded-xl bg-white/15 text-xs font-semibold">
          Usar
        </button>
      </form>
      <button type="button" onClick={onCancel} className="w-full text-xs text-slate-300 underline">
        Cancelar
      </button>
    </div>
  );
}
