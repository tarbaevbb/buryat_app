import { useState } from 'react'
import { Users } from 'lucide-react'
import { supabase } from '../lib/supabase'

interface Scores {
  code: string | null
  rows: { id: string; name: string; xp: number; me: boolean }[]
}

export function Friends({ online }: { online: boolean }) {
  const [open, setOpen] = useState(false)
  const [scores, setScores] = useState<Scores>()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, tell] = useState('')
  async function update(action = 'list', value?: string) {
    if (!supabase || busy) return
    setBusy(true)
    tell('')
    try {
      const { data, error } = await supabase.rpc('friend_scores', {
        p_action: action,
        p_value: value ?? null,
      })
      if (error || !data) throw Error()
      setScores(data)
      if (action === 'accept') {
        setCode('')
        tell('Друг добавлен')
      }
    } catch {
      tell(
        action === 'accept'
          ? 'Проверьте код и соединение. Код действует сутки и только один раз.'
          : 'Не удалось обновить сравнение. Попробуйте снова.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mb-4 rounded-2xl border-2 border-tg-secondary-bg px-4 py-2">
      <button
        className="flex min-h-11 w-full items-center gap-2 font-bold"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open)
          if (!open && online) void update()
        }}
      >
        <Users size={18} />
        Соревнование с друзьями
      </button>
      {open &&
        (!online ? (
          <p className="pb-3 text-sm">Откройте приложение через Telegram с подключением к сети.</p>
        ) : (
          <div className="grid gap-3 pb-3 text-sm">
            <p>
              Обменяйтесь одноразовым кодом. После принятия вы оба увидите имя и XP друг друга за неделю.
              Сравнение можно отключить.
            </p>
            <ol>
              {scores?.rows.map((row) => (
                <li className="flex items-center gap-2 border-b border-tg-secondary-bg py-2" key={row.id}>
                  <span className="min-w-0 flex-1 truncate">{row.me ? 'Вы' : row.name}</span>
                  <b>{row.xp} XP</b>
                  {!row.me && (
                    <button
                      disabled={busy}
                      className="min-h-11 text-tg-link"
                      onClick={() => update('remove', row.id)}
                    >
                      Отключить
                    </button>
                  )}
                </li>
              ))}
            </ol>
            {scores?.code ? (
              <>
                <p>Код действует 24 часа. Передайте его одному другу.</p>
                <input
                  aria-label="Ваш код"
                  readOnly
                  className="w-full rounded-xl bg-tg-secondary-bg p-3"
                  value={scores.code}
                  onFocus={(e) => e.target.select()}
                />
                <div className="flex justify-between gap-2">
                  <button
                    className="min-h-11 font-bold text-tg-link"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(scores.code!)
                        tell('Код скопирован')
                      } catch {
                        tell('Выделите и скопируйте код вручную.')
                      }
                    }}
                  >
                    Скопировать код
                  </button>
                  <button disabled={busy} onClick={() => update('cancel')}>
                    Отозвать
                  </button>
                </div>
              </>
            ) : (
              <button
                disabled={busy}
                className="min-h-11 rounded-xl bg-brand/10 font-bold text-brand"
                onClick={() => update('invite')}
              >
                Пригласить друга
              </button>
            )}
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                void update('accept', code.trim())
              }}
            >
              <input
                className="min-w-0 flex-1 rounded-xl bg-tg-secondary-bg p-3"
                placeholder="Код друга"
                aria-label="Код друга"
                value={code}
                maxLength={40}
                onChange={(e) => setCode(e.target.value)}
              />
              <button className="font-bold text-tg-link disabled:opacity-50" disabled={busy || !code.trim()}>
                Принять
              </button>
            </form>
            <button className="min-h-11 font-bold text-tg-link" disabled={busy} onClick={() => update()}>
              Обновить результаты
            </button>
            {message && <p role="status">{message}</p>}
          </div>
        ))}
    </section>
  )
}
