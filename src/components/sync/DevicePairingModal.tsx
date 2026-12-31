import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import QRCode from 'qrcode';
import {
  Camera,
  Check,
  Copy,
  Download,
  Laptop,
  Monitor,
  QrCode,
  ShieldCheck,
  Smartphone,
  Tablet,
  Upload,
  X,
} from 'lucide-react';
import { LocalDeviceIdentity, NearbyDeviceType, NearbyPairingBundle, PairedDevice } from '../../types';
import {
  buildPairedDeviceFromBundle,
  createPairingBundle,
  parsePairingBundle,
} from '../../lib/nearbySync';
import { downloadTextFile } from '../../lib/export';
import { MotionModal } from '../common/MotionModal';
import { BUTTON_TAP, SPRING_CONTROL } from '../../lib/motion';

interface DevicePairingModalProps {
  open: boolean;
  identity: LocalDeviceIdentity;
  existingDevices: PairedDevice[];
  onClose: () => void;
  onPairDevice: (device: PairedDevice) => Promise<void>;
  onStatus: (kind: 'ok' | 'error', text: string) => void;
}

function DeviceTypeIcon({ type, className = 'h-4 w-4' }: { type: NearbyDeviceType; className?: string }) {
  switch (type) {
    case 'phone':
      return <Smartphone className={className} />;
    case 'tablet':
      return <Tablet className={className} />;
    case 'desktop':
      return <Monitor className={className} />;
    default:
      return <Laptop className={className} />;
  }
}

type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => {
  detect: (source: ImageBitmapSource) => Promise<{ rawValue?: string }[]>;
};

export const DevicePairingModal: React.FC<DevicePairingModalProps> = ({
  open,
  identity,
  existingDevices,
  onClose,
  onPairDevice,
  onStatus,
}) => {
  const prefersReduced = useReducedMotion();
  const [tab, setTab] = useState<'show' | 'scan'>('show');
  const [bundle, setBundle] = useState<NearbyPairingBundle | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(600);

  // Scan / Paste state
  const [pasteInput, setPasteInput] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [pendingBundle, setPendingBundle] = useState<NearbyPairingBundle | null>(null);
  const [customDeviceName, setCustomDeviceName] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const cameraStartTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const stopCamera = () => {
    if (cameraStartTimerRef.current !== null) {
      window.clearTimeout(cameraStartTimerRef.current);
      cameraStartTimerRef.current = null;
    }
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const regenerateQr = async () => {
    try {
      const existingSecret = existingDevices[0]?.pairingSecret;
      const nextBundle = await createPairingBundle(identity, existingSecret);
      const serialized = JSON.stringify(nextBundle);
      const url = await QRCode.toDataURL(serialized, {
        width: 280,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#0B132B', light: '#FFFFFF' },
      });
      setBundle(nextBundle);
      setQrDataUrl(url);
      setSecondsLeft(600);
    } catch {
      onStatus('error', 'Could not generate QR pairing code on this browser.');
    }
  };

  useEffect(() => {
    if (open) {
      setTab('show');
      setPasteInput('');
      setParseError(null);
      setPendingBundle(null);
      setCameraError(null);
      void regenerateQr();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open || !bundle) return;
    const id = window.setInterval(() => {
      const rem = Math.max(0, Math.round((new Date(bundle.expiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(rem);
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, bundle]);

  const handleCopyCode = async () => {
    if (!bundle) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(bundle));
      setCopied(true);
      if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onStatus('error', 'Clipboard copy was blocked by the browser. Download the pairing file instead.');
    }
  };

  const handleDownloadBundle = () => {
    if (!bundle) return;
    downloadTextFile(
      JSON.stringify(bundle, null, 2),
      `lifedesk-pair-${identity.deviceName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`,
      'application/json'
    );
  };

  const validateAndStage = async (rawText: string) => {
    setParseError(null);
    const res = await parsePairingBundle(rawText);
    if (!res.valid || !res.bundle) {
      setParseError(res.error || 'Invalid pairing code.');
      return;
    }
    if (res.bundle.deviceId === identity.deviceId) {
      setParseError('This QR code belongs to this very device. Open it on your other device instead.');
      return;
    }
    stopCamera();
    setPendingBundle(res.bundle);
    setCustomDeviceName(res.bundle.deviceName);
  };

  const handleStartCamera = async () => {
    setCameraError(null);
    const BarcodeDetectorImpl = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor })
      .BarcodeDetector;
    if (!BarcodeDetectorImpl || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Live QR camera scanning is not supported in this browser. Upload a pairing file or paste the pairing code below.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      cameraStartTimerRef.current = window.setTimeout(() => {
        cameraStartTimerRef.current = null;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 50);
      const detector = new BarcodeDetectorImpl({ formats: ['qr_code'] });
      scanTimerRef.current = window.setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes[0]?.rawValue) {
            await validateAndStage(codes[0].rawValue);
          }
        } catch {
          // Ignore single frame decode failures
        }
      }, 350);
    } catch {
      setCameraError('Camera access was denied or unavailable. Use file upload or paste the pairing code instead.');
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    await validateAndStage(text);
  };

  const handleConfirmTrust = async () => {
    if (!pendingBundle) return;
    const device = buildPairedDeviceFromBundle({
      ...pendingBundle,
      deviceName: customDeviceName.trim() || pendingBundle.deviceName,
    });
    await onPairDevice(device);
    onStatus('ok', `Trusted and paired "${device.name}".`);
    onClose();
  };

  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <MotionModal open={open} onClose={onClose} maxWidthClass="sm:max-w-lg" ariaLabel="Pair trusted device">
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--accent-primary)]/15 text-[var(--accent-primary)] dark:text-[var(--accent-secondary)] shrink-0">
              <QrCode className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                Pair Trusted Device
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Scan or exchange a one-time QR pairing code — zero cloud account required.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] cursor-pointer"
            aria-label="Close pairing dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Segmented tabs */}
        <div className="relative inline-flex w-full rounded-lg bg-[var(--surface-elevated)] p-1">
          {(['show', 'scan'] as const).map((item) => {
            const active = tab === item;
            return (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setTab(item);
                  if (item === 'show') stopCamera();
                }}
                className={`relative flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer select-none ${
                  active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={prefersReduced ? undefined : 'pairing-tab-pill'}
                    transition={prefersReduced ? { duration: 0 } : SPRING_CONTROL}
                    className="absolute inset-0 rounded-md bg-[var(--surface-card)] shadow-sm"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">
                  {item === 'show' ? 'Show QR Code' : 'Scan / Add Device'}
                </span>
              </button>
            );
          })}
        </div>

        {tab === 'show' && (
          <div className="space-y-4">
            <div className="flex flex-col items-center rounded-xl border border-[var(--border-muted)] bg-[var(--input-background)]/70 p-5 text-center space-y-3">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="LifeDesk device pairing QR code"
                  className="h-56 w-56 rounded-xl bg-[var(--surface-card)] p-2 shadow-sm border border-[var(--border-muted)]"
                />
              ) : (
                <div className="flex h-56 w-56 items-center justify-center rounded-xl bg-[var(--surface-elevated)] text-xs text-[var(--text-secondary)]">
                  Generating QR…
                </div>
              )}

              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <DeviceTypeIcon type={identity.deviceType} className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                  {identity.deviceName}
                </div>
                <p className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                  {secondsLeft > 0 ? `Expires in ${mins}:${secs}` : 'Expired — regenerate below'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap justify-between gap-2">
              <button
                type="button"
                onClick={() => void regenerateQr()}
                className="min-h-[38px] rounded-lg border border-[var(--input-border)] px-3 py-1.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                New Code
              </button>
              <div className="flex flex-wrap gap-2">
                <motion.button
                  whileTap={BUTTON_TAP}
                  type="button"
                  onClick={() => void handleCopyCode()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--input-border)] px-3 py-1.5 text-xs font-medium text-[var(--text-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-[var(--color-success-text)]" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy Code'}
                </motion.button>
                <motion.button
                  whileTap={BUTTON_TAP}
                  type="button"
                  onClick={handleDownloadBundle}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Save Pair File
                </motion.button>
              </div>
            </div>
          </div>
        )}

        {tab === 'scan' && !pendingBundle && (
          <div className="space-y-3">
            {cameraActive ? (
              <div className="overflow-hidden rounded-xl border border-[var(--input-border)] bg-black relative">
                <video ref={videoRef} playsInline muted className="w-full h-56 object-cover" />
                <button
                  type="button"
                  onClick={stopCamera}
                  className="absolute right-2 top-2 rounded-lg bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white cursor-pointer"
                >
                  Stop Camera
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <motion.button
                  whileTap={BUTTON_TAP}
                  type="button"
                  onClick={() => void handleStartCamera()}
                  className="flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-[var(--input-border)] bg-[var(--input-background)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  <Camera className="h-4 w-4 text-[var(--accent-secondary)]" />
                  Scan QR with Camera
                </motion.button>
                <motion.button
                  whileTap={BUTTON_TAP}
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-[var(--input-border)] bg-[var(--input-background)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  <Upload className="h-4 w-4 text-[var(--accent-secondary)]" />
                  Import Pair File (.json)
                </motion.button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => void handleUploadFile(e)}
                  className="sr-only"
                />
              </div>
            )}

            {cameraError && (
              <p className="rounded-lg bg-[var(--accent-highlight)]/15 border border-[var(--accent-highlight)]/45 px-3 py-2 text-[11px] text-[var(--accent-highlight-text)]">
                {cameraError}
              </p>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[var(--text-strong)]">
                Or paste pairing code from the other device
              </label>
              <textarea
                rows={4}
                value={pasteInput}
                onChange={(e) => setPasteInput(e.target.value)}
                placeholder='{"app":"LifeDesk","kind":"nearby-pair",...}'
                className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-3 py-2 font-mono text-[11px] text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none"
              />
            </div>

            {parseError && (
              <p className="rounded-lg bg-[var(--color-error-soft)] border border-[var(--color-error-border)] px-3 py-2 text-xs text-[var(--color-error-text)]">
                {parseError}
              </p>
            )}

            <div className="flex justify-end">
              <motion.button
                whileTap={BUTTON_TAP}
                type="button"
                disabled={!pasteInput.trim()}
                onClick={() => void validateAndStage(pasteInput)}
                className="min-h-[38px] rounded-lg bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-medium text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-40 cursor-pointer"
              >
                Verify Device Code
              </motion.button>
            </div>
          </div>
        )}

        {tab === 'scan' && pendingBundle && (
          <div className="rounded-xl border border-[var(--color-success-border)] bg-[var(--color-success-soft)] p-4 space-y-3">
            <div className="flex items-center gap-2 text-[var(--color-success-text)] text-xs font-semibold">
              <ShieldCheck className="h-4 w-4" />
              Verified Pairing Code
            </div>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--surface-elevated)] text-[var(--text-strong)] border border-[var(--input-border)]">
                <DeviceTypeIcon type={pendingBundle.deviceType} className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <label className="block text-[11px] text-[var(--text-secondary)] mb-0.5">Friendly device name</label>
                <input
                  type="text"
                  maxLength={60}
                  value={customDeviceName}
                  onChange={(e) => setCustomDeviceName(e.target.value)}
                  className="w-full rounded-lg border border-[var(--input-border)] bg-[var(--app-background)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                />
              </div>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Type: <strong className="capitalize">{pendingBundle.deviceType}</strong> · Device ID:{' '}
              <span className="font-mono">{pendingBundle.deviceId.slice(0, 14)}…</span>
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingBundle(null)}
                className="min-h-[38px] rounded-lg border border-[var(--input-border)] px-3 py-1.5 text-xs font-medium text-[var(--text-strong)] cursor-pointer"
              >
                Back
              </button>
              <motion.button
                whileTap={BUTTON_TAP}
                type="button"
                onClick={() => void handleConfirmTrust()}
                className="min-h-[38px] rounded-lg bg-[var(--color-success)] px-4 py-1.5 text-xs font-medium text-[var(--color-success-fg)] hover:opacity-90 cursor-pointer"
              >
                Trust & Pair Device
              </motion.button>
            </div>
          </div>
        )}
      </div>
    </MotionModal>
  );
};
