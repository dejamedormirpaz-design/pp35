import React, { useEffect, useState } from 'react';
import type { RealtimeMixdownStatus } from '../../engine/AudioEngine';
import type { PortastudioHardwareConfig } from '../../machines/MachineHardwareConfig';
import { TASCAM_244_HARDWARE_CONFIG } from '../../machines/tascam244/Tascam244Config';
import { ExternalStereoSupport, StereoTrackPair } from '../../session/ExternalMixdown';
import { listExternalMixdownsFromDb, saveExternalMixdownToDb } from '../../session/SessionPersistence';

interface MixdownDialogProps {
  open: boolean;
  hardwareConfig?: PortastudioHardwareConfig;
  realtimeStatus?: RealtimeMixdownStatus;
  onGetRealtimeStatus?: () => RealtimeMixdownStatus;
  automationActiveCount?: number;
  automationEnabled?: boolean;
  onClose: () => void;
  onRenderMixdown: (deviceUsed: string) => {
    wavBlob: Blob;
    externalSupport: ExternalStereoSupport;
  };
  onStartRealtimeMixdown?: () => { ok: boolean; error?: string };
  onStopRealtimeMixdown?: (deviceUsed: string) => {
    ok: boolean;
    error?: string;
    wavBlob?: Blob;
    externalSupport?: ExternalStereoSupport;
    durationSeconds: number;
  };
  onPlayTransport?: () => Promise<void> | void;
  onStopTransport?: () => void;
  onReRecordExternalToTracks: (
    support: ExternalStereoSupport,
    pair: StereoTrackPair
  ) => { tracksWritten: [number, number] };
}

export const MixdownDialog: React.FC<MixdownDialogProps> = ({
  open,
  hardwareConfig = TASCAM_244_HARDWARE_CONFIG,
  realtimeStatus,
  onGetRealtimeStatus,
  automationActiveCount = 0,
  automationEnabled = false,
  onClose,
  onRenderMixdown,
  onStartRealtimeMixdown,
  onStopRealtimeMixdown,
  onPlayTransport,
  onStopTransport,
  onReRecordExternalToTracks,
}) => {
  const [mode, setMode] = useState<'offline' | 'realtime'>('offline');
  const [deviceUsed, setDeviceUsed] = useState('Grabador Estéreo CrO₂ (Soporte Externo)');
  const [savedSupports, setSavedSupports] = useState<ExternalStereoSupport[]>([]);
  const [targetPair, setTargetPair] = useState<StereoTrackPair>('1-2');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastDownloadUrl, setLastDownloadUrl] = useState<string | null>(null);
  const [liveRt, setLiveRt] = useState<RealtimeMixdownStatus>(
    () =>
      realtimeStatus ?? {
        recording: false,
        durationSeconds: 0,
        sampleCount: 0,
        hasRecordedTake: false,
      }
  );

  useEffect(() => {
    if (realtimeStatus) {
      setLiveRt(realtimeStatus);
    }
  }, [realtimeStatus]);

  useEffect(() => {
    if (!open || !onGetRealtimeStatus) return;
    setLiveRt(onGetRealtimeStatus());
    if (!liveRt.recording) return;
    const timer = window.setInterval(() => {
      setLiveRt(onGetRealtimeStatus());
    }, 150);
    return () => window.clearInterval(timer);
  }, [open, liveRt.recording, onGetRealtimeStatus]);

  useEffect(() => {
    if (!open) return;
    void listExternalMixdownsFromDb().then(setSavedSupports).catch(() => {});
  }, [open]);

  useEffect(() => {
    return () => {
      if (lastDownloadUrl) URL.revokeObjectURL(lastDownloadUrl);
    };
  }, [lastDownloadUrl]);

  if (!open) return null;

  const persistSupportAndDownload = async (wavBlob: Blob, support: ExternalStereoSupport, note: string) => {
    await saveExternalMixdownToDb(support);
    const updated = await listExternalMixdownsFromDb();
    setSavedSupports(updated);

    if (lastDownloadUrl) URL.revokeObjectURL(lastDownloadUrl);
    const url = URL.createObjectURL(wavBlob);
    setLastDownloadUrl(url);
    setErrorMsg(null);
    setStatusMsg(note);
  };

  const handleExportOffline = async () => {
    const res = onRenderMixdown(deviceUsed);
    await persistSupportAndDownload(
      res.wavBlob,
      res.externalSupport,
      `Mixdown offline exportado (${res.externalSupport.durationSeconds.toFixed(1)} s) y guardado como soporte externo.`
    );
  };

  const handleStartRealtime = async (autoPlay: boolean) => {
    if (!onStartRealtimeMixdown) return;
    setErrorMsg(null);
    const res = onStartRealtimeMixdown();
    if (!res.ok) {
      setErrorMsg(res.error ?? 'No se pudo iniciar la captura en tiempo real.');
      return;
    }
    setStatusMsg(
      autoPlay
        ? 'Captura en tiempo real activa y transporte en PLAY. Mové faders, panes o FX en vivo.'
        : 'Captura de mezcla en tiempo real armada. Pulsá PLAY para grabar el pasaje.'
    );
    if (autoPlay) {
      await onPlayTransport?.();
    }
  };

  const handleStopRealtime = async () => {
    if (!onStopRealtimeMixdown) return;
    onStopTransport?.();
    const res = onStopRealtimeMixdown(deviceUsed);
    if (!res.ok || !res.wavBlob || !res.externalSupport) {
      setErrorMsg(res.error ?? 'No se capturó audio durante la toma en tiempo real.');
      return;
    }
    await persistSupportAndDownload(
      res.wavBlob,
      res.externalSupport,
      `Mixdown en tiempo real capturado (${res.durationSeconds.toFixed(2)} s) y listo para descargar.`
    );
  };

  const handleReimport = (support: ExternalStereoSupport) => {
    try {
      const res = onReRecordExternalToTracks(support, targetPair);
      setErrorMsg(null);
      setStatusMsg(
        `Soporte externo "${support.title}" regrabado en pistas mono ${res.tracksWritten[0]} y ${res.tracksWritten[1]} (Gen 2).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo regrabar sobre el cassette actual.');
    }
  };

  const nrLabel =
    hardwareConfig.noiseReduction.system === 'dolby-c'
      ? 'Dolby C Type II'
      : hardwareConfig.noiseReduction.system === 'dolby-b'
      ? 'Dolby B'
      : 'DBX';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mixdown-dialog-title"
      style={{ backgroundColor: 'var(--case-modal-backdrop)' }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        style={{ color: 'var(--case-ink)' }}
        className="case-chassis w-full max-w-xl p-5 max-h-[90vh] overflow-y-auto"
      >
        <div
          style={{ borderColor: 'var(--case-border-muted)' }}
          className="flex items-center justify-between pb-3 border-b"
        >
          <h2 id="mixdown-dialog-title" className="text-base font-display font-bold">
            Mixdown Estéreo (Offline / Tiempo Real)
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="case-drawn-btn px-2.5 py-1 text-xs font-mono cursor-pointer"
          >
            Cerrar
          </button>
        </div>

        <p style={{ color: 'var(--case-ink-muted)' }} className="mt-3 text-xs leading-relaxed">
          Renderizá la mezcla estéreo completa del {hardwareConfig.identity.shortName} (cinta + {nrLabel} + mixer + EQ + FX + master
          {automationEnabled && automationActiveCount > 0
            ? ` + ${automationActiveCount} pistas de automatización`
            : ''}
          ) a WAV 24-bit / 48 kHz y guardala como soporte estéreo externo.
        </p>

        {/* Mode Selector */}
        {onStartRealtimeMixdown && onStopRealtimeMixdown && (
          <div className="mt-3 case-well grid grid-cols-2 gap-1 p-1">
            <button
              type="button"
              data-testid="mixdown-mode-offline-btn"
              onClick={() => setMode('offline')}
              style={
                mode === 'offline'
                  ? { backgroundColor: 'var(--case-accent)', color: 'var(--case-accent-ink)' }
                  : { color: 'var(--case-well-muted)' }
              }
              className="px-3 py-1.5 text-xs font-bold rounded-[2px] cursor-pointer"
            >
              Mixdown Offline (Instantáneo)
            </button>
            <button
              type="button"
              data-testid="mixdown-mode-realtime-btn"
              onClick={() => setMode('realtime')}
              style={
                mode === 'realtime'
                  ? { backgroundColor: 'var(--case-accent)', color: 'var(--case-accent-ink)' }
                  : { color: 'var(--case-well-muted)' }
              }
              className="px-3 py-1.5 text-xs font-bold rounded-[2px] cursor-pointer"
            >
              Mixdown Tiempo Real {liveRt.recording ? '●' : ''}
            </button>
          </div>
        )}

        <div className="case-panel mt-3 flex flex-col gap-2.5 p-3">
          <label className="text-xs font-mono">
            Dispositivo externo registrado
            <input
              type="text"
              value={deviceUsed}
              onChange={(e) => setDeviceUsed(e.target.value)}
              className="case-input mt-1 w-full px-2.5 py-1.5 text-xs"
            />
          </label>

          {mode === 'offline' ? (
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <button
                type="button"
                data-testid="export-offline-mixdown-btn"
                onClick={() => void handleExportOffline()}
                className="case-drawn-btn-accent px-4 py-2 text-xs font-bold cursor-pointer"
              >
                Exportar Mixdown Offline
              </button>
              {lastDownloadUrl && (
                <a
                  href={lastDownloadUrl}
                  download={`${hardwareConfig.identity.machineId}-mixdown.wav`}
                  style={{
                    backgroundColor: 'var(--case-ok)',
                    color: 'var(--case-ok-ink)',
                    borderColor: 'var(--case-border)',
                  }}
                  className="px-3 py-2 text-xs font-mono font-semibold border-[1.5px] rounded-[3px]"
                >
                  Descargar WAV
                </a>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="case-well px-3 py-2 flex items-center justify-between text-xs font-mono tabular-nums">
                <span style={{ color: liveRt.recording ? 'var(--case-danger)' : 'var(--case-well-muted)' }} className="font-bold">
                  {liveRt.recording ? 'CAPTURANDO EN VIVO' : 'EN ESPERA'}
                </span>
                <span data-testid="realtime-mixdown-timer" className="font-bold">
                  {liveRt.durationSeconds.toFixed(2)} s · {liveRt.sampleCount} muestras
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!liveRt.recording ? (
                  <>
                    <button
                      type="button"
                      data-testid="start-realtime-mixdown-play-btn"
                      onClick={() => void handleStartRealtime(true)}
                      className="case-drawn-btn-accent px-3 py-1.5 text-xs font-bold cursor-pointer"
                    >
                      Grabar Mixdown + Play
                    </button>
                    <button
                      type="button"
                      data-testid="arm-realtime-mixdown-btn"
                      onClick={() => void handleStartRealtime(false)}
                      className="case-drawn-btn px-3 py-1.5 text-xs font-mono font-semibold cursor-pointer"
                    >
                      Solo Armar Captura
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    data-testid="stop-realtime-mixdown-btn"
                    onClick={() => void handleStopRealtime()}
                    style={{
                      backgroundColor: 'var(--case-danger)',
                      color: 'var(--case-danger-ink)',
                      borderColor: 'var(--case-border)',
                    }}
                    className="px-3 py-1.5 text-xs font-bold border-[1.5px] rounded-[3px] cursor-pointer"
                  >
                    Detener y Finalizar WAV
                  </button>
                )}

                {lastDownloadUrl && (
                  <a
                    href={lastDownloadUrl}
                    download={`${hardwareConfig.identity.machineId}-mixdown-realtime.wav`}
                    style={{
                      backgroundColor: 'var(--case-ok)',
                      color: 'var(--case-ok-ink)',
                      borderColor: 'var(--case-border)',
                    }}
                    className="px-3 py-1.5 text-xs font-mono font-semibold border-[1.5px] rounded-[3px]"
                  >
                    Descargar WAV
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Saved External Supports */}
        <div
          style={{ borderColor: 'var(--case-border-muted)' }}
          className="mt-4 pt-3 border-t"
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-display font-bold">
              Soportes estéreos externos guardados
            </span>
            <label
              style={{ color: 'var(--case-ink-muted)' }}
              className="flex items-center gap-1.5 text-[11px] font-mono"
            >
              <span>Destino al regrabar:</span>
              <select
                value={targetPair}
                onChange={(e) => setTargetPair(e.target.value as StereoTrackPair)}
                className="case-select px-1.5 py-0.5 text-xs"
              >
                <option value="1-2">Pistas 1 + 2</option>
                <option value="3-4">Pistas 3 + 4</option>
              </select>
            </label>
          </div>

          {savedSupports.length === 0 ? (
            <p style={{ color: 'var(--case-ink-muted)' }} className="text-xs py-2">
              Todavía no hay soportes estéreos externos guardados.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {savedSupports.map((sup) => (
                <div
                  key={sup.id}
                  className="case-panel p-2.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-xs font-semibold">{sup.title}</div>
                    <div
                      style={{ color: 'var(--case-ink-muted)' }}
                      className="text-[11px] font-mono tabular-nums"
                    >
                      {sup.deviceUsed} · {sup.durationSeconds.toFixed(1)} s
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleReimport(sup)}
                    className="case-drawn-btn-accent px-3 py-1.5 text-[11px] font-mono font-bold cursor-pointer"
                  >
                    Regrabar en {targetPair === '1-2' ? 'P1+P2' : 'P3+P4'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {errorMsg && (
          <p
            style={{ color: 'var(--case-danger)' }}
            className="case-panel mt-3 text-xs font-mono px-3 py-2 font-semibold"
          >
            {errorMsg}
          </p>
        )}

        {statusMsg && (
          <p
            style={{ color: 'var(--case-ok)' }}
            className="case-panel mt-3 text-xs font-mono px-3 py-2 font-semibold"
          >
            {statusMsg}
          </p>
        )}
      </div>
    </div>
  );
};
