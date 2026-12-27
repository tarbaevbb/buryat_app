import { useContext, useEffect, useRef, useState } from 'react'
import { Volume2, Square } from 'lucide-react'
import { Material } from '../features/lesson/material'
import { recordingUrl } from '../lib/recording'

let playing: HTMLAudioElement | undefined

export function Pronunciation({
  kind,
  id,
  text,
  hideText = false,
}: {
  hideText?: boolean
  kind: 'word' | 'sentence'
  id: string
  text: string
}) {
  const course = useContext(Material)
  const item = (kind === 'word' ? course.vocab : course.sentences).get(id)
  const clip = item?.recording
  const url = clip && clip.text === text && item?.bxr === text && !item.needsReview && recordingUrl(clip.file)
  const player = useRef<HTMLAudioElement | null>(null)
  const [status, setStatus] = useState<'idle' | 'playing' | 'failed'>('idle')
  useEffect(() => {
    setStatus('idle')
    return () => {
      const audio = player.current
      if (audio) {
        audio.onpause = audio.onended = audio.onerror = null
        audio.pause()
        if (playing === audio) playing = undefined
        player.current = null
      }
    }
  }, [url])
  if (!url) return null
  async function play() {
    if (!url) return
    if (status === 'playing') {
      player.current?.pause()
      setStatus('idle')
      return
    }
    playing?.pause()
    const audio = new Audio(url)
    player.current = playing = audio
    audio.onpause = audio.onended = () => {
      if (player.current === audio) setStatus('idle')
    }
    audio.onerror = () => {
      if (player.current === audio) setStatus('failed')
    }
    setStatus('playing')
    try {
      await audio.play()
    } catch {
      if (player.current === audio) setStatus('failed')
    }
  }
  return (
    <span className="inline-flex flex-col items-center">
      <button
        type="button"
        onClick={play}
        aria-label={
          hideText
            ? status === 'playing'
              ? 'Остановить запись'
              : 'Послушать запись'
            : (status === 'playing' ? 'Остановить' : 'Послушать') + ' «' + text + '»'
        }
        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-sky/10 px-3 text-sm font-bold text-sky"
      >
        {status === 'playing' ? <Square size={16} /> : <Volume2 size={19} />}
        {status === 'playing' ? 'Остановить' : 'Послушать'}
      </button>
      {status === 'failed' && (
        <span role="status" className="text-xs text-tg-hint">
          Не удалось загрузить запись. Попробуйте ещё раз.
        </span>
      )}
    </span>
  )
}
