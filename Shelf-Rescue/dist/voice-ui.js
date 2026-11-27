(() => {
  "use strict";

  const questions = [
    "What should I order?",
    "Which products have surplus stock?",
    "Explain this rescue scenario.",
  ];

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function action(label, className) {
    const button = element("button", className, label);
    button.type = "button";
    return button;
  }

  const paths = {
    mic: [
      "M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Z",
      "M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8",
    ],
    audio: [
      "M3 9h4l5-4v14l-5-4H3Z",
      "M15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14",
    ],
    stop: ["M6 6h12v12H6z"],
  };
  function icon(name) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    for (const [key, val] of Object.entries({
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.7",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
      focusable: "false",
    }))
      svg.setAttribute(key, val);
    for (const d of paths[name]) {
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", d);
      svg.append(path);
    }
    return svg;
  }

  function labelButton(button, glyph, label) {
    button.replaceChildren(icon(glyph), element("span", "", label));
  }

  let current;
  function open(getContext) {
    if (current?.open) {
      current.querySelector('input[type="text"]').focus();
      return;
    }
    const dialog = element("dialog", "sr-dialog sv-dialog");
    current = dialog;
    const heading = element("h2", "", "Shelf voice assistant");
    heading.id = "sv-title";
    heading.tabIndex = -1;
    dialog.setAttribute("aria-labelledby", heading.id);
    const header = element("header", "sr-dialog-head");
    const intro = element("div");
    intro.append(
      heading,
      element(
        "p",
        "",
        "Ask about your stock, tomorrow’s orders or the current rescue scenario.",
      ),
    );
    const close = action("×", "sr-dialog-close");
    close.setAttribute("aria-label", "Close voice assistant");
    header.append(intro, close);
    const body = element("div", "sr-dialog-body sv-body");
    const voice = element("section", "sv-voice");
    const micButton = action("", "sv-mic");
    const hosted = Boolean(window.ShelfSpeech?.isHosted?.());
    const service = element("select", "sv-service-select");
    const privacy = element("p", "sv-privacy");
    privacy.id = "sv-privacy";
    micButton.setAttribute("aria-describedby", privacy.id);
    const controls = element("div", "sv-voice-controls");
    controls.append(micButton);
    if (hosted) {
      const field = element("label", "sv-service-label");
      field.append(element("span", "", "Speech service"));
      for (const [value, title] of [
        ["gnani", "Gnani"],
        ["browser", "Browser"],
      ]) {
        const option = element("option", "", title);
        option.value = value;
        service.append(option);
      }
      field.append(service);
      controls.append(field);
    }
    voice.append(controls, privacy);

    const form = element("form", "sv-form");
    const label = element("label", "sv-field-label", "Type a question");
    const input = element("input", "sv-input");
    input.type = "text";
    input.id = "sv-question";
    input.maxLength = 500;
    input.autocomplete = "off";
    input.placeholder = "What should I order tomorrow?";
    label.htmlFor = input.id;
    const send = element("button", "sv-send", "Ask");
    send.type = "submit";
    const inputRow = element("div", "sv-input-row");
    inputRow.append(input, send);
    form.append(label, inputRow);

    const examples = element("div", "sv-examples");
    examples.setAttribute("role", "group");
    examples.setAttribute("aria-label", "Example questions");
    const exampleButtons = questions.map((question) => {
      const button = action(question, "sv-example");
      examples.append(button);
      return button;
    });
    const preference = element("label", "sv-preference");
    const aloud = element("input");
    aloud.type = "checkbox";
    aloud.checked = true;
    preference.append(aloud, element("span", "", "Read answers aloud"));
    const status = element("p", "sv-status");
    status.setAttribute("role", "status");
    const reply = element("section", "sv-reply");
    reply.hidden = true;
    const replyHead = element("div", "sv-reply-head");
    const replyLabel = element("h3", "", "Assistant reply");
    const replay = action("", "sv-replay");
    replyHead.append(replyLabel, replay);
    const replyText = element("p", "sv-answer");
    replyText.setAttribute("aria-live", "polite");
    replyText.setAttribute("aria-atomic", "true");
    reply.append(replyHead, replyText);
    body.append(voice, form, examples, preference, status, reply);
    dialog.append(header, body);
    document.body.append(dialog);

    let mode = "idle";
    let active = null;
    let answer = "";
    let canListen = false;
    const canSpeak = typeof window.ShelfSpeech?.speak === "function";
    if (!canSpeak) {
      aloud.checked = false;
      aloud.disabled = true;
      replay.hidden = true;
    }
    function refreshService() {
      const selected = hosted
        ? window.ShelfSpeech?.mode?.() || "gnani"
        : "browser";
      service.value = selected;
      privacy.textContent =
        selected === "gnani"
          ? "Gnani processes your recording for transcription and the reply text for voice playback."
          : "Voice uses your browser’s speech services.";
      try {
        canListen = Boolean(window.ShelfSpeech?.canListen?.());
      } catch {
        canListen = false;
      }
      render();
      sayStatus(
        canListen
          ? ""
          : "Microphone input is unavailable here. Type a question or choose an example.",
      );
    }
    function voiceError(error, fallback) {
      const message = describeError(error, fallback);
      return hosted && service.value === "gnani"
        ? message + " You can also choose Browser under Speech service."
        : message;
    }
    function sayStatus(message, error = false) {
      status.textContent = message;
      status.hidden = !message;
      status.classList.toggle("sv-error", error);
    }
    function render() {
      const listening = mode === "listening";
      const speaking = mode === "speaking";
      micButton.disabled = !canListen;
      micButton.setAttribute("aria-pressed", String(listening));
      labelButton(
        micButton,
        listening ? "stop" : "mic",
        listening ? "Cancel listening" : "Speak a question",
      );
      labelButton(
        replay,
        speaking ? "stop" : "audio",
        speaking ? "Stop audio" : "Play answer",
      );
      replay.disabled = !answer;
      send.disabled = !input.value.trim();
    }
    function cancel() {
      const controller = active;
      active = null;
      mode = "idle";
      controller?.abort();
    }
    function begin(next) {
      cancel();
      active = new AbortController();
      mode = next;
      render();
      return active;
    }
    function isCurrent(job) {
      return dialog.open && job === active && !job.signal.aborted;
    }
    function finish(job, message = "", error = false) {
      if (!isCurrent(job)) return;
      active = null;
      mode = "idle";
      render();
      sayStatus(message, error);
    }
    const describeError = (error, fallback) =>
      typeof error?.message === "string" && error.message.trim()
        ? error.message.trim()
        : fallback;

    async function play(text, job) {
      mode = "speaking";
      render();
      sayStatus("Reading the answer aloud…");
      try {
        await window.ShelfSpeech.speak(text, { signal: job.signal });
        finish(job);
      } catch (error) {
        finish(
          job,
          voiceError(
            error,
            "Playback is unavailable. You can read the answer below.",
          ),
          true,
        );
      }
    }
    async function ask(question) {
      const q = question.trim();
      if (!q || !dialog.open) return;
      input.value = q;
      const job = begin("answering");
      sayStatus("Checking your stock…");
      // Clear the old answer so a failed new question cannot leave a stale reply visible.
      answer = "";
      reply.hidden = true;
      try {
        const result = await window.ShelfVoiceAnswers.answer(q, getContext());
        if (!isCurrent(job)) return;
        if (typeof result !== "string" || !result.trim())
          throw new Error(
            "Try asking about an order, surplus stock or the current rescue scenario.",
          );
        answer = result.trim();
        replyText.textContent = answer;
        reply.hidden = false;
        if (aloud.checked && canSpeak) await play(answer, job);
        else finish(job);
      } catch (error) {
        finish(
          job,
          describeError(
            error,
            "The assistant could not answer. Try another question.",
          ),
          true,
        );
      }
    }
    async function listen() {
      if (mode === "listening") {
        cancel();
        render();
        sayStatus("Listening cancelled.");
        return;
      }
      if (!canListen) return;
      const job = begin("listening");
      sayStatus("Waiting for your microphone…");
      try {
        const text = await window.ShelfSpeech.listen({
          signal: job.signal,
          onStatus: (message) => {
            if (isCurrent(job) && message) sayStatus(String(message));
          },
        });
        if (!isCurrent(job)) return;
        if (typeof text !== "string" || !text.trim()) {
          finish(
            job,
            "No speech was detected. Try again or type your question.",
          );
          return;
        }
        await ask(text);
      } catch (error) {
        finish(
          job,
          voiceError(
            error,
            "Microphone input is unavailable. You can type your question instead.",
          ),
          true,
        );
      }
    }
    service.addEventListener("change", () => {
      cancel();
      window.ShelfSpeech.setMode(service.value);
      refreshService();
    });
    micButton.addEventListener("click", listen);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      ask(input.value);
    });
    input.addEventListener("input", render);
    exampleButtons.forEach((button, index) =>
      button.addEventListener("click", () => ask(questions[index])),
    );
    replay.addEventListener("click", () => {
      if (mode === "speaking") {
        cancel();
        render();
        sayStatus("Playback stopped.");
      } else if (answer && canSpeak) {
        play(answer, begin("speaking"));
      }
    });
    aloud.addEventListener("change", () => {
      if (!aloud.checked && mode === "speaking") {
        cancel();
        render();
        sayStatus("Playback stopped.");
      }
    });
    close.addEventListener("click", () => {
      cancel();
      dialog.close();
    });
    dialog.addEventListener("cancel", cancel);
    dialog.addEventListener(
      "close",
      () => {
        cancel();
        dialog.remove();
        if (current === dialog) current = null;
      },
      { once: true },
    );
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      ) {
        cancel();
        dialog.close();
      }
    });
    refreshService();
    dialog.showModal();
    heading.focus({ preventScroll: true });
  }

  window.ShelfVoiceUI = Object.freeze({ open });
})();
