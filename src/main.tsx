import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@fontsource-variable/inter'
import '@fontsource/noto-sans-sinhala/400.css'
import '@fontsource/noto-sans-sinhala/600.css'
import './lib/i18n'
import './index.css'
import App from './app'
import { Connectivity } from './lib/state'

const cache = new QueryClient({ defaultOptions: { queries: { retry: 1 }, mutations: { retry: false } } })
createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={cache}>
  <BrowserRouter><Connectivity><App /></Connectivity></BrowserRouter>
</QueryClientProvider></StrictMode>)

