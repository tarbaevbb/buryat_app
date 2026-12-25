import { createClient } from '@supabase/supabase-js'

export const editorSessionKey = 'buryat-editor-auth'

export function createEditorClient(url: string, key: string) {
  return createClient(url, key, {
    auth: {
      storageKey: editorSessionKey,
      storage: sessionStorage,
      persistSession: true,
      detectSessionInUrl: false,
      autoRefreshToken: true,
    },
  })
}
