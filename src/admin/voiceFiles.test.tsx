import { afterEach, it, expect, vi } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { Material } from '../features/lesson/material'
import { AnswerHint } from '../features/lesson/AnswerHint'
import { Pronunciation } from '../components/Pronunciation'
import { buildCourse, original } from '../data/course'
import { recordingUrl, rate, maxSeconds } from '../lib/recording'
import { validate } from './validate'
import { encodeVoice } from './voiceFiles'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
const file = 'local/00000000-0000-4000-8000-000000000000.wav'

it('даёт валидный моно WAV и отсекает файлы за пределами лимита', async () => {
  expect(() => encodeVoice(new Float32Array(0))).toThrow()
  expect(() => encodeVoice(new Float32Array(rate * maxSeconds + 1))).toThrow()
  const result = encodeVoice(new Float32Array(rate))
  expect(result.type).toBe('audio/wav')
  expect(result.size).toBe(44 + rate * 2)
  const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = reject
    reader.readAsArrayBuffer(result)
  })
  expect(new DataView(bytes).getUint32(24, true)).toBe(rate)
  expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe('RIFF')
})

it('не принимает посторонние ссылки, смену текста под записью и неправильный путь', () => {
  expect(recordingUrl('https://example.org/a.wav')).toBeUndefined()
  expect(recordingUrl('local/../other.wav')).toBeUndefined()
  const data = structuredClone(original)
  const item = data.sentences[0]
  item.recording = { text: item.bxr, file }
  expect(validate(data)).toEqual([])
  item.bxr += '!'
  expect(validate(data).join()).toContain('замените или уберите запись')
  item.recording = { file: 'other.mp3', text: item.bxr }
  expect(validate(data).length).toBeGreaterThan(0)
})

it('читает пример, пояснение и запись из черновика, останавливает звук при выходе', () => {
  const material = buildCourse(structuredClone(original))
  const word = material.vocab.get('ger')!
  delete word.recording
  word.explanation = 'Подсказка преподавателя'
  const play = vi.fn().mockResolvedValue(undefined)
  const pause = vi.fn()
  vi.stubGlobal(
    'Audio',
    class {
      play = play
      pause = pause
    },
  )
  const content = () => (
    <Material.Provider value={material}>
      <Pronunciation kind="word" id={word.id} text={word.bxr} />
      <AnswerHint word={word} picked="книга" />
    </Material.Provider>
  )
  const { rerender } = render(content())
  expect(screen.queryByRole('button')).toBeNull()
  expect(screen.getByRole('status').textContent).toContain('Подсказка преподавателя')
  expect(screen.getByRole('status').textContent).toContain('Энэ гэр.')
  word.recording = { text: word.bxr, file }
  rerender(content())
  fireEvent.click(screen.getByRole('button', { name: /Послушать/ }))
  expect(play).toHaveBeenCalledOnce()
  cleanup()
  expect(pause).toHaveBeenCalled()
})
