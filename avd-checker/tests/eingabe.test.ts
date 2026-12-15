import { describe, expect, it } from 'vitest'
import { EingabeSchema, parseEingabe, standardEingabe } from '../src/model/eingabe'

describe('Eingabemodell', () => {
  it('Standardwerte sind gültig', () => {
    expect(EingabeSchema.safeParse(standardEingabe(new Date('2026-12-15'))).success).toBe(true)
  })
  it('ergänzt fehlende Felder aus den Standardwerten', () => {
    const r = parseEingabe({ profilName: 'Test', avd: { dynamik: 1 } }, new Date('2026-12-15'))
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.eingabe.profilName).toBe('Test')
      expect(r.eingabe.avd.dynamik).toBe(1)
      expect(r.eingabe.avd.zahlweise).toBe('monatlich')
    }
  })
  it('meldet ungültige Werte', () => {
    const r = parseEingabe({ auszahlung: { teilkapitalProzent: 40 } })
    expect(r.ok).toBe(false)
  })
})
