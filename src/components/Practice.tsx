import { useRef } from 'react'
import { ArrowLeft } from 'lucide-react'

export function PracticeHeader({ title, back }: { title: string; back: () => void }) {
  return (
    <div className="my-3 flex items-center gap-2">
      <button
        type="button"
        aria-label="Назад"
        className="-ml-2 grid size-11 shrink-0 place-items-center"
        onClick={back}
      >
        <ArrowLeft size={22} />
      </button>
      <h1 className="text-lg font-black">{title}</h1>
    </div>
  )
}

interface InputProps {
  value: string
  onChange: (value: string) => void
  onEnter: () => void
  disabled: boolean
}

export function BuryatInput({ value, onChange, onEnter, disabled }: InputProps) {
  const input = useRef<HTMLInputElement>(null)
  const insertLetter = (letter: string) => {
    const field = input.current
    if (!field) return
    const start = field.selectionStart ?? value.length
    const end = field.selectionEnd ?? start
    onChange(value.slice(0, start) + letter + value.slice(end))
    field.focus()
    requestAnimationFrame(() => field.setSelectionRange(start + 1, start + 1))
  }
  return (
    <>
      <input
        ref={input}
        lang="bxr"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Ответ по-бурятски"
        disabled={disabled}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        autoCorrect="off"
        className="w-full rounded-xl border-2 border-tg-secondary-bg bg-tg-bg p-3 text-lg focus:border-brand focus:outline-none"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) onEnter()
        }}
      />
      <div className="grid grid-cols-3 gap-2">
        {['ү', 'ө', 'һ'].map((letter) => (
          <button
            key={letter}
            type="button"
            disabled={disabled}
            className="rounded-xl bg-tg-secondary-bg p-3 text-lg font-black"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => insertLetter(letter)}
          >
            {letter}
          </button>
        ))}
      </div>
    </>
  )
}
