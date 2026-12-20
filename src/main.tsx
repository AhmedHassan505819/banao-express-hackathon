import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { bindSounds } from './sound/hooks'

bindSounds()

// No StrictMode: its double-mount breaks drei's <Html> labels under React 19.
createRoot(document.getElementById('root')!).render(<App />)
