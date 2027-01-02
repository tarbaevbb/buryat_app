import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MatchExerciseView } from './MatchExercise'
import { course } from '../../../data/course'
import { recordingUrl } from '../../../lib/recording'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('проигрывает выбранное бурятское слово, не раскрывая пару при выборе перевода', () => {
  const play = vi.fn()
  const pause = vi.fn()
  const word = course.vocab.get('ger')!
  vi.stubGlobal('Audio', class {
    constructor(url: string) {
      expect(url).toBe(recordingUrl(word.recording!.file))
    }
    play = play
    pause = pause
  })
  const pair = { vocabId: word.id, bxr: word.bxr, ru: word.ru }
  render(
    <MatchExerciseView
      exercise={{ kind: 'match', id: 'test', pairs: [pair] }}
      checked={false}
      onWrong={vi.fn()}
      onCorrect={vi.fn()}
    />,
  )
  fireEvent.click(screen.getByText(pair.ru))
  expect(screen.queryByRole('button', { name: /Послушать/ })).toBeNull()
  fireEvent.click(screen.getByText(pair.ru))
  fireEvent.click(screen.getByText(pair.bxr))
  fireEvent.click(screen.getByRole('button', { name: 'Послушать «Гэр»' }))
  expect(play).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByText(pair.ru))
  expect(pause).toHaveBeenCalledOnce()
})
