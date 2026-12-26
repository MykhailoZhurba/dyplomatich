import { Component, type ReactNode } from 'react'
import { t } from './i18n'

/**
 * Помилка під час малювання прибирає з вікна все, і без цього екрана лишалось би порожнє вікно без жодної кнопки.
 * Мережеву гру перед перезапуском покидаємо, щоб main і меню не розійшлись: хост продовжить її зі збереження, гравець зайде за кодом.
 */
export class CrashScreen extends Component<{ children: ReactNode }, { error: unknown }> {
  override state: { error: unknown } = { error: null }

  static getDerivedStateFromError(error: unknown): { error: unknown } {
    return { error: error ?? new Error() }
  }

  private restart = (): void => {
    window.net?.leave()
    window.location.reload()
  }

  override render(): ReactNode {
    if (this.state.error === null) return this.props.children
    return (
      <main className="modal-back">
        <section className="modal card" role="alert">
          <h2>{t('crash.title')}</h2>
          <p>{t('crash.text')}</p>
          <p className="hint">{String(this.state.error)}</p>
          <button className="primary" autoFocus onClick={this.restart}>{t('crash.menu')}</button>
        </section>
      </main>
    )
  }
}
