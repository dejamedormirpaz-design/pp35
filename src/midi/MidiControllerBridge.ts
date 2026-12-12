import type { AutomationTargetKey } from '../session/CaseAutomation';

export type CaseMidiControlTarget =
  | 'transport:play'
  | 'transport:stop'
  | 'transport:pause'
  | 'transport:rewind'
  | 'transport:fast-forward'
  | 'transport:zero-return'
  | 'transport:record'
  | 'transport:punch'
  | 'master:fader'
  | 'auxReturn:gain'
  | 'phones:level'
  | 'automation:toggle-enabled'
  | 'automation:cycle-mode'
  | `ch:${number}:fader`
  | `ch:${number}:pan`
  | `ch:${number}:mute`
  | `ch:${number}:solo`
  | `ch:${number}:auxGain`
  | `ch:${number}:aux2Gain`
  | `ch:${number}:trim`
  | `ch:${number}:eqLowMidGainDb`
  | `ch:${number}:eqMidHighGainDb`
  | `ch:${number}:recArmed`;

export interface CaseMidiMappingEntry {
  readonly id: string;
  readonly cc: number;
  /** Optional MIDI channel (0..15). undefined matches any channel. */
  readonly channel?: number;
  readonly target: CaseMidiControlTarget;
  readonly label: string;
  readonly mode: 'continuous' | 'toggle-on-high' | 'trigger-on-high';
}

export interface CaseMidiDeviceSummary {
  readonly id: string;
  readonly name: string;
  readonly manufacturer: string;
  readonly state: 'connected' | 'disconnected';
}

export interface CaseMidiControllerStatus {
  readonly supported: boolean;
  readonly active: boolean;
  readonly profileName: string;
  readonly inputs: readonly CaseMidiDeviceSummary[];
  readonly learnTarget: CaseMidiControlTarget | null;
  readonly lastEventLabel: string | null;
  readonly mappings: readonly CaseMidiMappingEntry[];
}

export interface CaseMidiEngineActions {
  readonly getChannelCount: () => number;
  readonly getChannelState: (
    index: number
  ) => {
    fader: number;
    pan: number;
    mute: boolean;
    solo: boolean;
    auxGain: number;
    aux2Gain?: number;
    trimDb: number;
    eqLowMidGainDb: number;
    eqMidHighGainDb: number;
    recArmed: boolean;
  } | null;
  readonly setChannelFader: (index: number, value: number) => void;
  readonly setChannelPan: (index: number, value: number) => void;
  readonly setChannelMute: (index: number, muted: boolean) => void;
  readonly setChannelSolo: (index: number, solo: boolean) => void;
  readonly setChannelAux1: (index: number, value: number) => void;
  readonly setChannelAux2: (index: number, value: number) => void;
  readonly setChannelTrimDb: (index: number, trimDb: number) => void;
  readonly setChannelEqLowGainDb: (index: number, gainDb: number) => void;
  readonly setChannelEqHighGainDb: (index: number, gainDb: number) => void;
  readonly toggleChannelRecArm: (index: number) => void;
  readonly setMasterFader: (value: number) => void;
  readonly setAuxReturnGain: (value: number) => void;
  readonly setPhonesLevel: (value: number) => void;
  readonly setAutomationTouch?: (target: AutomationTargetKey, touched: boolean) => void;
  readonly toggleAutomationEnabled?: () => void;
  readonly cycleAutomationMode?: () => void;
  readonly play: () => void;
  readonly stop: () => void;
  readonly pause: () => void;
  readonly rewind: () => void;
  readonly fastForward: () => void;
  readonly zeroReturn: () => void;
  readonly startRecord: () => void;
  readonly togglePunch: () => void;
}

/**
 * Default Portastudio MIDI CC mapping layout inspired by classic 4/6-channel cassette console strips:
 * - CC 64: Sustain Pedal Punch-In / Punch-Out
 * - CC 7: Master Fader
 * - CC 12 / 13: AUX Return / Phones Level
 * - CC 16..21: Channel 1..6 Faders
 * - CC 22..27: Channel 1..6 Pans
 * - CC 28..33: Channel 1..6 Mutes
 * - CC 34..39: Channel 1..6 AUX 1 Sends
 * - CC 40..45: Channel 1..6 EQ Low Gain
 * - CC 46..51: Channel 1..6 EQ High Gain
 * - CC 102..108: Transport (Stop / Play / FF / Rew / Zero / Pause / Rec)
 */
export const DEFAULT_PORTASTUDIO_MIDI_MAPPINGS: readonly CaseMidiMappingEntry[] = [
  { id: 'midi-punch', cc: 64, target: 'transport:punch', label: 'Pedal Punch In/Out (CC 64)', mode: 'trigger-on-high' },
  { id: 'midi-master', cc: 7, target: 'master:fader', label: 'Master Fader (CC 7)', mode: 'continuous' },
  { id: 'midi-auxret', cc: 12, target: 'auxReturn:gain', label: 'AUX Return (CC 12)', mode: 'continuous' },
  { id: 'midi-phones', cc: 13, target: 'phones:level', label: 'Phones Level (CC 13)', mode: 'continuous' },
  { id: 'midi-auto-on', cc: 109, target: 'automation:toggle-enabled', label: 'Automatización ON/OFF (CC 109)', mode: 'trigger-on-high' },
  { id: 'midi-auto-mode', cc: 110, target: 'automation:cycle-mode', label: 'Modo Automatización (CC 110)', mode: 'trigger-on-high' },
  { id: 'midi-tr-stop', cc: 102, target: 'transport:stop', label: 'Transporte STOP (CC 102)', mode: 'trigger-on-high' },
  { id: 'midi-tr-play', cc: 103, target: 'transport:play', label: 'Transporte PLAY (CC 103)', mode: 'trigger-on-high' },
  { id: 'midi-tr-ff', cc: 104, target: 'transport:fast-forward', label: 'Transporte FF (CC 104)', mode: 'trigger-on-high' },
  { id: 'midi-tr-rew', cc: 105, target: 'transport:rewind', label: 'Transporte REW (CC 105)', mode: 'trigger-on-high' },
  { id: 'midi-tr-zero', cc: 106, target: 'transport:zero-return', label: 'Zero Return (CC 106)', mode: 'trigger-on-high' },
  { id: 'midi-tr-pause', cc: 107, target: 'transport:pause', label: 'Transporte PAUSE (CC 107)', mode: 'trigger-on-high' },
  { id: 'midi-tr-rec', cc: 108, target: 'transport:record', label: 'Transporte REC (CC 108)', mode: 'trigger-on-high' },
  ...Array.from({ length: 6 }, (_, idx): CaseMidiMappingEntry[] => {
    const ch = idx + 1;
    return [
      { id: `midi-ch${ch}-fader`, cc: 16 + idx, target: `ch:${ch}:fader`, label: `CH ${ch} Fader (CC ${16 + idx})`, mode: 'continuous' },
      { id: `midi-ch${ch}-pan`, cc: 22 + idx, target: `ch:${ch}:pan`, label: `CH ${ch} Pan (CC ${22 + idx})`, mode: 'continuous' },
      { id: `midi-ch${ch}-mute`, cc: 28 + idx, target: `ch:${ch}:mute`, label: `CH ${ch} Mute (CC ${28 + idx})`, mode: 'toggle-on-high' },
      { id: `midi-ch${ch}-aux`, cc: 34 + idx, target: `ch:${ch}:auxGain`, label: `CH ${ch} AUX 1 (CC ${34 + idx})`, mode: 'continuous' },
      { id: `midi-ch${ch}-eqlo`, cc: 40 + idx, target: `ch:${ch}:eqLowMidGainDb`, label: `CH ${ch} EQ Low (CC ${40 + idx})`, mode: 'continuous' },
      { id: `midi-ch${ch}-eqhi`, cc: 46 + idx, target: `ch:${ch}:eqMidHighGainDb`, label: `CH ${ch} EQ High (CC ${46 + idx})`, mode: 'continuous' },
    ];
  }).flat(),
];

export class CaseMidiControllerBridge {
  private mappings: CaseMidiMappingEntry[] = [...DEFAULT_PORTASTUDIO_MIDI_MAPPINGS];
  private learnTarget: CaseMidiControlTarget | null = null;
  private lastEventLabel: string | null = null;
  private inputs: CaseMidiDeviceSummary[] = [];
  private midiAccess: MIDIAccess | null = null;
  private actions: CaseMidiEngineActions;
  private readonly listeners = new Set<() => void>();

  constructor(actions: CaseMidiEngineActions) {
    this.actions = actions;
  }

  public setActions(actions: CaseMidiEngineActions): void {
    this.actions = actions;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  public setLearnTarget(target: CaseMidiControlTarget | null): void {
    this.learnTarget = target;
    this.notify();
  }

  public resetDefaultMappings(): void {
    this.mappings = [...DEFAULT_PORTASTUDIO_MIDI_MAPPINGS];
    this.learnTarget = null;
    this.notify();
  }

  public getStatus(): CaseMidiControllerStatus {
    const supported =
      typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
    return {
      supported,
      active: Boolean(this.midiAccess),
      profileName: 'Portastudio Console Classic CC + MMC',
      inputs: this.inputs,
      learnTarget: this.learnTarget,
      lastEventLabel: this.lastEventLabel,
      mappings: this.mappings,
    };
  }

  public async connectWebMidi(): Promise<{ ok: boolean; error?: string }> {
    if (typeof navigator === 'undefined' || typeof navigator.requestMIDIAccess !== 'function') {
      return { ok: false, error: 'Web MIDI no está disponible en este navegador/entorno.' };
    }
    try {
      const access = await navigator.requestMIDIAccess({ sysex: false });
      this.midiAccess = access;
      this.bindAccessInputs(access);
      access.onstatechange = () => {
        if (this.midiAccess) this.bindAccessInputs(this.midiAccess);
      };
      this.notify();
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'No se pudo autorizar acceso Web MIDI.',
      };
    }
  }

  private bindAccessInputs(access: MIDIAccess): void {
    const list: CaseMidiDeviceSummary[] = [];
    for (const input of access.inputs.values()) {
      list.push({
        id: input.id,
        name: input.name || 'Dispositivo MIDI',
        manufacturer: input.manufacturer || 'Genérico',
        state: input.state === 'connected' ? 'connected' : 'disconnected',
      });
      input.onmidimessage = (ev: MIDIMessageEvent) => {
        if (ev.data) {
          this.handleMidiMessage(ev.data, input.name || undefined);
        }
      };
    }
    this.inputs = list;
    this.notify();
  }

  public disconnectWebMidi(): void {
    if (this.midiAccess) {
      this.midiAccess.onstatechange = null;
      for (const input of this.midiAccess.inputs.values()) {
        input.onmidimessage = null;
      }
      this.midiAccess = null;
    }
    this.inputs = [];
    this.notify();
  }

  /**
   * Processes raw MIDI bytes (CC, MMC SysEx, or Automation touch Note On/Off).
   * Designed so physical Portastudio-inspired USB-MIDI hardware fader boxes plug in directly.
   */
  public handleMidiMessage(data: Uint8Array, sourceName?: string): boolean {
    if (!data || data.length < 2) return false;

    // 1. MIDI Machine Control (MMC) SysEx: F0 7F <deviceId> 06 <cmd> F7
    if (data.length >= 6 && data[0] === 0xf0 && data[1] === 0x7f && data[3] === 0x06) {
      const cmd = data[4];
      const prefix = sourceName ? `${sourceName} · ` : '';
      if (cmd === 0x01) {
        this.actions.stop();
        this.lastEventLabel = `${prefix}MMC STOP`;
        this.notify();
        return true;
      }
      if (cmd === 0x02 || cmd === 0x03) {
        this.actions.play();
        this.lastEventLabel = `${prefix}MMC PLAY`;
        this.notify();
        return true;
      }
      if (cmd === 0x04) {
        this.actions.fastForward();
        this.lastEventLabel = `${prefix}MMC FF`;
        this.notify();
        return true;
      }
      if (cmd === 0x05) {
        this.actions.rewind();
        this.lastEventLabel = `${prefix}MMC REW`;
        this.notify();
        return true;
      }
      if (cmd === 0x06) {
        this.actions.startRecord();
        this.lastEventLabel = `${prefix}MMC REC STROBE`;
        this.notify();
        return true;
      }
      if (cmd === 0x09) {
        this.actions.pause();
        this.lastEventLabel = `${prefix}MMC PAUSE`;
        this.notify();
        return true;
      }
      return false;
    }

    if (data.length < 3) return false;
    const statusType = data[0] & 0xf0;
    const midiChannel = data[0] & 0x0f;
    const d1 = data[1];
    const d2 = data[2];

    // Touch-fader Note convention (Notes 104..111 for fader touch ch 1..6 + master)
    if (statusType === 0x90 || statusType === 0x80) {
      const touched = statusType === 0x90 && d2 > 0;
      if (d1 >= 104 && d1 <= 109) {
        const chNum = d1 - 103;
        this.actions.setAutomationTouch?.(`ch:${chNum}:fader`, touched);
        this.lastEventLabel = `Touch CH ${chNum} ${touched ? 'ON' : 'OFF'}`;
        this.notify();
        return true;
      }
      if (d1 === 110) {
        this.actions.setAutomationTouch?.('master:fader', touched);
        this.lastEventLabel = `Touch Master ${touched ? 'ON' : 'OFF'}`;
        this.notify();
        return true;
      }
      return false;
    }

    if (statusType !== 0xb0) return false;
    const cc = d1;
    const value = d2;

    if (this.learnTarget) {
      const targetToLearn = this.learnTarget;
      this.learnTarget = null;
      const mode: CaseMidiMappingEntry['mode'] =
        targetToLearn.startsWith('transport:') || targetToLearn.startsWith('automation:')
          ? 'trigger-on-high'
          : targetToLearn.endsWith(':mute') ||
            targetToLearn.endsWith(':solo') ||
            targetToLearn.endsWith(':recArmed')
          ? 'toggle-on-high'
          : 'continuous';
      this.mappings = [
        ...this.mappings.filter((m) => m.target !== targetToLearn && m.cc !== cc),
        {
          id: `midi-learn-${targetToLearn}`,
          cc,
          channel: midiChannel,
          target: targetToLearn,
          label: `${targetToLearn} (CC ${cc} · Ch ${midiChannel + 1})`,
          mode,
        },
      ];
      this.lastEventLabel = `Asignado ${targetToLearn} → CC ${cc}`;
      this.notify();
      return true;
    }

    const mapping = this.mappings.find(
      (m) => m.cc === cc && (m.channel === undefined || m.channel === midiChannel)
    );
    if (!mapping) return false;

    const norm = Math.max(0, Math.min(1, value / 127));
    this.lastEventLabel = `${sourceName ? `${sourceName} · ` : ''}CC ${cc}=${value} → ${mapping.target}`;
    this.applyMappingTarget(mapping, norm, value);
    this.notify();
    return true;
  }

  private applyMappingTarget(
    mapping: CaseMidiMappingEntry,
    norm: number,
    raw7Bit: number
  ): void {
    const target = mapping.target;
    if (mapping.mode !== 'continuous' && raw7Bit < 64) {
      return;
    }

    switch (target) {
      case 'transport:play':
        this.actions.play();
        return;
      case 'transport:stop':
        this.actions.stop();
        return;
      case 'transport:pause':
        this.actions.pause();
        return;
      case 'transport:rewind':
        this.actions.rewind();
        return;
      case 'transport:fast-forward':
        this.actions.fastForward();
        return;
      case 'transport:zero-return':
        this.actions.zeroReturn();
        return;
      case 'transport:record':
        this.actions.startRecord();
        return;
      case 'transport:punch':
        this.actions.togglePunch();
        return;
      case 'master:fader':
        this.actions.setMasterFader(norm);
        return;
      case 'auxReturn:gain':
        this.actions.setAuxReturnGain(norm);
        return;
      case 'phones:level':
        this.actions.setPhonesLevel(norm);
        return;
      case 'automation:toggle-enabled':
        this.actions.toggleAutomationEnabled?.();
        return;
      case 'automation:cycle-mode':
        this.actions.cycleAutomationMode?.();
        return;
    }

    if (target.startsWith('ch:')) {
      const parts = target.split(':');
      const chIndex = Number(parts[1]) - 1;
      const param = parts[2];
      if (!Number.isInteger(chIndex) || chIndex < 0 || chIndex >= this.actions.getChannelCount()) {
        return;
      }
      const cur = this.actions.getChannelState(chIndex);
      if (!cur) return;

      if (param === 'fader') {
        this.actions.setChannelFader(chIndex, norm);
      } else if (param === 'pan') {
        // Center detent around CC 64
        const pan = raw7Bit === 64 ? 0 : norm * 2 - 1;
        this.actions.setChannelPan(chIndex, Math.max(-1, Math.min(1, pan)));
      } else if (param === 'mute') {
        this.actions.setChannelMute(chIndex, !cur.mute);
      } else if (param === 'solo') {
        this.actions.setChannelSolo(chIndex, !cur.solo);
      } else if (param === 'auxGain') {
        this.actions.setChannelAux1(chIndex, norm);
      } else if (param === 'aux2Gain') {
        this.actions.setChannelAux2(chIndex, norm);
      } else if (param === 'trim') {
        this.actions.setChannelTrimDb(chIndex, norm * 40);
      } else if (param === 'eqLowMidGainDb') {
        const db = raw7Bit === 64 ? 0 : (norm * 2 - 1) * 15;
        this.actions.setChannelEqLowGainDb(chIndex, db);
      } else if (param === 'eqMidHighGainDb') {
        const db = raw7Bit === 64 ? 0 : (norm * 2 - 1) * 15;
        this.actions.setChannelEqHighGainDb(chIndex, db);
      } else if (param === 'recArmed') {
        this.actions.toggleChannelRecArm(chIndex);
      }
    }
  }
}
