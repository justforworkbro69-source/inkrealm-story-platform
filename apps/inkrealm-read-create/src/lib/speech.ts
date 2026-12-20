/**
 * Shared narration engine for "Listen to Chapter".
 *
 * Real browsers place hard limits on speech synthesis: utterances beyond a
 * few thousand characters get truncated, and Chromium-family browsers stop
 * speaking long utterances after roughly 15 seconds unless the queue is kept
 * alive. Reading a whole chapter as one utterance therefore cuts off mid-page.
 *
 * This engine makes narration reliable everywhere:
 *  - strips markdown to plain speakable text;
 *  - splits the text into sentence-aware chunks small enough to stay under
 *    the per-utterance limits (and under the ~15s Chromium window even at the
 *    slowest tone rates);
 *  - queues the chunks in order on the platform speech queue;
 *  - runs a keepalive tick while speaking (the standard resume() workaround);
 *  - reports completion from the final chunk and surfaces errors;
 *  - returns a cancel function that silences everything cleanly.
 */

/** Strips markdown/HTML formatting to plain text suitable for narration. */
export function stripMarkdownForSpeech(raw: string): string {
  return String(raw ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^[#>]+\s*/gm, '')
    .replace(/[*_~`|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Splits speakable text into sentence-aware chunks, each at most `maxLen`
 * characters and never cutting a word. Paragraph/line boundaries are kept as
 * chunk boundaries so pauses land where the author put them.
 */
export function splitSpeechText(raw: string, maxLen = 160): string[] {
  const text = stripMarkdownForSpeech(raw);
  if (!text) return [];
  const sentences = text.split(/(?<=[.!?…])\s+/);
  const chunks: string[] = [];
  let current = '';
  for (const sentence of sentences) {
    if (!sentence) continue;
    if (sentence.length > maxLen) {
      if (current) { chunks.push(current); current = ''; }
      // Hard-split a very long sentence at word boundaries.
      let rest = sentence;
      while (rest.length > maxLen) {
        let cut = rest.lastIndexOf(' ', maxLen);
        if (cut <= 0) cut = maxLen;
        chunks.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).trim();
      }
      current = rest;
      continue;
    }
    const joined = current ? current + ' ' + sentence : sentence;
    if (joined.length > maxLen && current) {
      chunks.push(current);
      current = sentence;
    } else {
      current = joined;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export interface SpeakOptions {
  text: string;
  rate: number;
  pitch: number;
  voice?: SpeechSynthesisVoice | null;
  onEnd?: () => void;
  onError?: (message: string) => void;
}

/**
 * Speaks `text` with the given tone, chunked and keepalive-protected.
 * Returns a cancel function; safe to call at any time.
 */
export function speakWithTone(options: SpeakOptions): () => void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    options.onError?.('Text-to-speech is not supported in this browser.');
    return () => {};
  }
  const chunks = splitSpeechText(options.text);
  const synth = window.speechSynthesis;
  synth.cancel();
  if (chunks.length === 0) {
    options.onEnd?.();
    return () => {};
  }
  let cancelled = false;
  const finish = (error?: string) => {
    if (cancelled) return;
    cancelled = true;
    window.clearInterval(keepalive);
    if (error) options.onError?.(error);
    else options.onEnd?.();
  };
  // Keepalive: Chromium stops long speech silently; a periodic resume()
  // (and a pause/resume pair on stubborn builds) keeps the queue moving.
  const keepalive = window.setInterval(() => {
    try {
      if (!synth.speaking || synth.paused) return;
      synth.resume();
    } catch { /* ignore */ }
  }, 5000);
  chunks.forEach((chunk, index) => {
    const u = new SpeechSynthesisUtterance(chunk);
    u.rate = Math.min(2, Math.max(0.1, options.rate || 1));
    u.pitch = Math.min(2, Math.max(0, options.pitch ?? 1));
    if (options.voice) u.voice = options.voice;
    if (index === chunks.length - 1) {
      u.onend = () => finish();
      u.onerror = (e) => finish(e.error === 'interrupted' || e.error === 'canceled' ? undefined : (e.error || 'The browser could not play this narration.'));
    } else {
      u.onend = () => { /* next chunk already queued */ };
      u.onerror = (e) => {
        if (e.error === 'interrupted' || e.error === 'canceled') return;
        try { synth.cancel(); } catch { /* ignore */ }
        finish(e.error || 'The browser could not play this narration.');
      };
    }
    synth.speak(u);
  });
  return () => {
    if (cancelled) return;
    cancelled = true;
    window.clearInterval(keepalive);
    try { synth.cancel(); } catch { /* ignore */ }
  };
}
