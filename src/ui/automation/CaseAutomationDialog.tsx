import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CassetteState } from '../../cassette/Cassette';
import type { EngineLiveTelemetry } from '../../engine/AudioEngine';
import {
  PortastudioHardwareConfig,
  resolveSignalArchitecture,
} from '../../machines/MachineHardwareConfig';
import {
  AutomationLane,
  AutomationMode,
  AutomationTargetKey,
  CaseAutomationState,
  ChannelAutomationParam,
  describeAutomationTarget,
  evaluateAutomationLaneAt,
  makeChannelAutomationTarget,
} from '../../session/CaseAutomation';
import type { Tascam244Session } from '../../session/Session';

interface CaseAutomationDialogProps {
  open: boolean;
  automation: CaseAutomationState;
  session: Tascam244Session;
  cassette: CassetteState;
  hardwareConfig: PortastudioHardwareConfig;
  subscribeLiveTelemetry?: (cb: (live: EngineLiveTelemetry) => void) => () => void;
  onClose: () => void;
  onSetAutomationEnabled: (enabled: boolean) => void;
  onSetAutomationMode: (mode: AutomationMode) => void;
  onSetAutomationTouch: (target: AutomationTargetKey, touched: boolean) => void;
  onUpsertAutomationPoint: (
    target: AutomationTargetKey,
    positionMeters: number,
    value: number
  ) => void;
  onRemoveAutomationPoint: (target: AutomationTargetKey, pointId: string) => void;
  onClearAutomationLane: (target: AutomationTargetKey) => void;
  onSetAutomationLaneConfig: (
    target: AutomationTargetKey,
    patch: { bypassed?: boolean; mode?: 'inherit' | AutomationMode }
  ) => void;
}

const MODES: readonly { id: AutomationMode; label: string }[] = [
  { id: 'off', label: 'OFF' },
  { id: 'read', label: 'READ' },
  { id: 'write', label: 'WRITE' },
  { id: 'touch', label: 'TOUCH' },
  { id: 'latch', label: 'LATCH' },
];

export const CaseAutomationDialog: React.FC<CaseAutomationDialogProps> = ({
  open,
  automation,
  session,
  cassette,
  hardwareConfig,
  subscribeLiveTelemetry,
  onClose,
  onSetAutomationEnabled,
  onSetAutomationMode,
  onSetAutomationTouch,
  onUpsertAutomationPoint,
  onRemoveAutomationPoint,
  onClearAutomationLane,
  onSetAutomationLaneConfig,
}) => {
  const [selectedTarget, setSelectedTarget] = useState<AutomationTargetKey>('ch:1:fader');
  const [livePosMeters, setLivePosMeters] = useState<number>(session.transport.positionMeters);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    setLivePosMeters(session.transport.positionMeters);
  }, [session.transport.positionMeters]);

  useEffect(() => {
    if (!open || !subscribeLiveTelemetry) return;
    return subscribeLiveTelemetry((live) => {
      setLivePosMeters(live.transport.positionMeters);
    });
  }, [open, subscribeLiveTelemetry]);

  const signalArch = useMemo(
    () => resolveSignalArchitecture(hardwareConfig),
    [hardwareConfig]
  );

  const availableTargets = useMemo<AutomationTargetKey[]>(() => {
    const chCount = session.mixer.channels.length;
    const params: ChannelAutomationParam[] = [
      'fader',
      'pan',
      'mute',
      'auxGain',
      ...(signalArch.auxSends >= 2 ? (['aux2Gain'] as const) : []),
      'eqLowMidGainDb',
      'eqMidHighGainDb',
    ];
    const list: AutomationTargetKey[] = [];
    for (let ch = 1; ch <= chCount; ch++) {
      for (const p of params) {
        list.push(makeChannelAutomationTarget(ch, p));
      }
    }
    list.push('master:fader');
    list.push('auxReturn:gain');
    return list;
  }, [session.mixer.channels.length, signalArch.auxSends]);

  useEffect(() => {
    if (!availableTargets.includes(selectedTarget)) {
      setSelectedTarget('ch:1:fader');
    }
  }, [availableTargets, selectedTarget]);

  const activeLane: AutomationLane | undefined = useMemo(
    () => automation.lanes.find((l) => l.target === selectedTarget),
    [automation.lanes, selectedTarget]
  );
  const targetMeta = useMemo(
    () => describeAutomationTarget(selectedTarget),
    [selectedTarget]
  );

  const nominalSpeedMps = Math.max(
    0.001,
    ((session.transport.tapeSpeedIps ?? hardwareConfig.tapeSpeed.nominalSpeedIps) / 3.75) *
      0.09525
  );

  const maxRecordedMeters = useMemo(() => {
    let m = 0;
    for (const tr of session.tracks) {
      for (const r of tr.recordings) {
        if (r.endPosition > m) m = r.endPosition;
      }
    }
    for (const lane of automation.lanes) {
      for (const pt of lane.points) {
        if (pt.positionMeters > m) m = pt.positionMeters;
      }
    }
    return m;
  }, [session.tracks, automation.lanes]);

  const spanMeters = Math.min(
    Math.max(1, cassette.totalLengthMeters),
    Math.max(maxRecordedMeters * 1.15, livePosMeters * 1.05, nominalSpeedMps * 22)
  );

  const currentLiveValue = useMemo(() => {
    if (selectedTarget === 'master:fader') return session.mixer.masterFader;
    if (selectedTarget === 'auxReturn:gain') {
      const ret = session.universalRouting?.returns?.find((r) => r.id === 'return-1');
      return ret ? ret.volume : 1;
    }
    if (selectedTarget.startsWith('ch:')) {
      const parts = selectedTarget.split(':');
      const idx = Number(parts[1]) - 1;
      const param = parts[2] as ChannelAutomationParam;
      const ch = session.mixer.channels[idx];
      if (!ch) return targetMeta.defaultValue;
      if (param === 'fader') return ch.fader;
      if (param === 'pan') return ch.pan;
      if (param === 'mute') return ch.mute ? 1 : 0;
      if (param === 'auxGain') return ch.auxGain;
      if (param === 'aux2Gain') return ch.aux2Gain ?? 0;
      if (param === 'eqLowMidGainDb') return ch.eqLowMidGainDb;
      if (param === 'eqMidHighGainDb') return ch.eqMidHighGainDb;
    }
    return targetMeta.defaultValue;
  }, [selectedTarget, session.mixer, session.universalRouting, targetMeta.defaultValue]);

  if (!open) return null;

  const isTouched = Boolean(automation.touchedTargets?.[selectedTarget]);
  const evaluatedAtPlayhead = activeLane
    ? evaluateAutomationLaneAt(activeLane, livePosMeters)
    : null;

  const svgWidth = 640;
  const svgHeight = 160;
  const valueToY = (val: number) => {
    const norm = (val - targetMeta.min) / Math.max(1e-6, targetMeta.max - targetMeta.min);
    return svgHeight - 12 - Math.max(0, Math.min(1, norm)) * (svgHeight - 24);
  };
  const metersToX = (m: number) =>
    10 + (Math.max(0, Math.min(spanMeters, m)) / Math.max(0.01, spanMeters)) * (svgWidth - 20);

  const buildCurvePath = () => {
    const pts = activeLane?.points ?? [];
    if (pts.length === 0) return '';
    const cmds: string[] = [];
    const firstX = metersToX(0);
    const firstY = valueToY(pts[0].value);
    cmds.push(`M ${firstX.toFixed(1)} ${firstY.toFixed(1)}`);
    for (let i = 0; i < pts.length; i++) {
      const px = metersToX(pts[i].positionMeters);
      const py = valueToY(pts[i].value);
      if (targetMeta.stepCurve && i > 0) {
        const prevY = valueToY(pts[i - 1].value);
        cmds.push(`L ${px.toFixed(1)} ${prevY.toFixed(1)}`);
      }
      cmds.push(`L ${px.toFixed(1)} ${py.toFixed(1)}`);
    }
    const lastY = valueToY(pts[pts.length - 1].value);
    cmds.push(`L ${metersToX(spanMeters).toFixed(1)} ${lastY.toFixed(1)}`);
    return cmds.join(' ');
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const el = svgRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const relY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const posMeters = relX * spanMeters;
    const rawVal =
      targetMeta.min + (1 - relY) * (targetMeta.max - targetMeta.min);
    onUpsertAutomationPoint(selectedTarget, posMeters, rawVal);
  };

  const formatTargetValue = (val: number) => {
    if (targetMeta.stepCurve) return val >= 0.5 ? 'ON' : 'OFF';
    if (targetMeta.unit === 'dB') return `${val >= 0 ? '+' : ''}${val.toFixed(1)} dB`;
    if (selectedTarget.endsWith(':pan')) {
      return Math.abs(val) < 0.03
        ? 'C'
        : val < 0
        ? `L${Math.round(Math.abs(val) * 100)}`
        : `R${Math.round(val * 100)}`;
    }
    return `${Math.round(val * 100)}%`;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="case-auto-title"
      style={{ backgroundColor: 'var(--case-modal-backdrop)' }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        style={{ color: 'var(--case-ink)' }}
        className="case-chassis w-full max-w-4xl p-5 max-h-[92vh] overflow-y-auto"
        data-testid="case-automation-dialog"
      >
        <div
          style={{ borderColor: 'var(--case-border-muted)' }}
          className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b"
        >
          <div>
            <h2 id="case-auto-title" className="text-base font-display font-bold">
              C.A.S.E. Automation System · {hardwareConfig.identity.shortName}
            </h2>
            <p style={{ color: 'var(--case-ink-muted)' }} className="text-[11px] font-mono">
              Anclada a posición física de cinta (metros) · Reproducción idéntica en tiempo real y mixdown offline
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="case-drawn-btn px-2.5 py-1 text-xs font-mono cursor-pointer"
          >
            Cerrar
          </button>
        </div>

        {/* Global Controls */}
        <div className="mt-3 case-panel p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="auto-global-enable-btn"
              aria-pressed={automation.enabled}
              onClick={() => onSetAutomationEnabled(!automation.enabled)}
              style={
                automation.enabled
                  ? {
                      backgroundColor: 'var(--case-ok)',
                      color: 'var(--case-ok-ink)',
                      borderColor: 'var(--case-border)',
                    }
                  : undefined
              }
              className="case-drawn-btn px-3 py-1.5 text-xs font-mono font-bold cursor-pointer whitespace-nowrap"
            >
              {automation.enabled ? 'AUTOMATIZACIÓN: ON' : 'AUTOMATIZACIÓN: OFF'}
            </button>

            <div className="case-well flex items-center gap-1 p-1" role="group" aria-label="Modo global de automatización">
              {MODES.map((m) => {
                const active = automation.globalMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    data-testid={`auto-mode-${m.id}-btn`}
                    aria-pressed={active}
                    onClick={() => onSetAutomationMode(m.id)}
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--case-accent)',
                            color: 'var(--case-accent-ink)',
                          }
                        : { color: 'var(--case-well-muted)' }
                    }
                    className="px-2.5 py-1 text-[11px] font-mono font-bold rounded-[2px] cursor-pointer whitespace-nowrap"
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ color: 'var(--case-ink-muted)' }} className="text-[11px] font-mono tabular-nums">
            {automation.lanes.filter((l) => l.points.length > 0).length} pistas activas · Posición{' '}
            {livePosMeters.toFixed(2)} m ({(livePosMeters / nominalSpeedMps).toFixed(1)} s)
          </div>
        </div>

        {/* Lane Selector & Actions */}
        <div className="mt-3 case-panel p-3 flex flex-col gap-3">
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2 items-end">
            <label style={{ color: 'var(--case-ink-muted)' }} className="text-[11px] font-mono">
              Parámetro / Pista de automatización
              <select
                data-testid="auto-lane-select"
                value={selectedTarget}
                onChange={(e) => setSelectedTarget(e.target.value as AutomationTargetKey)}
                className="case-select mt-1 w-full px-2 py-1.5 text-xs"
              >
                {availableTargets.map((t) => {
                  const lane = automation.lanes.find((l) => l.target === t);
                  const desc = describeAutomationTarget(t);
                  const count = lane?.points.length ?? 0;
                  return (
                    <option key={t} value={t}>
                      {desc.label}
                      {count > 0 ? ` (${count} pts${lane?.bypassed ? ' · BYPASS' : ''})` : ''}
                    </option>
                  );
                })}
              </select>
            </label>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-testid="auto-touch-hold-btn"
                onPointerDown={() => onSetAutomationTouch(selectedTarget, true)}
                onPointerUp={() => onSetAutomationTouch(selectedTarget, false)}
                onPointerLeave={() => {
                  if (isTouched) onSetAutomationTouch(selectedTarget, false);
                }}
                onClick={() => onSetAutomationTouch(selectedTarget, !isTouched)}
                style={
                  isTouched
                    ? {
                        backgroundColor: 'var(--case-danger)',
                        color: 'var(--case-danger-ink)',
                      }
                    : undefined
                }
                className="case-drawn-btn px-2.5 py-1.5 text-[11px] font-mono font-bold cursor-pointer whitespace-nowrap"
              >
                {isTouched ? 'TOUCH ACTIVO' : 'Touch Fader'}
              </button>
              <button
                type="button"
                data-testid="auto-capture-point-btn"
                onClick={() =>
                  onUpsertAutomationPoint(selectedTarget, livePosMeters, currentLiveValue)
                }
                className="case-drawn-btn-accent px-2.5 py-1.5 text-[11px] font-mono font-bold cursor-pointer whitespace-nowrap"
              >
                Capturar punto ({formatTargetValue(currentLiveValue)})
              </button>
              <button
                type="button"
                data-testid="auto-clear-lane-btn"
                disabled={!activeLane || activeLane.points.length === 0}
                onClick={() => onClearAutomationLane(selectedTarget)}
                style={{ color: 'var(--case-danger)' }}
                className="case-drawn-btn px-2.5 py-1.5 text-[11px] font-mono cursor-pointer disabled:opacity-45 whitespace-nowrap"
              >
                Limpiar pista
              </button>
            </div>
          </div>

          {/* Per-lane Mode & Bypass */}
          <div
            style={{ borderColor: 'var(--case-border-muted)' }}
            className="pt-2 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono"
          >
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5">
                <span style={{ color: 'var(--case-ink-muted)' }}>Modo pista:</span>
                <select
                  data-testid="auto-lane-mode-select"
                  value={activeLane?.mode ?? 'inherit'}
                  disabled={!activeLane}
                  onChange={(e) =>
                    onSetAutomationLaneConfig(selectedTarget, {
                      mode: e.target.value as 'inherit' | AutomationMode,
                    })
                  }
                  className="case-select px-1.5 py-0.5 text-[11px]"
                >
                  <option value="inherit">Heredar global ({automation.globalMode.toUpperCase()})</option>
                  {MODES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                disabled={!activeLane}
                aria-pressed={Boolean(activeLane?.bypassed)}
                onClick={() =>
                  onSetAutomationLaneConfig(selectedTarget, {
                    bypassed: !activeLane?.bypassed,
                  })
                }
                className="case-drawn-btn px-2 py-0.5 text-[11px] font-mono cursor-pointer disabled:opacity-45"
              >
                {activeLane?.bypassed ? 'Bypass: SÍ' : 'Bypass: NO'}
              </button>
            </div>

            <div className="tabular-nums">
              Valor actual consola: <strong>{formatTargetValue(currentLiveValue)}</strong>
              {evaluatedAtPlayhead !== null && (
                <>
                  {' '}
                  · Curva en playhead: <strong>{formatTargetValue(evaluatedAtPlayhead)}</strong>
                </>
              )}
            </div>
          </div>

          {/* Interactive SVG Envelope Canvas */}
          <div className="case-well p-2">
            <div
              style={{ color: 'var(--case-well-muted)' }}
              className="flex items-center justify-between text-[10px] font-mono mb-1"
            >
              <span>Clic en el gráfico para añadir o actualizar un punto de curva</span>
              <span>
                Rango: {formatTargetValue(targetMeta.min)} .. {formatTargetValue(targetMeta.max)}
              </span>
            </div>
            <svg
              ref={svgRef}
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              onClick={handleSvgClick}
              data-testid="auto-curve-svg"
              className="w-full h-36 cursor-crosshair select-none rounded-[2px] bg-[#14171c]"
            >
              {/* Horizontal reference lines */}
              <line x1={10} y1={12} x2={svgWidth - 10} y2={12} stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
              <line x1={10} y1={svgHeight / 2} x2={svgWidth - 10} y2={svgHeight / 2} stroke="rgba(255,255,255,0.16)" strokeDasharray="3 3" strokeWidth="1" />
              <line x1={10} y1={svgHeight - 12} x2={svgWidth - 10} y2={svgHeight - 12} stroke="rgba(255,255,255,0.12)" strokeWidth="1" />

              {/* Curve path */}
              {activeLane && activeLane.points.length > 0 && (
                <path
                  d={buildCurvePath()}
                  fill="none"
                  stroke={activeLane.bypassed ? '#6b7280' : '#f59e0b'}
                  strokeWidth="2.2"
                />
              )}

              {/* Breakpoint nodes */}
              {(activeLane?.points ?? []).map((pt) => (
                <circle
                  key={pt.id}
                  cx={metersToX(pt.positionMeters)}
                  cy={valueToY(pt.value)}
                  r="4.2"
                  fill="#fbbf24"
                  stroke="#111318"
                  strokeWidth="1.4"
                />
              ))}

              {/* Playhead indicator */}
              <line
                x1={metersToX(livePosMeters)}
                y1={4}
                x2={metersToX(livePosMeters)}
                y2={svgHeight - 4}
                stroke="#ef4444"
                strokeWidth="1.8"
              />
            </svg>
          </div>

          {/* Breakpoints Table */}
          {activeLane && activeLane.points.length > 0 ? (
            <div className="max-h-40 overflow-y-auto">
              <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
                <thead>
                  <tr
                    style={{ borderColor: 'var(--case-border)', color: 'var(--case-ink-muted)' }}
                    className="border-b"
                  >
                    <th className="py-1 pr-2">Posición</th>
                    <th className="py-1 pr-2">Tiempo</th>
                    <th className="py-1 pr-2">Valor</th>
                    <th className="py-1 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--case-border-muted)]">
                  {activeLane.points.map((pt) => (
                    <tr key={pt.id}>
                      <td className="py-1 pr-2">{pt.positionMeters.toFixed(3)} m</td>
                      <td className="py-1 pr-2">{(pt.positionMeters / nominalSpeedMps).toFixed(2)} s</td>
                      <td className="py-1 pr-2 font-bold">{formatTargetValue(pt.value)}</td>
                      <td className="py-1 text-right">
                        <button
                          type="button"
                          onClick={() => onRemoveAutomationPoint(selectedTarget, pt.id)}
                          style={{ color: 'var(--case-danger)' }}
                          className="case-drawn-btn px-1.5 py-0.5 text-[10px] cursor-pointer"
                        >
                          Eliminar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p style={{ color: 'var(--case-ink-muted)' }} className="text-xs font-mono">
              Sin puntos grabados en {targetMeta.label}. Activá modo WRITE / TOUCH / LATCH durante reproducción o hacé clic sobre el gráfico para dibujar la curva.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
