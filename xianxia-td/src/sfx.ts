// Efeitos sonoros sintetizados (WebAudio) — sem arquivos de áudio.
import { Save } from './save';

type Name = 'shoot' | 'hit' | 'build' | 'upgrade' | 'sell' | 'death' | 'leak' | 'bolt' | 'boom' | 'wave' | 'win' | 'lose' | 'click' | 'freeze' | 'thunder' | 'error';

class SfxEngine {
  private ctx?: AudioContext; private master?: GainNode; private last: Partial<Record<Name, number>> = {};
  init() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = 0.35; this.master.connect(this.ctx.destination);
  }
  private tone(f: number, dur: number, type: OscillatorType, vol: number, to?: number, delay = 0) {
    if (!this.ctx || !this.master) return;
    const t0 = this.ctx.currentTime + delay; const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t0);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  private noise(dur: number, vol: number, cutoff: number) {
    if (!this.ctx || !this.master) return;
    const n = Math.floor(this.ctx.sampleRate * dur); const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = this.ctx.createBufferSource(); s.buffer = buf; const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
    const g = this.ctx.createGain(); g.gain.value = vol; s.connect(f); f.connect(g); g.connect(this.master); s.start();
  }
  play(name: Name) {
    if (Save.muted || !this.ctx) return;
    const now = performance.now(); const gap: Partial<Record<Name, number>> = { shoot: 60, hit: 45, death: 50, bolt: 80 };
    if (now - (this.last[name] ?? 0) < (gap[name] ?? 0)) return; this.last[name] = now;
    switch (name) {
      case 'shoot': this.tone(900, 0.09, 'triangle', 0.12, 1500); break;
      case 'hit': this.tone(260, 0.05, 'square', 0.05, 140); break;
      case 'build': this.tone(330, 0.1, 'triangle', 0.2); this.tone(495, 0.14, 'triangle', 0.2, undefined, 0.07); break;
      case 'upgrade': [440, 554, 659, 880].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.18, undefined, i * 0.06)); break;
      case 'sell': this.tone(520, 0.12, 'sine', 0.18, 260); break;
      case 'death': this.tone(500, 0.18, 'sine', 0.1, 1200); break;
      case 'leak': this.tone(180, 0.35, 'sawtooth', 0.22, 60); this.noise(0.25, 0.2, 700); break;
      case 'bolt': this.noise(0.12, 0.18, 4500); this.tone(1400, 0.1, 'sawtooth', 0.07, 300); break;
      case 'boom': this.noise(0.32, 0.35, 900); this.tone(110, 0.3, 'sine', 0.3, 40); break;
      case 'wave': this.tone(196, 0.5, 'sine', 0.3); this.tone(294, 0.7, 'sine', 0.22, undefined, 0.1); break;
      case 'win': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.22, undefined, i * 0.14)); break;
      case 'lose': [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.5, 'sawtooth', 0.14, undefined, i * 0.2)); break;
      case 'click': this.tone(700, 0.04, 'square', 0.06); break;
      case 'freeze': this.tone(1600, 0.7, 'sine', 0.18, 300); break;
      case 'thunder': this.noise(0.6, 0.5, 1800); this.tone(90, 0.6, 'sawtooth', 0.3, 35); break;
      case 'error': this.tone(150, 0.14, 'square', 0.12); break;
    }
  }
}
export const Sfx = new SfxEngine();
