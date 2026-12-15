/** Banner im Finanzfluss-kompatiblen Modus. */
import { Icon } from '../components/Icon'

export function FfBanner({ ausschalten }: { ausschalten: () => void }) {
  return (
    <div class="banner banner--ff" role="note" aria-labelledby="ff-titel">
      <Icon name="info" class="banner__icon" />
      <div class="banner__text">
        <p class="banner__titel" id="ff-titel">
          Finanzfluss-kompatibler Modus
        </p>
        <p>
          Der AVD-Checker rechnet hier mit denselben Vereinfachungen wie der Finanzfluss-Rechner, damit du die Zahlen
          nebeneinanderlegen kannst. Für deine Entscheidung ist die genauere Standardrechnung gedacht.
        </p>
      </div>
      <button type="button" class="knopf knopf--zweit banner__knopf" onClick={ausschalten}>
        Modus ausschalten
      </button>
    </div>
  )
}
