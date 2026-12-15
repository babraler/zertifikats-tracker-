/**
 * AVD-Konto mit zwei Töpfen (§ 22 Nr. 5 EStG):
 * - gefördert (G): Beiträge bis zur Förderhöchstgrenze, Zulagen und Erträge darauf – im Alter voll steuerpflichtig;
 * - ungefördert (U): Beiträge darüber, Startkapital, nachträgliche Erstattungen – im Alter nur der Ertrag (Basis = Beiträge).
 * Beiträge des laufenden Jahres liegen bis zum Jahresabschluss vorläufig im Topf P (gefördert, falls der Mindestbeitrag
 * erreicht wird; sonst wandern sie mit ihrer Basis in U).
 * Kosten werden anteilig aus allen Töpfen entnommen und mindern nur den Wert (nicht die Basis).
 */

export interface AvdAuszahlung {
  /** Anteil aus gefördertem Kapital (voll steuerpflichtig). */
  gefoerdert: number
  /** Anteil aus ungefördertem Kapital. */
  ungefoerdert: number
  /** Ertragsanteil des ungeförderten Anteils (steuerpflichtig, ggf. zur Hälfte). */
  ertrag: number
}

export class AvdKonto {
  G = 0
  P = 0
  pBasis = 0
  U = 0
  uBasis = 0
  /** Kosten, die mangels Kapital noch nicht entnommen werden konnten. */
  private rueckstand = 0

  get kapital(): number {
    return this.G + this.P + this.U
  }

  /** Beitrag (brutto) mit vorläufig gefördertem Teil `inP`; `aa` = Ausgabeaufschlag als Anteil. */
  einzahlen(inP: number, inU: number, aa: number): void {
    this.P += inP * (1 - aa)
    this.pBasis += inP
    this.U += inU * (1 - aa)
    this.uBasis += inU
    this.nachholen()
  }

  /** Gutschrift in den geförderten Topf (Zulagen; im FF-Modus auch das Startkapital). */
  gefoerdertGutschreiben(betrag: number, aa: number): void {
    this.G += betrag * (1 - aa)
    this.nachholen()
  }

  wachsen(faktor: number): void {
    this.G *= faktor
    this.P *= faktor
    this.U *= faktor
  }

  /** Kosten anteilig entnehmen; was nicht gedeckt ist, wird später nachgeholt. Liefert den entnommenen Betrag. */
  belasten(kosten: number): number {
    this.rueckstand += kosten
    return this.nachholen()
  }

  private nachholen(): number {
    if (this.rueckstand <= 0) return 0
    const k = this.kapital
    if (k <= 0) return 0
    const betrag = Math.min(this.rueckstand, k)
    const q = 1 - betrag / k
    this.G *= q
    this.P *= q
    this.U *= q
    this.rueckstand -= betrag
    return betrag
  }

  /** Jahresabschluss: vorläufig geförderte Beiträge werden gefördert oder (unter dem Mindestbeitrag) ungefördert. */
  jahresabschluss(gefoerdert: boolean): void {
    if (gefoerdert) {
      this.G += this.P
    } else {
      this.U += this.P
      this.uBasis += this.pBasis
    }
    this.P = 0
    this.pBasis = 0
  }

  /** Auszahlung anteilig aus beiden Töpfen; die Basis des ungeförderten Topfes sinkt im selben Verhältnis. */
  auszahlen(betrag: number): AvdAuszahlung {
    const k = this.kapital
    if (k <= 0 || betrag <= 0) return { gefoerdert: 0, ungefoerdert: 0, ertrag: 0 }
    const q = Math.min(1, betrag / k)
    const gef = (this.G + this.P) * q
    const ungef = this.U * q
    const basis = this.uBasis * q
    this.G -= this.G * q
    this.P -= this.P * q
    this.U -= ungef
    this.uBasis -= basis
    if (q === 1) {
      this.G = 0
      this.P = 0
      this.U = 0
      this.uBasis = 0
    }
    return { gefoerdert: gef, ungefoerdert: ungef, ertrag: Math.max(0, ungef - basis) }
  }
}
