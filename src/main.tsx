import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/newsreader/wght.css'
import '@fontsource-variable/figtree/wght.css'
import './styles/tokens.css'
import './styles/app.css'
import './styles/glass.css'
import { applyTheme } from './theme'
import { App } from './App'

applyTheme()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
