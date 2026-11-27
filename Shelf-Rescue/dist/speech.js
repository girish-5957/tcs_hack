(() => {
  "use strict";

  const AudioEngine = window.AudioContext || window.webkitAudioContext;
  const OfflineEngine =
    window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const Recognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  const RATE = 16000;
  const MAX_SECONDS = 12;
  let context;
  let service;
  let recorderReady;

  function isHosted() {
    return (
      location.protocol === "https:" &&
      location.hostname.endsWith(".chatgpt.site")
    );
  }

  function mode() {
    return isHosted() ? service || "gnani" : "browser";
  }

  function setMode(value) {
    if (isHosted() && (value === "gnani" || value === "browser"))
      service = value;
  }

  function canListen() {
    return mode() === "gnani"
      ? Boolean(
          window.isSecureContext &&
            navigator.mediaDevices?.getUserMedia &&
            AudioEngine &&
            OfflineEngine &&
            window.AudioWorkletNode,
        )
      : Boolean(Recognition);
  }

  async function audioContext() {
    context ??= new AudioEngine();
    if (context.state !== "running") await context.resume();
    return context;
  }

  async function askServer(path, body, type, signal) {
    const response = await fetch("./api/voice/" + path, {
      method: "POST",
      headers: { "Content-Type": type },
      body,
      signal: AbortSignal.any([signal, AbortSignal.timeout(28_000)]),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new Error(
        error?.message ||
          "Voice is temporarily unavailable. Try typing your question.",
      );
    }
    return response;
  }

  async function makeWav(chunks, sampleRate) {
    const count = chunks.reduce((size, chunk) => size + chunk.length, 0);
    const offline = new OfflineEngine(
      1,
      Math.ceil((count * RATE) / sampleRate),
      RATE,
    );
    const buffer = offline.createBuffer(1, count, sampleRate);
    const input = buffer.getChannelData(0);
    let index = 0;
    for (const chunk of chunks) {
      input.set(chunk, index);
      index += chunk.length;
    }
    const player = offline.createBufferSource();
    player.buffer = buffer;
    player.connect(offline.destination);
    player.start();
    const mono = (await offline.startRendering()).getChannelData(0);
    const wav = new DataView(new ArrayBuffer(44 + 2 * mono.length));
    wav.setUint32(0, 0x52494646); // RIFF
    wav.setUint32(4, wav.byteLength - 8, true);
    wav.setUint32(8, 0x57415645); // WAVE
    wav.setUint32(12, 0x666d7420); // fmt
    wav.setUint32(16, 16, true);
    wav.setUint16(20, 1, true);
    wav.setUint16(22, 1, true);
    wav.setUint32(24, RATE, true);
    wav.setUint32(28, RATE * 2, true);
    wav.setUint16(32, 2, true);
    wav.setUint16(34, 16, true);
    wav.setUint32(36, 0x64617461); // data
    wav.setUint32(40, 2 * mono.length, true);
    for (const [i, sample] of mono.entries()) {
      wav.setInt16(
        44 + 2 * i,
        Math.round(Math.max(-1, Math.min(1, sample)) * 32767),
        true,
      );
    }
    return wav.buffer;
  }

  function capture(audio, stream, signal) {
    const source = audio.createMediaStreamSource(stream);
    const recorder = new AudioWorkletNode(audio, "shelf-voice-recorder", {
      channelCount: 1,
    });
    const silent = audio.createGain();
    silent.gain.value = 0;
    return new Promise((resolve, reject) => {
      const chunks = [];
      let heard = false;
      let idle = 0;
      const timeout = setTimeout(finish, MAX_SECONDS * 1000);

      function cleanup() {
        clearTimeout(timeout);
        signal.removeEventListener("abort", stop);
        recorder.port.onmessage = null;
        recorder.port.close();
        source.disconnect();
        recorder.disconnect();
        silent.disconnect();
      }
      function stop() {
        cleanup();
        reject(signal.reason);
      }
      function finish() {
        cleanup();
        if (heard && chunks.length) resolve(chunks);
        else
          reject(
            new Error("I didn’t hear a question. Try again or type it below."),
          );
      }
      if (signal.aborted) return stop();
      signal.addEventListener("abort", stop, { once: true });
      recorder.port.onmessage = ({ data: chunk }) => {
        chunks.push(chunk);
        const power =
          chunk.reduce((sum, sample) => sum + sample * sample, 0) /
          chunk.length;
        if (power > 0.000045) {
          heard = true;
          idle = 0;
        } else {
          idle += chunk.length / audio.sampleRate;
        }
        if ((heard && idle >= 1.45) || (!heard && idle >= 6.5)) finish();
      };
      source.connect(recorder).connect(silent).connect(audio.destination);
    });
  }

  async function listenHosted({ signal, onStatus }) {
    signal.throwIfAborted();
    // Start/resume the audio context during the microphone button gesture.
    const audioReady = audioContext();
    audioReady.catch(() => {});
    onStatus("Waiting for microphone access…");
    let stream;
    let audio;
    let chunks;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      signal.throwIfAborted();
      audio = await audioReady;
      recorderReady ??= audio.audioWorklet
        .addModule("./voice-recorder.js")
        .catch((error) => {
          recorderReady = null;
          throw error;
        });
      await recorderReady;
      signal.throwIfAborted();
      onStatus("Listening…");
      chunks = await capture(audio, stream, signal);
    } catch (error) {
      if (error.name === "NotAllowedError" || error.name === "SecurityError") {
        throw new Error(
          "Allow microphone access, or type your question below.",
        );
      }
      if (error.name === "NotFoundError" || error.name === "NotReadableError") {
        throw new Error(
          "The microphone is unavailable. You can type the question below.",
        );
      }
      throw error;
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
    }
    onStatus("Transcribing with Gnani…");
    const wav = await makeWav(chunks, audio.sampleRate);
    signal.throwIfAborted();
    const response = await askServer("transcribe", wav, "audio/wav", signal);
    const { transcript } = await response.json();
    if (!transcript)
      throw new Error(
        "I didn’t catch that. Try asking again or type your question.",
      );
    return transcript;
  }

  function listenBrowser({ signal, onStatus }) {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const recognition = new Recognition();
      recognition.lang = "en-IN";
      recognition.continuous = false;
      recognition.interimResults = false;
      const cleanup = () => signal.removeEventListener("abort", stop);
      const stop = () => {
        recognition.abort();
        cleanup();
        reject(signal.reason);
      };
      signal.addEventListener("abort", stop, { once: true });
      recognition.onstart = () => onStatus("Listening…");
      recognition.onresult = (event) => {
        cleanup();
        resolve(event.results[0][0].transcript);
      };
      recognition.onerror = (event) => {
        cleanup();
        const message =
          event.error === "not-allowed"
            ? "Allow microphone access, or type your question below."
            : "Browser speech recognition is unavailable. You can type your question below.";
        reject(new Error(message));
      };
      recognition.onend = () => {
        cleanup();
        reject(
          new Error("I didn’t hear a question. Try again or type it below."),
        );
      };
      onStatus("Waiting for microphone access…");
      try {
        recognition.start();
      } catch (error) {
        cleanup();
        reject(error);
      }
    });
  }

  function speakBrowser(text, signal) {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
        return reject(
          new Error("Audio playback is unavailable in this browser."),
        );
      }
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "en-IN";
      const cleanup = () => signal.removeEventListener("abort", stop);
      const stop = () => {
        cleanup();
        speechSynthesis.cancel();
        reject(signal.reason);
      };
      signal.addEventListener("abort", stop, { once: true });
      utterance.onend = () => {
        cleanup();
        resolve();
      };
      utterance.onerror = () => {
        cleanup();
        reject(
          new Error(
            "Audio playback is unavailable. You can read the reply below.",
          ),
        );
      };
      speechSynthesis.speak(utterance);
    });
  }

  async function speakHosted(text, signal) {
    const audio = await audioContext();
    const response = await askServer(
      "speak",
      JSON.stringify({ text }),
      "application/json",
      signal,
    );
    const buffer = await audio.decodeAudioData(await response.arrayBuffer());
    signal.throwIfAborted();
    return new Promise((resolve, reject) => {
      const player = audio.createBufferSource();
      player.buffer = buffer;
      player.connect(audio.destination);
      const stop = () => {
        player.stop();
        reject(signal.reason);
      };
      signal.addEventListener("abort", stop, { once: true });
      player.onended = () => {
        signal.removeEventListener("abort", stop);
        player.disconnect();
        resolve();
      };
      player.start();
    });
  }

  window.ShelfSpeech = Object.freeze({
    isHosted,
    mode,
    setMode,
    canListen,
    listen(options) {
      if (!canListen())
        throw new Error(
          "Microphone support is unavailable. Type your question below.",
        );
      return mode() === "gnani"
        ? listenHosted(options)
        : listenBrowser(options);
    },
    speak(text, { signal }) {
      if (mode() === "gnani") {
        if (!AudioEngine) throw new Error("Audio playback is unavailable.");
        return speakHosted(text, signal);
      }
      return speakBrowser(text, signal);
    },
  });
})();
