// Synthesised sound only: every effect is built from oscillators and filtered noise
// through the Web Audio API, so the game ships no audio files and makes no request.
// The context is created on the first gesture (a key or a click), never before.

export function createAudio() {
  let context = null;
  let master = null;
  let muted = false;
  let noiseBuffer = null;

  function ensure() {
    if (context !== null) {
      if (context.state === 'suspended') context.resume();
      return true;
    }
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return false;
      context = new AudioContextClass();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
      const length = Math.floor(context.sampleRate * 1.5);
      noiseBuffer = context.createBuffer(1, length, context.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    } catch {
      context = null;
      return false;
    }
    return true;
  }

  function tone(startFreq, endFreq, seconds, type, volume, when = 0) {
    if (!ensure() || muted) return;
    const t0 = context.currentTime + when;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + seconds);
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.02);
  }

  function noise(seconds, filterFreq, volume, when = 0, sweepTo = null) {
    if (!ensure() || muted) return;
    const t0 = context.currentTime + when;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, t0);
    if (sweepTo !== null) filter.frequency.exponentialRampToValueAtTime(sweepTo, t0 + seconds);
    filter.Q.value = 0.8;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.15);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(t0);
    source.stop(t0 + seconds + 0.05);
  }

  return {
    /** Call from any key or pointer handler so the context may start. */
    unlock() {
      ensure();
    },
    setMuted(value) {
      muted = value;
    },
    isMuted() {
      return muted;
    },
    /** A soft tick for a pass. */
    pass() {
      tone(320, 210, 0.06, 'sine', 0.25);
    },
    /** The thump of a boot on the ball. */
    kick() {
      tone(170, 55, 0.09, 'sine', 0.5);
      noise(0.06, 900, 0.12);
    },
    /** A glove thud when the keeper gets a hand to it. */
    save() {
      tone(120, 70, 0.12, 'sine', 0.4);
      noise(0.12, 500, 0.2);
    },
    /** The referee's whistle: one short blast, or three for full time. */
    whistle(blasts = 1) {
      for (let i = 0; i < blasts; i += 1) {
        const when = i * 0.28;
        tone(2350, 2250, 0.22, 'square', 0.12, when);
        tone(2470, 2380, 0.22, 'square', 0.08, when);
      }
    },
    /** The crowd rising: a swell of noise that follows a goal. */
    cheer() {
      noise(2.4, 700, 0.55, 0, 1400);
      noise(1.2, 1200, 0.25, 0.1);
    },
    /** A low murmur that swells when the ball nears a goal. */
    murmur() {
      noise(0.9, 500, 0.12, 0, 900);
    },
    /** The goal horn: a rising chord under the cheer. */
    horn() {
      tone(220, 220, 0.7, 'sawtooth', 0.16);
      tone(277, 277, 0.7, 'sawtooth', 0.14);
      tone(330, 392, 0.7, 'sawtooth', 0.14);
    },
    click() {
      tone(660, 520, 0.05, 'sine', 0.2);
    },
  };
}
