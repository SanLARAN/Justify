'use strict';
// Отвод звука для режима Forza: копит кванты Web Audio и отдаёт их пачками PCM 16 бит (стерео, чередование).
class JustifyTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frames = 2048;
    this.buf = new Int16Array(this.frames * 2);
    this.n = 0;
  }
  process(inputs, outputs) {
    const inp = inputs[0];
    const L = inp && inp[0];
    if (L) {
      const R = inp[1] || L;
      for (let i = 0; i < L.length; i++) {
        const l = Math.max(-1, Math.min(1, L[i]));
        const r = Math.max(-1, Math.min(1, R[i]));
        this.buf[this.n * 2] = l < 0 ? l * 0x8000 : l * 0x7fff;
        this.buf[this.n * 2 + 1] = r < 0 ? r * 0x8000 : r * 0x7fff;
        if (++this.n === this.frames) {
          this.port.postMessage(this.buf.buffer, [this.buf.buffer]);
          this.buf = new Int16Array(this.frames * 2);
          this.n = 0;
        }
      }
    }
    const out = outputs[0];
    if (out) for (const ch of out) ch.fill(0);
    return true;
  }
}
registerProcessor('justify-tap', JustifyTap);
