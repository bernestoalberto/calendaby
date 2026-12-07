import { useRef, useState } from 'react'
import type { BackupImportResult } from '../domain/backup.model'

interface Props {
  onExport: () => Promise<string>
  onImport: (file: File) => Promise<BackupImportResult>
}

function restoreSummary({ addedEvents, skippedEvents, restoredSettings }: BackupImportResult): string {
  const parts: string[] = []
  parts.push(`${addedEvents} ${addedEvents === 1 ? 'entry' : 'entries'} added`)
  if (skippedEvents > 0) parts.push(`${skippedEvents} already present`)
  if (restoredSettings > 0) parts.push(`${restoredSettings} settings restored`)
  return `Backup restored: ${parts.join(', ')}.`
}

/** Export and restore controls inside Profile > Data. */
export function BackupData({ onExport, onImport }: Readonly<Props>) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<'export' | 'import' | undefined>()
  const [status, setStatus] = useState<string>()
  const [error, setError] = useState<string>()

  async function handleExport() {
    setBusy('export')
    setStatus(undefined)
    setError(undefined)
    try {
      setStatus(await onExport())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not export backup.')
    } finally {
      setBusy(undefined)
    }
  }

  async function handleFile(file: File | undefined) {
    if (!file) return
    setBusy('import')
    setStatus(undefined)
    setError(undefined)
    try {
      const result = await onImport(file)
      setStatus(restoreSummary(result))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not restore backup.')
    } finally {
      setBusy(undefined)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <div className="backup-data">
      <div className="card-foot">
        <button type="button" className="pill quiet" disabled={busy !== undefined} onClick={() => void handleExport()}>
          {busy === 'export' ? 'Exporting…' : 'Export backup'}
        </button>
        <button
          type="button"
          className="pill quiet"
          disabled={busy !== undefined}
          onClick={() => fileRef.current?.click()}
        >
          {busy === 'import' ? 'Restoring…' : 'Restore backup'}
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        hidden
        aria-label="Choose a Calendaby backup file"
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />
      {status && <output className="muted">{status}</output>}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
