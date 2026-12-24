import { createRoot } from 'react-dom/client'
import { Editor } from './Editor'
import '../index.css'
import './style.css'

const root = createRoot(document.getElementById('root')!)
fetch('/api/course', { headers: { 'x-editor': '1' } })
  .then((res) => res.json())
  .then((base) => root.render(<Editor initial={base} />))
  .catch(() => root.render(<p>Запустите npm run admin и откройте адрес редактора из терминала.</p>))
