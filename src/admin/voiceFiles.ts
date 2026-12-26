import { maxSeconds, rate } from '../lib/recording'

/** Все входные форматы сводим к одному формату для Telegram WebView и браузеров. */
export function encodeVoice(samples: Float32Array) {
  if (samples.length < rate / 10 || samples.length > rate * maxSeconds) {
    throw Error('Нужна запись от 0,1 до ' + maxSeconds + ' секунд.')
  }
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const bytes = new DataView(buffer)
  const label = (at: number, text: string) => {
    for (let i = 0; i < text.length; i++) bytes.setUint8(at + i, text.charCodeAt(i))
  }
  label(0, 'RIFF')
  bytes.setUint32(4, buffer.byteLength - 8, true)
  label(8, 'WAVEfmt ')
  bytes.setUint32(16, 16, true)
  bytes.setUint16(20, 1, true)
  bytes.setUint16(22, 1, true)
  bytes.setUint32(24, rate, true)
  bytes.setUint32(28, 2 * rate, true)
  bytes.setUint16(32, 2, true)
  bytes.setUint16(34, 16, true)
  label(36, 'data')
  bytes.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) {
    bytes.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true)
  }
  return new Blob([buffer], { type: 'audio/wav' })
}

export async function prepareVoice(source: Blob) {
  if (!source.size || source.size > 8 * 1024 * 1024) throw Error('Выберите непустую запись до 8 МБ.')
  const decoder = new OfflineAudioContext(1, 1, rate)
  const audio = await decoder.decodeAudioData(await source.arrayBuffer())
  if (audio.duration > maxSeconds) throw Error('Запись длиннее ' + maxSeconds + ' секунд.')
  const mono = new Float32Array(audio.length)
  for (let i = 0; i < audio.numberOfChannels; i++) {
    const channel = audio.getChannelData(i)
    for (let j = 0; j < mono.length; j++) mono[j] += channel[j] / audio.numberOfChannels
  }
  if (!mono.some((value) => Math.abs(value) > 0.001)) throw Error('Запись слишком тихая. Проверьте микрофон.')
  return encodeVoice(mono)
}

export async function uploadLocal(file: string, blob: Blob) {
  const result = await fetch('/api/voice/' + file, {
    method: 'PUT',
    headers: { 'x-editor': '1', 'Content-Type': 'audio/wav' },
    body: blob,
  })
  if (!result.ok) throw Error('Запустите локальный редактор через npm run admin и повторите загрузку.')
}
