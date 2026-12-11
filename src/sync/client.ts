import type { SupabaseClient } from '@supabase/supabase-js'

// The connection to Supabase. The library is downloaded only when it's needed
// (on a device that syncs, or when you sign in), so it never slows down startup.

/** The project's address, without any extra text after it such as "/rest/v1/". */
function originOf(url: string | undefined): string | null {
  try {
    return url ? new URL(url.trim()).origin : null
  } catch {
    return null
  }
}

const PROJECT_URL = originOf(import.meta.env.VITE_SUPABASE_URL as string | undefined)
const PUBLIC_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim()

/** False when the app was built without Supabase settings: sync is simply not offered. */
export const isConfigured = !!PROJECT_URL && !!PUBLIC_KEY

let client: Promise<SupabaseClient> | null = null

export function getClient(): Promise<SupabaseClient> {
  client ??= import('@supabase/supabase-js')
    .then(({ createClient }) =>
      createClient(PROJECT_URL!, PUBLIC_KEY!, {
        auth: {
          persistSession: true, // stay signed in on this device
          autoRefreshToken: true,
          detectSessionInUrl: false, // the "#" in our URL is the page router, not a sign-in link
        },
      }),
    )
    .catch((e) => {
      client = null // try again next time
      throw e
    })
  return client
}
