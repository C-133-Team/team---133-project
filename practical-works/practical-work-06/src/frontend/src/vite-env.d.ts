/// <reference types="vite/client" />

// Упрощённые типы браузерного Web Speech API (SpeechRecognition).
// Имена с префиксом Tempo, чтобы не конфликтовать с lib.dom.
export {};

declare global {
  interface TempoSpeechRecognitionResult {
    [index: number]: { transcript: string };
  }

  interface TempoSpeechRecognitionEvent extends Event {
    results: {
      length: number;
      [index: number]: TempoSpeechRecognitionResult;
    };
  }

  interface TempoSpeechRecognition extends EventTarget {
    lang: string;
    interimResults: boolean;
    start(): void;
    abort(): void;
    onresult: ((ev: TempoSpeechRecognitionEvent) => void) | null;
    onerror: (() => void) | null;
    onend: (() => void) | null;
  }

  interface Window {
    SpeechRecognition?: new () => TempoSpeechRecognition;
    webkitSpeechRecognition?: new () => TempoSpeechRecognition;
  }
}
