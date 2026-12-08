import React from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/barlow-condensed/700.css'
import '@fontsource/barlow-condensed/900.css'
import '@fontsource/dm-sans/400.css'
import '@fontsource/dm-sans/600.css'
import '@fontsource/dm-sans/700.css'
import '@fontsource/ibm-plex-mono/500.css'
import './styles.css'
import { PublicSite } from './public.jsx'
import { StaffSite } from './staff.jsx'

const path = window.location.pathname.replace(/\/$/, '') || '/'
const staff = ['/admin', '/kuhinja', '/kitchen', '/strezba', '/floor'].includes(path)
createRoot(document.getElementById('root')).render(staff ? <StaffSite path={path}/> : <PublicSite path={path}/>)
