import { createRoot } from 'react-dom/client'
import { App } from './App'
import { getLang } from './i18n'
import '@fontsource/forum/cyrillic-400.css'
import '@fontsource/forum/cyrillic-ext-400.css'
import '@fontsource/forum/latin-400.css'
import './styles.css'

document.documentElement.lang = getLang()
createRoot(document.getElementById('root')!).render(<App />)
