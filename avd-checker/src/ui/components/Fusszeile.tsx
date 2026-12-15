/** Fußzeile: Lizenz, Quellcode (AGPL-3.0 § 13), Herkunft des Rechenkerns, Haftung, Rechtsstand. */
import { RECHTSSTAND } from '../../model/recht'
import { FINANZFLUSS_URL, QUELLCODE_URL } from '../config'

export function Fusszeile() {
  return (
    <footer class="fuss">
      <p>
        AVD-Checker ist freie Software unter der AGPL-3.0. Quellcode:{' '}
        <a href={QUELLCODE_URL}>{QUELLCODE_URL.replace(/^https:\/\//, '')}</a>
      </p>
      <p>
        Basiert auf den Open-Source-Rechnern von Finanzfluss (<a href={FINANZFLUSS_URL}>finanzfluss/calculators</a>,
        AGPL-3.0). Kein Angebot von Finanzfluss.
      </p>
      <p>Keine Steuer- oder Anlageberatung. Alle Angaben ohne Gewähr.</p>
      <p class="fuss__klein">{RECHTSSTAND}</p>
      <p class="fuss__klein">Deine Eingaben bleiben in diesem Browser: kein Server, kein Tracking, keine Cookies.</p>
    </footer>
  )
}
