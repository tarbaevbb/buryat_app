export const voiceBucket = 'buryat-voices'
export const maxSeconds = 15
export const rate = 24000
export const voiceName = /^(local|cloud)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.wav$/

export function recordingUrl(file: string) {
  if (!voiceName.test(file)) return
  if (file.startsWith('local/')) {
    const base = /\/admin\/(?:index\.html)?$/.test(location.pathname) ? '../' : './'
    return new URL(base + 'voices/' + file, document.baseURI).href
  }
  const url = import.meta.env.VITE_SUPABASE_URL
  if (url) return url + '/storage/v1/object/public/' + voiceBucket + '/' + file
}
