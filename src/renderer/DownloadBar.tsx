/** Смужка прогресу завантаження з доступною назвою й значенням */
export function DownloadBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="dl-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
      <div className="dl-bar-fill" style={{ width: `${value}%` }} />
    </div>
  )
}
