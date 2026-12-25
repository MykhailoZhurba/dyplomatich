import { t } from '../i18n'
import { ICON } from '../icon'
import { Newspaper as NewspaperIcon } from 'lucide-react'
import type { Press } from './usePress'

/** «Читати газети» з позначкою нового випуску */
export function ReadButton({ press }: { press: Press }) {
  return (
    <button type="button" className="read-papers" onClick={press.openPaper}>
      <NewspaperIcon {...ICON} /> {t('press.read')}
      {press.unread && <span className="tag paper-new">{t('press.new')}</span>}
    </button>
  )
}
