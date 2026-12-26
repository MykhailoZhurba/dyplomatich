import type { PaperBody } from '../../shared/press'
import { safe } from '../i18n'
import { PaperPhoto } from './PhotoPicker'

/** Здана газета до друку: у товаришів автора й у ведучого */
export function PaperPreview({ paper }: { paper: PaperBody & { author: string } }) {
  return (
    <div className="paper-preview">
      <h4>{safe(paper.title)}</h4>
      <PaperPhoto id={paper.photo} />
      <p>{safe(paper.text)}</p>
      <small>{safe(paper.author)}</small>
    </div>
  )
}
