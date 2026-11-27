class ShelfVoiceRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(Math.round(sampleRate * 0.05));
    this.offset = 0;
  }

  process(inputs) {
    const source = inputs[0]?.[0];
    if (!source) return true;
    for (const sample of source) {
      this.samples[this.offset++] = sample;
      if (this.offset === this.samples.length) {
        this.port.postMessage(this.samples, [this.samples.buffer]);
        this.samples = new Float32Array(this.offset);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("shelf-voice-recorder", ShelfVoiceRecorder);
