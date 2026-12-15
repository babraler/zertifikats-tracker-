/** Einstieg: deutsche Zod-Meldungen (z. B. beim Import), Stile, Anwendung. */
import { render } from 'preact'
import { z } from 'zod'
import { App } from './ui/App'
import './ui/styles/index.css'

z.config(z.locales.de())

const wurzel = document.getElementById('app')
if (wurzel) render(<App />, wurzel)
