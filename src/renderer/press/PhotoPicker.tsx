import { useRef, useState } from 'react'
import type { PowerId } from '../../core'
import { isPhoto, type PhotoId } from '../../shared/pressPhotos'
import { t } from '../i18n'
import { ICON } from '../icon'
import { Image, Shuffle } from 'lucide-react'
import { photoOrder, photoUrl } from './photos'

const PER_PAGE = 6

const photoText = (id: PhotoId): string => t(`photo.${id}`)

/** Фото газети. Що на ньому насправді, сказано в підказці, а підпис лише називає джерело: статтю вигадує гравець */
export function PaperPhoto({ id }: { id: string | undefined }) {
  if (!isPhoto(id)) return null
  return (
    <figure className="paper-photo">
      <img src={photoUrl(id)} alt={photoText(id)} title={photoText(id)} width={720} height={480} />
      <figcaption>{t('press.photoCredit')}</figcaption>
    </figure>
  )
}

interface Props {
  photo: string | undefined
  power: PowerId
  onChange: (photo: PhotoId | undefined) => void
}

/** Вибір архівного фото: по шість випадкових */
export function PhotoPicker({ photo, power, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(0)
  const [order] = useState(() => photoOrder(power))
  const toggle = useRef<HTMLButtonElement>(null)
  const pages = Math.ceil(order.length / PER_PAGE)
  const choose = (id: PhotoId | undefined) => {
    onChange(id)
    setOpen(false)
    // натиснута кнопка зникає разом із сіткою: фокус лишається у формі
    toggle.current?.focus()
  }
  return (
    <div className="photo-field" role="group" aria-label={t('press.photo')}>
      <PaperPhoto id={photo} />
      {isPhoto(photo) && <p className="hint">{photoText(photo)}</p>}
      <div className="row">
        <button ref={toggle} type="button" className="small" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Image {...ICON} /> {photo ? t('press.photoChange') : t('press.photoAdd')}
        </button>
        {photo && <button type="button" className="small ghost" onClick={() => choose(undefined)}>{t('press.photoRemove')}</button>}
      </div>
      {open && (
        <>
          <div className="photo-grid">
            {order.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map((id) => (
              <button key={id} type="button" title={photoText(id)} aria-pressed={id === photo} onClick={() => choose(id)}>
                <img src={photoUrl(id)} alt={photoText(id)} width={720} height={480} />
              </button>
            ))}
          </div>
          <button type="button" className="small ghost" onClick={() => setPage((page + 1) % pages)}><Shuffle {...ICON} /> {t('press.photoMore')}</button>
        </>
      )}
    </div>
  )
}
