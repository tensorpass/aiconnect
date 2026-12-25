// The browser's own speech recognition, for an account without a transcription service: Chrome, Edge,
// Safari and Firefox from version 160 offer it. It writes the words while the visitor speaks; the whole
// transcript of a recognition comes with each result. A browser may end a recognition before the visitor
// does: Chrome after a few seconds of silence, and Chrome on Android after each sentence, since it ignores
// `continuous`. A new recognition then takes over and its words follow those already written. Chrome sends
// the voice to Google's recognition service. Its on-device recognition is left aside: asking whether a
// language is installed (`SpeechRecognition.available`) crashed Chromium's page on 23 November 2026.

interface RecognitionResultList {
  length: number;
  [index: number]: { isFinal: boolean; 0: { transcript: string } };
}

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: RecognitionResultList }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type RecognitionClass = new () => Recognition;

export function recognitionClass(): RecognitionClass | null {
  const scope = globalThis as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export interface SpeechHooks {
  onText(text: string): void;
  onError(code: string): void;
  // The dictation's recognition ended for good: the visitor stopped or cancelled it, or the browser would not
  // go on listening. The words written so far are the transcript.
  onEnd(): void;
}

export interface BrowserSpeech {
  // Ends the listening; `onEnd` follows once the last words are written.
  stop(): void;
  cancel(): void;
}

// The languages written without spaces between words, whose recognitions' words join with nothing between.
const UNSPACED_LANGUAGES = new Set(['zh', 'yue', 'ja', 'th', 'lo', 'km', 'my']);

// Recognitions in a row that the browser ended without a result before the dictation ends with what it
// heard, so a browser that ends every recognition at once does not start new ones without end.
const EMPTY_RESTARTS = 3;

export function segmentJoiner(language: string): string {
  return UNSPACED_LANGUAGES.has(language.toLowerCase().split('-')[0]) ? '' : ' ';
}

// The text of the question box or the search bar with the dictated words after it, joined as the recognitions of
// one dictation join, whichever transcription wrote them: a visitor who typed the start of a question in Chinese,
// or dictates a second time, gets no space between.
export function withDictatedWords(text: string, words: string, language: string): string {
  return [text.trimEnd(), words].filter(Boolean).join(segmentJoiner(language));
}

function transcript(results: RecognitionResultList): string {
  let text = '';
  for (let index = 0; index < results.length; index += 1) {
    text += results[index][0].transcript;
  }
  return text.trim();
}

// One dictation over as many recognitions as the browser needs.
class RecognitionChain {
  private readonly Recognition: RecognitionClass;
  private readonly language: string;
  private readonly hooks: SpeechHooks;
  private readonly joiner: string;
  private current: Recognition | null = null;
  // The end of the current recognition is the dictation's end.
  private last = false;
  private finished = false;
  private restarted = false;
  private heard = false;
  private emptyRestarts = 0;
  private kept = '';
  private written = '';

  constructor(Recognition: RecognitionClass, language: string, hooks: SpeechHooks) {
    this.Recognition = Recognition;
    this.language = language;
    this.hooks = hooks;
    this.joiner = segmentJoiner(language);
  }

  listen(): void {
    const recognition = new this.Recognition();
    recognition.lang = this.language;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => this.write(transcript(event.results));
    recognition.onerror = (event) => this.refuse(event.error);
    recognition.onend = () => this.ended();
    this.current = recognition;
    this.heard = false;
    recognition.start();
  }

  stop(): void {
    this.last = true;
    if (!this.finished) {
      this.current?.stop();
    }
  }

  cancel(): void {
    this.last = true;
    if (!this.finished) {
      this.current?.abort();
    }
  }

  private write(text: string): void {
    this.heard = true;
    this.written = [this.kept, text].filter(Boolean).join(this.joiner);
    this.hooks.onText(this.written);
  }

  // An error of the first recognition is the dictation's own, such as a microphone the visitor refused. An
  // error of a recognition that took over, such as a restart Safari refuses without a tap, ends the
  // dictation with the words heard so far. `no-speech` only reports a silence.
  private refuse(code: string): void {
    if (!this.restarted) {
      this.hooks.onError(code);
    }
    if (code !== 'no-speech') {
      this.last = true;
    }
  }

  private ended(): void {
    if (this.heard) {
      this.emptyRestarts = 0;
    } else if (this.restarted) {
      this.emptyRestarts += 1;
    }
    if (this.last || this.emptyRestarts >= EMPTY_RESTARTS) {
      this.finish();
      return;
    }
    this.kept = this.written;
    this.restarted = true;
    try {
      this.listen();
    } catch {
      this.finish();
    }
  }

  private finish(): void {
    if (!this.finished) {
      this.finished = true;
      this.hooks.onEnd();
    }
  }
}

export function startBrowserSpeech(language: string, hooks: SpeechHooks): BrowserSpeech {
  const Recognition = recognitionClass();
  if (!Recognition) {
    throw new Error('The browser has no speech recognition');
  }
  const chain = new RecognitionChain(Recognition, language, hooks);
  chain.listen();
  return { stop: () => chain.stop(), cancel: () => chain.cancel() };
}
