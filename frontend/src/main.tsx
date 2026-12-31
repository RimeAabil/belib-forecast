import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import MonitoringPage from './components/MonitoringPage.tsx'
import { LangProvider } from './lib/i18n'

// Two pages: the map (/) and the monitoring page (/monitoring)
const isMonitoring = window.location.pathname.replace(/\/+$/, '') === '/monitoring'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LangProvider>
      {isMonitoring ? <MonitoringPage /> : <App />}
    </LangProvider>
  </StrictMode>,
)
