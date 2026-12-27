/** Банк: файлы, начало каждого клипа и поправка на тишину, которую декодер добавляет перед AAC. */
export interface Clip {
  /** Файл банка. */ f: string;
  /** Громкость, при которой звук стоит на своём месте в миксе. */ g: number;
  /** Варианты: начало и длина, с. */ v?: [number, number][];
  /** Петля: откуда и докуда. */ loop?: [number, number];
  /** Голова: до шести таких голосов сразу. */ hrtf?: number;
  /** С какого расстояния затихает, м. */ ref?: number;
  /** Не занимать пространством: в ушах героя. */ flat?: number;
  /** Лежит сжатым, каждый вариант в файле «id.номер»: раскрываем, когда понадобился. */ rare?: number;
  /** Всегда один и тот же: без разброса высоты и громкости. */ fix?: number;
}
export interface BankFile { url: string; group: string; rate: number; sec: number; rare?: number }
export interface Bank { mark: number; files: Record<string, BankFile>; sounds: Record<string, Clip>; voice: Record<string, number> }

export interface Loaded { buf: AudioBuffer; off: number }

/** Метка в начале файла — одиночный импульс. Где он оказался после декодера, там и ноль. */
export function markAt(b: AudioBuffer, mark: number): number {
  const d = b.getChannelData(0), n = Math.min(d.length, Math.floor((mark + 0.12) * b.sampleRate));
  let k = 0, m = 0;
  for (let i = 0; i < n; i++) { const a = Math.abs(d[i]!); if (a > m) { m = a; k = i; } }
  return m > 0.2 ? k / b.sampleRate - mark : 0;
}

export async function decode(url: string, rate: number, have?: ArrayBuffer): Promise<AudioBuffer> {
  if (!have) { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); have = await r.arrayBuffer(); }
  // Свой контекст с нужной частотой: гул и ветер живут в памяти на 24 кГц, вдвое легче.
  return new OfflineAudioContext(1, 1, rate).decodeAudioData(have);
}
