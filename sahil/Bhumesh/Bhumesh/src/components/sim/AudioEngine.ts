/**
 * Offline Web Audio piezo siren synthesizer matching gateway deterrence patterns
 * (`P1 · 1.2 Hz`, `P2 · 1.6 Hz`, `P3 · 2.1 Hz`). Stays muted until opted in.
 */

export class SirenAudio {
  private ctx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private interval: ReturnType<typeof setInterval> | null = null;
  private step = 0;

  update(active: boolean, pattern: string | null, enabled: boolean): void {
    if (typeof window === "undefined") return;
    if (!active || !enabled) {
      this.stopSound();
      return;
    }

    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => undefined);
    }
    if (this.osc) return;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    gain.gain.value = 0.045;
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    this.osc = osc;
    this.gain = gain;
    this.step = 0;

    const tones = pattern?.startsWith("P3")
      ? [2150, 2750, 1850]
      : pattern?.startsWith("P2")
        ? [1950, 2450, 1650]
        : [1700, 2250];
    const periodMs = pattern?.startsWith("P3") ? 240 : pattern?.startsWith("P2") ? 310 : 410;

    osc.frequency.setValueAtTime(tones[0], this.ctx.currentTime);
    this.interval = setInterval(() => {
      if (!this.ctx || !this.osc) return;
      this.step = (this.step + 1) % tones.length;
      this.osc.frequency.setTargetAtTime(tones[this.step], this.ctx.currentTime, 0.02);
    }, periodMs);
  }

  private stopSound(): void {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
    if (this.osc) {
      try {
        this.osc.stop();
        this.osc.disconnect();
      } catch {
        // Ignore already-stopped nodes.
      }
      this.osc = null;
    }
    if (this.gain) {
      try {
        this.gain.disconnect();
      } catch {
        // Ignore disconnected gain nodes.
      }
      this.gain = null;
    }
  }

  dispose(): void {
    this.stopSound();
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}
