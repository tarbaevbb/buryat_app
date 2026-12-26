import { ChevronDown, Mic } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { TeachingNotes } from '../data/types'
import { recordingUrl } from '../lib/recording'
import { prepareVoice, uploadLocal } from './voiceFiles'

interface Props {
  text: string
  recording: TeachingNotes['recording']
  attach: (clip: TeachingNotes['recording']) => void
  block: (value: boolean) => void
  upload?: (name: string, blob: Blob) => Promise<void>
}

export function VoiceEditor(props: Props) {
  const [open, setOpen] = useState(false)
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <Mic size={18} aria-hidden />
        Озвучка
        <small>
          {props.recording
            ? props.recording.text === props.text
              ? 'Прикреплена'
              : 'Текст изменён'
            : 'Записать или загрузить'}
        </small>
        <ChevronDown className="chevron" size={20} aria-hidden />
      </summary>
      {open && <Recorder key={props.text} {...props} />}
    </details>
  )
}

function Recorder({ text, recording, upload, attach, block }: Props) {
  const [source, setSource] = useState<Blob>()
  const [url, setUrl] = useState<string>()
  const [status, setStatus] = useState<'idle' | 'waiting' | 'recording' | 'preparing' | 'uploading'>('idle')
  const [error, fail] = useState('')
  const [consent, setConsent] = useState(false)
  const recorder = useRef<MediaRecorder>()
  const mounted = useRef(false)
  const timer = useRef<number>()
  const busy = status !== 'idle'
  const attached = recording && recordingUrl(recording.file)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      window.clearTimeout(timer.current)
      const current = recorder.current
      if (current) {
        current.onstop = null
        if (current.state !== 'inactive') current.stop()
        current.stream.getTracks().forEach((t) => t.stop())
      }
    }
  }, [])
  useEffect(() => {
    if (!source) {
      setUrl(undefined)
      return
    }
    const next = URL.createObjectURL(source)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [source])

  async function prepare(blob: Blob) {
    setStatus('preparing')
    setConsent(false)
    setSource(undefined)
    fail('')
    try {
      setSource(await prepareVoice(blob))
    } catch (e) {
      fail(
        e instanceof Error && !(e instanceof DOMException)
          ? e.message
          : 'Не удалось прочитать запись. Попробуйте MP3 или WAV.',
      )
    } finally {
      setStatus('idle')
    }
  }

  async function start() {
    let stream: MediaStream | undefined
    setStatus('waiting')
    fail('')
    setSource(undefined)
    setConsent(false)
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!mounted.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const current = new MediaRecorder(stream)
      recorder.current = current
      const parts: Blob[] = []
      current.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data)
      }
      current.onstop = () => {
        window.clearTimeout(timer.current)
        current.stream.getTracks().forEach((t) => t.stop())
        recorder.current = undefined
        if (mounted.current) void prepare(new Blob(parts, { type: current.mimeType }))
      }
      current.start()
      setStatus('recording')
      timer.current = window.setTimeout(() => {
        if (current.state === 'recording') current.stop()
      }, 14000)
    } catch {
      stream?.getTracks().forEach((t) => t.stop())
      setStatus('idle')
      fail('Нет доступа к микрофону. Разрешите запись в браузере или загрузите готовый файл.')
    }
  }

  async function save() {
    if (!source || !consent || !text.trim() || busy) return
    setStatus('uploading')
    block(true)
    fail('')
    try {
      const file = (upload ? 'cloud/' : 'local/') + crypto.randomUUID() + '.wav'
      await (upload ?? uploadLocal)(file, source)
      attach({ file, text })
      setSource(undefined)
      setConsent(false)
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Не удалось прикрепить запись.')
    } finally {
      block(false)
      setStatus('idle')
    }
  }

  return (
    <div className="settings">
      {recording && (
        <>
          <p>Прикреплено · {recording.text}</p>
          {attached && (
            <audio
              className="max-w-full"
              controls
              preload="none"
              src={attached}
              aria-label="Прикреплённая запись"
            />
          )}
          <button type="button" disabled={busy} onClick={() => attach(undefined)}>
            Отвязать от материала
          </button>
          {attached && (
            <a className="ml-3 inline-block underline" target="_blank" rel="noreferrer" href={attached}>
              Открыть WAV
            </a>
          )}
          <small>При отвязке файл останется в хранилище.</small>
        </>
      )}
      <p>
        Прочитайте «{text}» без перевода. Микрофон остановится через 14 секунд. Готовый файл — до 15 секунд и
        8 МБ.
      </p>
      <div className="line">
        {status === 'recording' ? (
          <button type="button" onClick={() => recorder.current?.stop()}>
            Остановить запись
          </button>
        ) : (
          <button type="button" disabled={busy || !text.trim()} onClick={start}>
            Записать с микрофона
          </button>
        )}
        <label className="field">
          Загрузить файл
          <input
            type="file"
            accept="audio/*"
            disabled={busy || !text.trim()}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void prepare(file)
            }}
          />
        </label>
      </div>
      {busy && (
        <p role="status">
          {
            {
              waiting: 'Ждём разрешения на микрофон…',
              recording: 'Идёт запись…',
              preparing: 'Обрабатываем звук…',
              uploading: 'Загружаем…',
            }[status]
          }
        </p>
      )}
      {url && (
        <>
          <audio className="max-w-full" controls src={url} aria-label="Новая запись" />
          <label className="mt-3 block">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> Диктор
            разрешил публикацию записи.
          </label>
          <p>
            {upload
              ? 'После загрузки файл будет доступен по публичной ссылке. Для появления в приложении потребуется публикация курса.'
              : 'Файл попадёт в public/voices/local. Для выпуска сохраните курс и добавьте запись в Git.'}
          </p>
          <div className="line">
            <button disabled={busy} type="button" onClick={() => setSource(undefined)}>
              Отменить
            </button>
            <a className="underline" href={url} download="voice.wav">
              Скачать WAV
            </a>
            <button disabled={busy || !consent} className="primary" type="button" onClick={save}>
              Прикрепить запись
            </button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
