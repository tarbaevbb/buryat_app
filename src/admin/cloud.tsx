import { createClient } from '@supabase/supabase-js'
import { createRoot } from 'react-dom/client'
import { CloudEditor } from './CloudEditor'
import '../index.css'
import './style.css'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key } = import.meta.env
const client =
  url && key
    ? createClient(url, key, {
        auth: {
          storageKey: 'buryat-editor-auth',
          persistSession: false,
          detectSessionInUrl: false,
          autoRefreshToken: true,
        },
      })
    : null
createRoot(document.getElementById('root')!).render(
  client ? (
    <CloudEditor client={client} />
  ) : (
    <p role="alert">Для облачного редактора настройте подключение к Supabase.</p>
  ),
)
