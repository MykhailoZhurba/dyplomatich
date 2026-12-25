/** Сцена титульного екрана: карта на столі (рендер `tools/render-title.mjs`). `dim` притемнює її під бланком чи сторінкою */
export const Backdrop = ({ dim }: { dim: boolean }) => <div className={`backdrop${dim ? ' dim' : ''}`} aria-hidden="true" />
