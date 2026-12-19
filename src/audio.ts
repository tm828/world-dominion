// Lightweight procedural UI audio using WebAudio (no external assets).
let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

export type UiSound = 'click' | 'confirm' | 'alert' | 'war' | 'event' | 'save' | 'error';

const PRESETS: Record<UiSound, { freq: number; end: number; dur: number; gain: number; type: OscillatorType }[]> = {
  click: [{ freq: 720, end: 620, dur: 0.05, gain: 0.045, type: 'triangle' }],
  confirm: [
    { freq: 520, end: 660, dur: 0.08, gain: 0.05, type: 'triangle' },
    { freq: 780, end: 880, dur: 0.09, gain: 0.04, type: 'sine' },
  ],
  alert: [
    { freq: 440, end: 440, dur: 0.1, gain: 0.06, type: 'square' },
    { freq: 330, end: 330, dur: 0.12, gain: 0.05, type: 'square' },
  ],
  war: [
    { freq: 160, end: 90, dur: 0.35, gain: 0.09, type: 'sawtooth' },
    { freq: 110, end: 70, dur: 0.3, gain: 0.06, type: 'square' },
  ],
  event: [
    { freq: 600, end: 760, dur: 0.12, gain: 0.055, type: 'sine' },
    { freq: 900, end: 1020, dur: 0.14, gain: 0.045, type: 'sine' },
  ],
  save: [{ freq: 880, end: 1100, dur: 0.1, gain: 0.045, type: 'sine' }],
  error: [{ freq: 220, end: 150, dur: 0.16, gain: 0.06, type: 'sawtooth' }],
};

export function playSound(kind: UiSound, enabled: boolean, volume: number): void {
  if (!enabled || volume <= 0) return;
  const ac = getCtx();
  if (!ac) return;
  try {
    const now = ac.currentTime;
    for (const p of PRESETS[kind]) {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = p.type;
      osc.frequency.setValueAtTime(p.freq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, p.end), now + p.dur);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(p.gain * volume, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + p.dur);
      osc.connect(gain).connect(ac.destination);
      osc.start(now);
      osc.stop(now + p.dur + 0.02);
    }
  } catch {
    // audio is best-effort only
  }
}
