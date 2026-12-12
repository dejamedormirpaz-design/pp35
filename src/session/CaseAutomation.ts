export type AutomationMode = 'off' | 'read' | 'write' | 'touch' | 'latch';

export type ChannelAutomationParam =
  | 'fader'
  | 'pan'
  | 'mute'
  | 'auxGain'
  | 'aux2Gain'
  | 'eqLowMidGainDb'
  | 'eqMidHighGainDb'
  | 'eqHighGainDb';

export type AutomationTargetKey =
  | `ch:${number}:${ChannelAutomationParam}`
  | 'master:fader'
  | 'auxReturn:gain';

export interface AutomationPoint {
  readonly id: string;
  readonly positionMeters: number;
  readonly value: number;
}

export interface AutomationLane {
  readonly id: string;
  readonly target: AutomationTargetKey;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly defaultValue: number;
  readonly unit: string;
  readonly stepCurve?: boolean;
  readonly bypassed?: boolean;
  readonly mode?: 'inherit' | AutomationMode;
  readonly points: readonly AutomationPoint[];
}

export interface CaseAutomationState {
  readonly version: 1;
  readonly enabled: boolean;
  readonly globalMode: AutomationMode;
  /** Tracks currently held/touched parameters so 'touch' mode suspends overwrite suppression safely. */
  readonly touchedTargets?: Readonly<Record<string, boolean>>;
  readonly lanes: readonly AutomationLane[];
}

const CHANNEL_PARAM_META: Readonly<
  Record<
    ChannelAutomationParam,
    { label: string; min: number; max: number; defaultValue: number; unit: string; stepCurve?: boolean }
  >
> = {
  fader: { label: 'Fader', min: 0, max: 1, defaultValue: 0, unit: '' },
  pan: { label: 'Pan', min: -1, max: 1, defaultValue: 0, unit: '' },
  mute: { label: 'Mute', min: 0, max: 1, defaultValue: 0, unit: '', stepCurve: true },
  auxGain: { label: 'AUX 1', min: 0, max: 1, defaultValue: 0, unit: '' },
  aux2Gain: { label: 'AUX 2', min: 0, max: 1, defaultValue: 0, unit: '' },
  eqLowMidGainDb: { label: 'EQ Low', min: -15, max: 15, defaultValue: 0, unit: 'dB' },
  eqMidHighGainDb: { label: 'EQ High', min: -15, max: 15, defaultValue: 0, unit: 'dB' },
  eqHighGainDb: { label: 'EQ Air', min: -15, max: 15, defaultValue: 0, unit: 'dB' },
};

export const AUTOMATION_SLOT_MAX_CHANNELS = 12;
export const AUTOMATION_PARAMS_PER_CHANNEL = 8;
export const AUTOMATION_SLOT_MASTER_FADER =
  AUTOMATION_SLOT_MAX_CHANNELS * AUTOMATION_PARAMS_PER_CHANNEL; // 96
export const AUTOMATION_SLOT_AUX_RETURN = AUTOMATION_SLOT_MASTER_FADER + 1; // 97
export const AUTOMATION_TOTAL_SLOTS = AUTOMATION_SLOT_AUX_RETURN + 1; // 98

const PARAM_OFFSET_MAP: Readonly<Record<ChannelAutomationParam, number>> = {
  fader: 0,
  pan: 1,
  mute: 2,
  auxGain: 3,
  aux2Gain: 4,
  eqLowMidGainDb: 5,
  eqMidHighGainDb: 6,
  eqHighGainDb: 7,
};

export function createDefaultAutomationState(): CaseAutomationState {
  return {
    version: 1,
    enabled: false,
    globalMode: 'read',
    touchedTargets: {},
    lanes: [],
  };
}

export function getAutomationSlotIndex(target: AutomationTargetKey): number {
  if (target === 'master:fader') return AUTOMATION_SLOT_MASTER_FADER;
  if (target === 'auxReturn:gain') return AUTOMATION_SLOT_AUX_RETURN;
  if (target.startsWith('ch:')) {
    const parts = target.split(':');
    if (parts.length === 3) {
      const chOneBased = Number(parts[1]);
      const param = parts[2] as ChannelAutomationParam;
      const offset = PARAM_OFFSET_MAP[param];
      if (
        Number.isInteger(chOneBased) &&
        chOneBased >= 1 &&
        chOneBased <= AUTOMATION_SLOT_MAX_CHANNELS &&
        offset !== undefined
      ) {
        return (chOneBased - 1) * AUTOMATION_PARAMS_PER_CHANNEL + offset;
      }
    }
  }
  return -1;
}

export function makeChannelAutomationTarget(
  channelNumberOneBased: number,
  param: ChannelAutomationParam
): AutomationTargetKey {
  return `ch:${Math.max(1, Math.min(AUTOMATION_SLOT_MAX_CHANNELS, Math.round(channelNumberOneBased)))}:${param}`;
}

export function describeAutomationTarget(target: AutomationTargetKey): {
  label: string;
  min: number;
  max: number;
  defaultValue: number;
  unit: string;
  stepCurve?: boolean;
} {
  if (target === 'master:fader') {
    return { label: 'Master Fader', min: 0, max: 1, defaultValue: 0.7, unit: '' };
  }
  if (target === 'auxReturn:gain') {
    return { label: 'AUX Return', min: 0, max: 1, defaultValue: 0, unit: '' };
  }
  const parts = target.split(':');
  const chNum = Number(parts[1]) || 1;
  const param = (parts[2] as ChannelAutomationParam) || 'fader';
  const meta = CHANNEL_PARAM_META[param] ?? CHANNEL_PARAM_META.fader;
  return {
    label: `CH ${chNum} · ${meta.label}`,
    min: meta.min,
    max: meta.max,
    defaultValue: meta.defaultValue,
    unit: meta.unit,
    stepCurve: meta.stepCurve,
  };
}

export function clampAutomationValue(target: AutomationTargetKey, value: number): number {
  const desc = describeAutomationTarget(target);
  if (!Number.isFinite(value)) return desc.defaultValue;
  const clamped = Math.max(desc.min, Math.min(desc.max, value));
  return desc.stepCurve ? (clamped >= 0.5 ? 1 : 0) : clamped;
}

export function sanitizeCaseAutomationState(raw?: unknown): CaseAutomationState {
  if (!raw || typeof raw !== 'object') {
    return createDefaultAutomationState();
  }
  const src = raw as Partial<CaseAutomationState>;
  const mode: AutomationMode =
    src.globalMode === 'off' ||
    src.globalMode === 'read' ||
    src.globalMode === 'write' ||
    src.globalMode === 'touch' ||
    src.globalMode === 'latch'
      ? src.globalMode
      : 'read';

  const lanes: AutomationLane[] = [];
  const seenTargets = new Set<string>();
  if (Array.isArray(src.lanes)) {
    for (const rawLane of src.lanes) {
      if (!rawLane || typeof rawLane !== 'object') continue;
      const target = rawLane.target;
      if (typeof target !== 'string' || getAutomationSlotIndex(target as AutomationTargetKey) < 0) {
        continue;
      }
      if (seenTargets.has(target)) continue;
      seenTargets.add(target);

      const desc = describeAutomationTarget(target as AutomationTargetKey);
      const cleanPoints: AutomationPoint[] = [];
      if (Array.isArray(rawLane.points)) {
        for (const p of rawLane.points) {
          if (!p || typeof p !== 'object') continue;
          const pos = Number(p.positionMeters);
          const val = Number(p.value);
          if (!Number.isFinite(pos) || pos < 0 || !Number.isFinite(val)) continue;
          cleanPoints.push({
            id: typeof p.id === 'string' && p.id ? p.id : `pt-${cleanPoints.length}`,
            positionMeters: pos,
            value: clampAutomationValue(target as AutomationTargetKey, val),
          });
        }
      }
      cleanPoints.sort((a, b) => a.positionMeters - b.positionMeters);

      const laneMode =
        rawLane.mode === 'inherit' ||
        rawLane.mode === 'off' ||
        rawLane.mode === 'read' ||
        rawLane.mode === 'write' ||
        rawLane.mode === 'touch' ||
        rawLane.mode === 'latch'
          ? rawLane.mode
          : 'inherit';

      lanes.push({
        id: typeof rawLane.id === 'string' && rawLane.id ? rawLane.id : `lane-${target}`,
        target: target as AutomationTargetKey,
        label: typeof rawLane.label === 'string' && rawLane.label ? rawLane.label : desc.label,
        min: desc.min,
        max: desc.max,
        defaultValue:
          typeof rawLane.defaultValue === 'number' && Number.isFinite(rawLane.defaultValue)
            ? rawLane.defaultValue
            : desc.defaultValue,
        unit: desc.unit,
        stepCurve: desc.stepCurve,
        bypassed: Boolean(rawLane.bypassed),
        mode: laneMode,
        points: cleanPoints,
      });
    }
  }

  return {
    version: 1,
    enabled: Boolean(src.enabled),
    globalMode: mode,
    touchedTargets:
      src.touchedTargets && typeof src.touchedTargets === 'object'
        ? { ...src.touchedTargets }
        : {},
    lanes,
  };
}

export function cloneCaseAutomationState(state: CaseAutomationState): CaseAutomationState {
  return sanitizeCaseAutomationState(state);
}

export function isLaneReadingForMode(
  globalEnabled: boolean,
  globalMode: AutomationMode,
  lane: AutomationLane,
  isCurrentlyTouched: boolean
): boolean {
  if (!globalEnabled || lane.bypassed || lane.points.length === 0) return false;
  const effectiveMode = lane.mode && lane.mode !== 'inherit' ? lane.mode : globalMode;
  if (effectiveMode === 'off') return false;
  if (effectiveMode === 'write') return false;
  if (effectiveMode === 'touch' && isCurrentlyTouched) return false;
  return effectiveMode === 'read' || effectiveMode === 'touch' || effectiveMode === 'latch';
}

export function evaluateAutomationLaneAt(
  lane: AutomationLane,
  positionMeters: number
): number | null {
  const pts = lane.points;
  const n = pts.length;
  if (n === 0) return null;
  if (n === 1 || positionMeters <= pts[0].positionMeters) {
    return pts[0].value;
  }
  if (positionMeters >= pts[n - 1].positionMeters) {
    return pts[n - 1].value;
  }

  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].positionMeters <= positionMeters) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const p0 = pts[lo];
  const p1 = pts[hi];
  if (lane.stepCurve) {
    return p0.value;
  }
  const span = p1.positionMeters - p0.positionMeters;
  if (span <= 1e-7) return p1.value;
  const t = (positionMeters - p0.positionMeters) / span;
  return p0.value + (p1.value - p0.value) * t;
}

export function upsertAutomationPoint(
  state: CaseAutomationState,
  target: AutomationTargetKey,
  positionMeters: number,
  value: number,
  mergeToleranceMeters = 0.004
): CaseAutomationState {
  const cleanPos = Math.max(0, Number.isFinite(positionMeters) ? positionMeters : 0);
  const cleanVal = clampAutomationValue(target, value);
  const existingIdx = state.lanes.findIndex((l) => l.target === target);

  if (existingIdx < 0) {
    const desc = describeAutomationTarget(target);
    const newLane: AutomationLane = {
      id: `lane-${target}`,
      target,
      label: desc.label,
      min: desc.min,
      max: desc.max,
      defaultValue: desc.defaultValue,
      unit: desc.unit,
      stepCurve: desc.stepCurve,
      bypassed: false,
      mode: 'inherit',
      points: [
        {
          id: `pt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          positionMeters: cleanPos,
          value: cleanVal,
        },
      ],
    };
    return {
      ...state,
      lanes: [...state.lanes, newLane],
    };
  }

  const lane = state.lanes[existingIdx];
  const nextPoints = lane.points.filter(
    (p) => Math.abs(p.positionMeters - cleanPos) > mergeToleranceMeters
  );
  nextPoints.push({
    id: `pt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    positionMeters: cleanPos,
    value: cleanVal,
  });
  nextPoints.sort((a, b) => a.positionMeters - b.positionMeters);

  const nextLanes = [...state.lanes];
  nextLanes[existingIdx] = {
    ...lane,
    points: nextPoints,
  };
  return {
    ...state,
    lanes: nextLanes,
  };
}

export function removeAutomationPoint(
  state: CaseAutomationState,
  target: AutomationTargetKey,
  pointId: string
): CaseAutomationState {
  const nextLanes = state.lanes.map((lane) =>
    lane.target === target
      ? { ...lane, points: lane.points.filter((p) => p.id !== pointId) }
      : lane
  );
  return {
    ...state,
    lanes: nextLanes,
  };
}

export function clearAutomationLane(
  state: CaseAutomationState,
  target: AutomationTargetKey
): CaseAutomationState {
  return {
    ...state,
    lanes: state.lanes.filter((l) => l.target !== target),
  };
}

/**
 * Zero-allocation flat typed-array automation curve evaluator executed inside
 * both the real-time AudioWorklet / ScriptProcessor DSP kernel and offline mixdown.
 * Evaluating by physical `positionMeters` preserves bit-deterministic parity regardless
 * of buffer block sizes, tape speed variations, or pitch controls.
 */
export class AutomationCurveEvaluator {
  private hasActiveLanesFlag = false;
  private activeLaneCount = 0;

  // Up to AUTOMATION_TOTAL_SLOTS lanes compiled in compact sequential arrays
  private readonly laneSlotIds = new Int16Array(AUTOMATION_TOTAL_SLOTS);
  private readonly laneStartOffset = new Int32Array(AUTOMATION_TOTAL_SLOTS);
  private readonly lanePointCount = new Int32Array(AUTOMATION_TOTAL_SLOTS);
  private readonly laneStepFlag = new Uint8Array(AUTOMATION_TOTAL_SLOTS);
  private readonly laneCursor = new Int32Array(AUTOMATION_TOTAL_SLOTS);

  // Growable flat point tables rebuilt ONLY when configuration changes (outside audio hot loop)
  private pointPositions = new Float64Array(256);
  private pointValues = new Float64Array(256);

  // Output flat state buffers read inside sample loop
  public readonly values = new Float64Array(AUTOMATION_TOTAL_SLOTS);
  public readonly activeMask = new Uint8Array(AUTOMATION_TOTAL_SLOTS);

  public loadState(state?: CaseAutomationState | null): void {
    this.activeLaneCount = 0;
    this.hasActiveLanesFlag = false;
    this.activeMask.fill(0);

    if (!state || !state.enabled || state.lanes.length === 0) {
      return;
    }

    const touched = state.touchedTargets ?? {};
    let totalPoints = 0;
    for (let i = 0; i < state.lanes.length; i++) {
      const lane = state.lanes[i];
      if (!isLaneReadingForMode(state.enabled, state.globalMode, lane, Boolean(touched[lane.target]))) {
        continue;
      }
      totalPoints += lane.points.length;
    }
    if (totalPoints === 0) return;

    if (this.pointPositions.length < totalPoints) {
      const nextCap = Math.max(256, totalPoints * 2);
      this.pointPositions = new Float64Array(nextCap);
      this.pointValues = new Float64Array(nextCap);
    }

    let cursorOffset = 0;
    for (let i = 0; i < state.lanes.length; i++) {
      const lane = state.lanes[i];
      if (!isLaneReadingForMode(state.enabled, state.globalMode, lane, Boolean(touched[lane.target]))) {
        continue;
      }
      const slot = getAutomationSlotIndex(lane.target);
      if (slot < 0) continue;

      const laneIdx = this.activeLaneCount;
      this.laneSlotIds[laneIdx] = slot;
      this.laneStartOffset[laneIdx] = cursorOffset;
      this.lanePointCount[laneIdx] = lane.points.length;
      this.laneStepFlag[laneIdx] = lane.stepCurve ? 1 : 0;
      this.laneCursor[laneIdx] = 0;

      for (let p = 0; p < lane.points.length; p++) {
        this.pointPositions[cursorOffset + p] = lane.points[p].positionMeters;
        this.pointValues[cursorOffset + p] = lane.points[p].value;
      }
      cursorOffset += lane.points.length;
      this.activeLaneCount += 1;
    }

    this.hasActiveLanesFlag = this.activeLaneCount > 0;
  }

  public hasActiveLanes(): boolean {
    return this.hasActiveLanesFlag;
  }

  public evaluateAtPosition(positionMeters: number): void {
    if (!this.hasActiveLanesFlag) return;

    const posArr = this.pointPositions;
    const valArr = this.pointValues;
    const count = this.activeLaneCount;

    for (let i = 0; i < count; i++) {
      const slot = this.laneSlotIds[i];
      const base = this.laneStartOffset[i];
      const len = this.lanePointCount[i];
      this.activeMask[slot] = 1;

      if (len === 1 || positionMeters <= posArr[base]) {
        this.laneCursor[i] = 0;
        this.values[slot] = valArr[base];
        continue;
      }
      const last = base + len - 1;
      if (positionMeters >= posArr[last]) {
        this.laneCursor[i] = len - 2;
        this.values[slot] = valArr[last];
        continue;
      }

      let idx = this.laneCursor[i];
      if (idx < 0 || idx >= len - 1) idx = 0;

      // Fast sequential forward advance, or binary search on rewind/jump
      if (posArr[base + idx] > positionMeters) {
        let lo = 0;
        let hi = len - 1;
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          if (posArr[base + mid] <= positionMeters) {
            lo = mid;
          } else {
            hi = mid;
          }
        }
        idx = lo;
      } else {
        while (idx < len - 2 && posArr[base + idx + 1] <= positionMeters) {
          idx += 1;
        }
      }
      this.laneCursor[i] = idx;

      const p0Pos = posArr[base + idx];
      const p0Val = valArr[base + idx];
      if (this.laneStepFlag[i] !== 0) {
        this.values[slot] = p0Val;
      } else {
        const p1Pos = posArr[base + idx + 1];
        const p1Val = valArr[base + idx + 1];
        const span = p1Pos - p0Pos;
        if (span <= 1e-7) {
          this.values[slot] = p1Val;
        } else {
          const t = (positionMeters - p0Pos) / span;
          this.values[slot] = p0Val + (p1Val - p0Val) * t;
        }
      }
    }
  }
}
