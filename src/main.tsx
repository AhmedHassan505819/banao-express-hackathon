import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './ui/access.css'
import './a11y'
import { bindSounds } from './sound/hooks'
import { ASK } from './visit'

const AskPage = lazy(() => import('./ui/locks/AskPage'))
const App = lazy(() => import('./App'))

// a friend asked to let a locked memory open gets a light page of its own, no 3D house
if (!ASK) bindSounds()

// No StrictMode: its double-mount breaks drei's <Html> labels under React 19.
createRoot(document.getElementById('root')!).render(
  ASK ? (
    <Suspense fallback={null}>
      <AskPage id={ASK} />
    </Suspense>
  ) : (
    <Suspense fallback={null}>
      <App />
    </Suspense>
  ),
)
