// Capture le micro, le convertit en PCM 16 bits à 16 kHz (le format attendu par l'API Gemini Live)
// et l'envoie par blocs d'environ 100 ms à la page.
class Pcm16kProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = sampleRate / 16000; // nombre d'échantillons d'entrée par échantillon de sortie
    this.phase = 0;
    this.sum = 0;
    this.count = 0;
    this.out = new Int16Array(1600);
    this.length = 0;
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; i++) {
      this.sum += channel[i];
      this.count++;
      this.phase++;
      if (this.phase >= this.step) {
        // La moyenne sur la fenêtre sert de filtre simple avant la réduction de fréquence
        this.phase -= this.step;
        const value = Math.max(-1, Math.min(1, this.sum / this.count));
        this.out[this.length++] = value < 0 ? value * 0x8000 : value * 0x7fff;
        this.sum = 0;
        this.count = 0;
        if (this.length === this.out.length) {
          this.port.postMessage(this.out.buffer, [this.out.buffer]);
          this.out = new Int16Array(1600);
          this.length = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor('pcm16k', Pcm16kProcessor);
