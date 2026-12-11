import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CheckCircle2, CloudDownload, CloudUpload, Download, LogOut, RefreshCw } from 'lucide-react'
import { buttonClass } from '../components/buttonStyles'
import { buildBackup, saveBackupFile } from '../lib/backup'
import { syncLabel, useSync } from '../lib/useSync'
import { safetyCopy, sync, type CloudSummary } from '../storage'

const inputClass =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-base outline-none placeholder:text-muted focus:border-accent sm:text-sm'

/** Settings → Sync: sign in, the first-time choice, and the sync status. */
export function SyncSettings({ panelOpen }: { panelOpen: boolean }) {
  const status = useSync()
  if (status.state === 'off') return null

  return (
    <section aria-label="Sync">
      <h3 className="mb-1.5 text-sm font-medium">Sync</h3>
      {status.state === 'signed-out' ? (
        <SignIn resuming={status.linked} pending={status.pending} />
      ) : status.state === 'choose' ? (
        // Only while the panel is open: showing this downloads a backup.
        panelOpen && <FirstSync email={status.email} />
      ) : (
        <div>
          <p className="text-sm" aria-live="polite">
            {syncLabel(status)}
            {status.email && <span className="block text-xs break-all text-muted">{status.email}</span>}
            {status.error && <span className="block text-xs text-danger">{status.error}</span>}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => void sync.syncNow()} disabled={status.state === 'syncing'} className={buttonClass('outline', 'md')}>
              <RefreshCw size={16} /> Sync now
            </button>
            <button type="button" onClick={() => void sync.signOut()} className={buttonClass('ghost', 'md')}>
              <LogOut size={16} /> Sign out
            </button>
          </div>
          <SafetyCopyButton />
        </div>
      )}
    </section>
  )
}

function SignIn({ resuming, pending }: { resuming: boolean; pending: number }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(await sync.signIn(email.trim(), password))
    setBusy(false)
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <p className="text-sm text-muted">
        {resuming
          ? `You’re signed out, so this device isn’t syncing.${pending > 0 ? ` ${pending} change${pending === 1 ? '' : 's'} will be sent when you sign in.` : ''}`
          : 'Sign in to have the same data on your laptop and phone.'}
      </p>
      <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" aria-label="Email" className={inputClass} />
      <input
        type="password"
        required
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Password"
        aria-label="Password"
        className={inputClass}
      />
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className={buttonClass('primary', 'md')}>
        {busy ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  )
}

/**
 * Signed in on this device for the first time. Before anything else, a backup
 * of this device's data is downloaded (and a copy kept in the browser). Only
 * then can you choose which data to keep.
 */
function FirstSync({ email }: { email?: string }) {
  const [cloud, setCloud] = useState<CloudSummary | null>(null) // null until the backup is made and the cloud is checked
  const [backedUp, setBackedUp] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const prepare = async () => {
    setError(null)
    try {
      const backup = await buildBackup({ includePhotos: true })
      await safetyCopy.save(backup)
      saveBackupFile(backup, 'dashboard-before-sync')
      setBackedUp(true)
      setCloud(await sync.cloudSummary())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    }
  }
  const prepared = useRef(false) // React runs effects twice in development; one download is enough
  useEffect(() => {
    if (prepared.current) return
    prepared.current = true
    void prepare()
  }, [])

  const run = async (label: string, action: () => Promise<void>) => {
    setBusy(label)
    setError(null)
    try {
      await action()
      window.location.reload() // simplest way to make every section reload its data
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Nothing on this device was changed.')
      setBusy(null)
    }
  }

  const inCloud = cloud && `${cloud.dailies} dailies, ${cloud.todos} to-dos, ${cloud.days} days of history and ${cloud.photos} photos`

  const upload = () => {
    if (cloud && !cloud.empty && !window.confirm(`The cloud already has data: ${inCloud}.\n\nReplace ALL of it with this device's data? Your other devices will change too.`)) return
    void run('Uploading…', sync.uploadAll)
  }
  const replace = () => {
    if (!window.confirm(`Replace everything on this device with the cloud's data (${inCloud})?\n\nA backup of this device was just downloaded.`)) return
    void run('Downloading…', sync.replaceAll)
  }

  const choice = 'flex w-full items-start gap-3 rounded-xl border border-line bg-surface p-3 text-left transition hover:border-accent disabled:pointer-events-none disabled:opacity-40 motion-reduce:transition-none'

  return (
    <div className="space-y-2 rounded-xl border border-accent/50 bg-accent-soft p-3">
      <p className="text-sm">
        Signed in{email && <span className="break-all"> as {email}</span>}. Which data do you want to keep?
      </p>
      <p className="flex items-center gap-1.5 text-xs text-muted" aria-live="polite">
        {backedUp ? (
          <>
            <CheckCircle2 size={14} className="shrink-0 text-done" aria-hidden /> Backup of this device downloaded.
            {cloud && (cloud.empty ? ' The cloud is empty.' : ` In the cloud: ${inCloud}.`)}
          </>
        ) : (
          !error && 'Making a backup of this device first…'
        )}
      </p>

      <button type="button" onClick={upload} disabled={!cloud || !!busy} className={choice}>
        <CloudUpload size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden />
        <span>
          <span className="block text-sm font-medium">Upload this device’s data</span>
          <span className="block text-xs text-muted">Do this first, on the device with the data you want to keep (your laptop).</span>
        </span>
      </button>
      <button type="button" onClick={replace} disabled={!cloud || cloud.empty || !!busy} className={choice}>
        <CloudDownload size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden />
        <span>
          <span className="block text-sm font-medium">Replace this device’s data with the cloud’s</span>
          <span className="block text-xs text-muted">Do this on your other device afterwards (your phone).</span>
        </span>
      </button>

      {busy && <p className="text-sm">{busy} Keep this page open.</p>}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}{' '}
          {!cloud && (
            <button type="button" onClick={() => void prepare()} className="underline">
              Try again
            </button>
          )}
        </p>
      )}
      <button type="button" onClick={() => void sync.signOut()} disabled={!!busy} className={buttonClass('ghost')}>
        Cancel and sign out
      </button>
    </div>
  )
}

/** The copy kept from just before this device first synced, in case it's ever needed. */
function SafetyCopyButton() {
  const [copy, setCopy] = useState<{ blob: Blob; createdAt: string } | null>(null)
  useEffect(() => {
    safetyCopy.get().then(setCopy, () => {})
  }, [])
  if (!copy) return null
  return (
    <button type="button" onClick={() => saveBackupFile(copy.blob, 'dashboard-before-sync')} className={`${buttonClass('ghost')} mt-1`}>
      <Download size={14} /> Backup from before syncing ({new Date(copy.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })})
    </button>
  )
}
