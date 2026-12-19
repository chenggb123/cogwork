import { SpeechStatus } from '../../../shared/desktopCompanion/languageTools';

export interface SpeechPlayback { status: SpeechStatus; index: number; completed: number; total: number }
export interface SpeechAudio {
  src: string;
  defaultPlaybackRate: number;
  playbackRate: number;
  onended: ((event: Event) => unknown) | null;
  onerror: OnErrorEventHandler;
  play(): Promise<void>;
  pause(): void;
}
interface SpeechQueueDeps { createUrl(base64: string, mime: string): string; revokeUrl(url: string): void }
export interface SpeechPlayer {
  begin(): void;
  append(index: number, base64: string, mime: string): void;
  finish(): void;
  pause(): void;
  resume(): void;
  stop(): void;
  setRate(rate: number): void;
  speakLocal?(text: string): void;
}
const defaultDeps: SpeechQueueDeps = {
  createUrl: (base64, mime) => {
    const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    return URL.createObjectURL(new Blob([bytes], { type: mime }));
  },
  revokeUrl: url => URL.revokeObjectURL(url),
};

/** A single audio element with an ordered queue; stopping releases all cached audio. */
export class SpeechQueue {
  private urls: string[] = [];
  private index = 0;
  private generation = 0;
  private hasSource = false;
  private paused = false;
  private done = false;
  private status: SpeechStatus = SpeechStatus.Idle;
  constructor(private readonly audio: SpeechAudio, private readonly changed: (state: SpeechPlayback) => void,
    private readonly deps: SpeechQueueDeps = defaultDeps) {
    audio.onended = () => { if (!this.hasSource) return; this.hasSource = false; this.index += 1; this.pump(); };
    audio.onerror = () => { if (this.hasSource) this.setStatus(SpeechStatus.Error); };
  }
  begin(): void { this.stop(); this.setStatus(SpeechStatus.Loading); }
  append(index: number, base64: string, mime: string): void {
    if (index < this.urls.length) return;
    if (index !== this.urls.length || !mime.startsWith('audio/') || base64.length > 12 * 1024 * 1024) {
      throw new Error('Invalid read-aloud audio segment');
    }
    this.urls.push(this.deps.createUrl(base64, mime));
    this.pump();
  }
  finish(): void { this.done = true; this.pump(); }
  pause(): void { this.paused = true; this.audio.pause(); this.setStatus(SpeechStatus.Paused); }
  resume(): void {
    this.paused = false;
    if (this.status === SpeechStatus.Ended) { this.index = 0; this.hasSource = false; }
    if (this.hasSource) this.play();
    else this.pump();
  }
  setRate(rate: number): void {
    // Loading another segment resets playbackRate to the element's default rate.
    this.audio.defaultPlaybackRate = rate;
    this.audio.playbackRate = rate;
  }
  stop(): void {
    this.generation += 1;
    this.hasSource = false;
    this.audio.pause();
    this.audio.src = '';
    for (const url of this.urls) this.deps.revokeUrl(url);
    this.urls = [];
    this.index = 0;
    this.hasSource = false;
    this.paused = false;
    this.done = false;
    this.setStatus(SpeechStatus.Idle);
  }
  private pump(): void {
    if (this.paused) { this.setStatus(SpeechStatus.Paused); return; }
    if (this.hasSource) { this.setStatus(this.status); return; }
    if (this.index >= this.urls.length) {
      this.setStatus(this.done ? SpeechStatus.Ended : SpeechStatus.Loading);
      return;
    }
    this.audio.src = this.urls[this.index];
    this.hasSource = true;
    this.play();
  }
  private play(): void {
    const generation = this.generation;
    void this.audio.play().then(() => {
      if (generation === this.generation && !this.paused) this.setStatus(SpeechStatus.Playing);
    }).catch(() => { if (generation === this.generation && !this.paused) this.setStatus(SpeechStatus.Error); });
  }
  private setStatus(status: SpeechStatus): void {
    this.status = status;
    this.changed({ status, index: Math.min(this.index + 1, this.urls.length), completed: this.index, total: this.urls.length });
  }
}

type SpeechSynthesisLike = Pick<SpeechSynthesis, 'speak' | 'cancel' | 'pause' | 'resume'>;
type UtteranceFactory = new (text: string) => SpeechSynthesisUtterance;

export const isLocalSpeechSupported = (): boolean => (
  typeof window !== 'undefined'
  && typeof window.speechSynthesis?.speak === 'function'
  && typeof window.SpeechSynthesisUtterance === 'function'
);

const speechLanguage = (text: string): string => (/[\u3400-\u9fff]/u.test(text) ? 'zh-CN' : 'en-US');

/** Offline fallback using the operating system's voices when the server TTS service is absent. */
export class LocalSpeechQueue implements SpeechPlayer {
  private utterance: SpeechSynthesisUtterance | null = null;
  private text = '';
  private rate = 1;
  private generation = 0;
  private status: SpeechStatus = SpeechStatus.Idle;

  constructor(
    private readonly changed: (state: SpeechPlayback) => void,
    private readonly synthesis: SpeechSynthesisLike = window.speechSynthesis,
    private readonly Utterance: UtteranceFactory = window.SpeechSynthesisUtterance,
  ) {}

  begin(): void {
    this.stop();
    this.setStatus(SpeechStatus.Loading);
  }

  append(): void {
    // Audio is synthesized locally as a single utterance.
  }

  finish(): void {
    // Completion is reported by the utterance's end event.
  }

  speakLocal(text: string): void {
    const trimmed = text.trim();
    if (!trimmed) return;
    this.stop();
    this.text = trimmed;
    const generation = ++this.generation;
    const utterance = new this.Utterance(trimmed);
    utterance.lang = speechLanguage(trimmed);
    utterance.rate = this.rate;
    utterance.onstart = () => {
      if (generation === this.generation) this.setStatus(SpeechStatus.Playing);
    };
    utterance.onend = () => {
      if (generation === this.generation) this.setStatus(SpeechStatus.Ended);
    };
    utterance.onerror = event => {
      if (generation !== this.generation) return;
      if (event.error === 'canceled' || event.error === 'interrupted') return;
      this.setStatus(SpeechStatus.Error);
    };
    this.utterance = utterance;
    this.setStatus(SpeechStatus.Loading);
    this.synthesis.speak(utterance);
  }

  pause(): void {
    if (!this.utterance || this.status === SpeechStatus.Ended) return;
    this.synthesis.pause();
    this.setStatus(SpeechStatus.Paused);
  }

  resume(): void {
    if (!this.utterance) return;
    if (this.status === SpeechStatus.Ended) {
      this.speakLocal(this.text);
      return;
    }
    this.synthesis.resume();
    this.setStatus(SpeechStatus.Playing);
  }

  stop(): void {
    this.generation += 1;
    this.utterance = null;
    this.text = '';
    try { this.synthesis.cancel(); } catch { /* speech synthesis can reject while closing */ }
    this.setStatus(SpeechStatus.Idle);
  }

  setRate(rate: number): void {
    this.rate = rate;
    if (this.utterance) this.utterance.rate = rate;
  }

  private setStatus(status: SpeechStatus): void {
    this.status = status;
    const total = this.text ? 1 : 0;
    this.changed({
      status,
      index: status === SpeechStatus.Ended ? total : 0,
      completed: status === SpeechStatus.Ended ? total : 0,
      total,
    });
  }
}

/** Uses server audio when available and transparently falls back to OS speech. */
export class FallbackSpeechQueue implements SpeechPlayer {
  private local = false;

  constructor(
    private readonly remote: SpeechQueue,
    private readonly localQueue: LocalSpeechQueue,
  ) {}

  begin(): void {
    this.local = false;
    this.localQueue.stop();
    this.remote.begin();
  }

  append(index: number, base64: string, mime: string): void {
    if (!this.local) this.remote.append(index, base64, mime);
  }

  finish(): void {
    if (!this.local) this.remote.finish();
  }

  speakLocal(text: string): void {
    this.local = true;
    this.remote.stop();
    this.localQueue.speakLocal(text);
  }

  pause(): void {
    if (this.local) this.localQueue.pause();
    else this.remote.pause();
  }

  resume(): void {
    if (this.local) this.localQueue.resume();
    else this.remote.resume();
  }

  stop(): void {
    this.local = false;
    this.remote.stop();
    this.localQueue.stop();
  }

  setRate(rate: number): void {
    this.remote.setRate(rate);
    this.localQueue.setRate(rate);
  }
}

export const createSpeechPlayer = (changed: (state: SpeechPlayback) => void): SpeechPlayer => {
  const remote = new SpeechQueue(new Audio(), changed);
  if (!isLocalSpeechSupported()) return remote;
  return new FallbackSpeechQueue(remote, new LocalSpeechQueue(changed));
};
