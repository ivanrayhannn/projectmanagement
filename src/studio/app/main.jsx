import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './studio.css'
import App from './App.jsx'

// Studio entry (studio/index.html). Not in StrictMode: its double mount in development would start
// the 26 MB FigCraft editor twice for every file page.
createRoot(document.getElementById('root')).render(<App />)
