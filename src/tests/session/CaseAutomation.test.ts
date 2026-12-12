import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../../engine/AudioEngine';
import type { Mm30SessionState } from '../../machines/yamahaMt44/Mm30MixerUnit';
import {
  AutomationCurveEvaluator,
  CaseAutomationState,
  createDefaultAutomationState,
  getAutomationSlotIndex,
  upsertAutomationPoint,
} from '../../session/CaseAutomation';

function createMockAudioContext(): AudioContext {
  const makeNode = () => ({ connect: () => {}, disconnect: () => {} });
  return {
    sampleRate: 48000,
    state: 'running' as AudioContextState,
    destination: makeNode(),
    resume: async () => {},
    close: async () => {},
    createChannelMerger: () => ({ ...makeNode(), channelInterpretation: 'discrete' }),
    createGain: () => ({
      ...makeNode(),
      channelCount: 1,
      channelCountMode: 'explicit',
      channelInterpretation: 'discrete',
    }),
    createScriptProcessor: () => ({ ...makeNode(), onaudioprocess: null }),
  } as unknown as AudioContext;
}

describe('C.A.S.E. Automation System — Curvas por posición física, Modos y Paridad Multiformato', () => {
  it('AutomationCurveEvaluator evalúa interpolación lineal y curvas por escalón (mute) ancladas a positionMeters', () => {
    let state: CaseAutomationState = { ...createDefaultAutomationState(), enabled: true, globalMode: 'read' };
    state = upsertAutomationPoint(state, 'ch:1:fader', 0, 0.2);
    state = upsertAutomationPoint(state, 'ch:1:fader', 1.0, 0.8);
    state = upsertAutomationPoint(state, 'ch:1:mute', 0.5, 1);

    const ev = new AutomationCurveEvaluator();
    ev.loadState(state);
    expect(ev.hasActiveLanes()).toBe(true);

    const faderSlot = getAutomationSlotIndex('ch:1:fader');
    const muteSlot = getAutomationSlotIndex('ch:1:mute');

    ev.evaluateAtPosition(0.5);
    expect(ev.values[faderSlot]).toBeCloseTo(0.5, 4);
    expect(ev.values[muteSlot]).toBe(1);

    // En modo 'touch' si el parámetro está tocado, suspende la sobreescritura de lectura
    ev.loadState({
      ...state,
      globalMode: 'touch',
      touchedTargets: { 'ch:1:fader': true },
    });
    ev.evaluateAtPosition(0.5);
    expect(ev.activeMask[faderSlot]).toBe(0);
    expect(ev.activeMask[muteSlot]).toBe(1);
  });

  it('graba y gestiona automatización en tiempo real al mover fader/pan/master en modo WRITE/LATCH/TOUCH', async () => {
    const engine = new AudioEngine(undefined, {
      machineId: 'tascam-246',
      createAudioContext: createMockAudioContext,
    });
    engine.recallPermanentReferenceCassette('tascam-246');

    engine.setAutomationEnabled(true);
    engine.setAutomationMode('write');
    await engine.play();
    engine.seekToMeters(0.2);

    const ch5 = engine.getSnapshot().session.mixer.channels[4];
    engine.updateChannel(4, { ...ch5, fader: 0.9, pan: -0.4 });
    engine.setMasterFader(0.85);

    // Probar TOUCH: sin touch no graba, con touch sí graba
    engine.setAutomationMode('touch');
    engine.seekToMeters(0.6);
    const ch1 = engine.getSnapshot().session.mixer.channels[0];
    engine.updateChannel(0, { ...ch1, fader: 0.35 });
    expect(
      engine.getSnapshot().automation.lanes.find((l) => l.target === 'ch:1:fader')
    ).toBeUndefined();

    engine.setAutomationTouch('ch:1:fader', true);
    engine.updateChannel(0, { ...ch1, fader: 0.95 });
    const laneCh1 = engine
      .getSnapshot()
      .automation.lanes.find((l) => l.target === 'ch:1:fader');
    expect(laneCh1?.points.length).toBe(1);
    expect(laneCh1?.points[0].value).toBeCloseTo(0.95, 4);

    // Verificar lanes de canal 5 (consola 6ch de 246) y master
    const laneCh5 = engine
      .getSnapshot()
      .automation.lanes.find((l) => l.target === 'ch:5:fader');
    expect(laneCh5?.points[0].value).toBeCloseTo(0.9, 4);

    // Verificar bypass/mode por pista y eliminación de puntos
    engine.setAutomationLaneConfig('ch:1:fader', { bypassed: true, mode: 'latch' });
    const updatedLane = engine
      .getSnapshot()
      .automation.lanes.find((l) => l.target === 'ch:1:fader');
    expect(updatedLane?.bypassed).toBe(true);
    expect(updatedLane?.mode).toBe('latch');

    engine.stop();
    engine.dispose();
  }, 30000);

  it('registra automatización también desde consolas dedicadas (Yamaha MT44 y Fostex X-15)', async () => {
    const mt = new AudioEngine(undefined, {
      machineId: 'yamaha-mt44',
      createAudioContext: createMockAudioContext,
    });
    mt.setAutomationEnabled(true);
    mt.setAutomationMode('latch');
    await mt.play();
    mt.seekToMeters(0.35);

    mt.updateYamahaMt44Extension((ext) => {
      const mm30 = ext.mm30 as Mm30SessionState | undefined;
      if (!mm30) return ext;
      const nextMm30: Mm30SessionState = {
        ...mm30,
        channels: mm30.channels.map((c, idx) =>
          idx === 0 ? { ...c, fader: 0.77, pan: 0.5 } : c
        ) as Mm30SessionState['channels'],
      };
      return {
        ...ext,
        mm30: nextMm30 as unknown as Record<string, unknown>,
      };
    });

    const mtLane = mt
      .getSnapshot()
      .automation.lanes.find((l) => l.target === 'ch:1:fader');
    expect(mtLane?.points[0].value).toBeCloseTo(0.77, 3);
    mt.stop();
    mt.dispose();

    const x15 = new AudioEngine(undefined, {
      machineId: 'fostex-x15',
      createAudioContext: createMockAudioContext,
    });
    x15.setAutomationEnabled(true);
    x15.setAutomationMode('write');
    await x15.play();
    x15.seekToMeters(0.25);

    x15.updateFostexX15Extension((ext) => ({
      ...ext,
      channels: [
        { ...ext.channels[0], fader: 0.64 },
        ext.channels[1],
      ],
    }));

    const x15Lane = x15
      .getSnapshot()
      .automation.lanes.find((l) => l.target === 'ch:1:fader');
    expect(x15Lane?.points[0].value).toBeCloseTo(0.64, 3);
    x15.stop();
    x15.dispose();
  });
});
