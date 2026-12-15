import { describe, expect, it } from 'vitest'
import { berechne } from '../../src/engine'
import type { Eingabe } from '../../src/model/eingabe'
import { eingabe, kind } from './hilfen'

const codes = (aendern: (e: Eingabe) => void = () => {}): string[] => berechne(eingabe(aendern)).hinweise.map((h) => h.code)
const hinweis = (code: string, aendern: (e: Eingabe) => void) => berechne(eingabe(aendern)).hinweise.find((h) => h.code === code)

describe('Hinweise', () => {
  it('Standardeingabe: nur der Rechtsstand', () => {
    expect(codes()).toEqual(['rechtsstand-offen'])
    expect(hinweis('rechtsstand-offen', () => {})!.stufe).toBe('info')
  })

  it('Beitrag unter 120 € (Warnung), auch im angebrochenen letzten Jahr', () => {
    const h = hinweis('beitrag-unter-120', (e) => (e.avd.beitragsphasen = [{ abJahr: 2027, monatsbeitrag: 5 }]))
    expect(h?.stufe).toBe('warnung')
    // 10 €/Monat: volle Jahre erreichen 120 €; 2059 (nur Januar) nicht
    const zehn = (e: Eingabe) => (e.avd.beitragsphasen = [{ abJahr: 2027, monatsbeitrag: 10 }])
    expect(hinweis('beitrag-unter-120', zehn)?.text).toContain('2059')
    expect(
      codes((e) => {
        zehn(e)
        e.person.geburtsdatum = '1992-12-15'
      }),
    ).not.toContain('beitrag-unter-120')
  })

  it('über 1.800 € eigener Beitrag (Info); die reinvestierte Erstattung allein löst ihn nicht aus', () => {
    expect(hinweis('ueber-1800', (e) => (e.avd.beitragsphasen = [{ abJahr: 2027, monatsbeitrag: 200 }]))?.stufe).toBe('info')
    const r = berechne(eingabe())
    expect(r.anspar[2]!.reinvestiert).toBeGreaterThan(0)
    expect(r.hinweise.map((h) => h.code)).not.toContain('ueber-1800')
  })

  it('über der Einzahlungsgrenze je Vertrag (Warnung)', () => {
    const viel = (e: Eingabe) => (e.avd.beitragsphasen = [{ abJahr: 2027, monatsbeitrag: 1140 }])
    const h = hinweis('ueber-einzahlungsgrenze', viel)
    expect(h?.stufe).toBe('warnung')
    expect(h?.text).toMatch(/€/)
    expect(
      codes((e) => {
        viel(e)
        e.avd.vertraege = 2
      }),
    ).not.toContain('ueber-einzahlungsgrenze')
    // nicht angelegtes Geld fließt auch nicht in den ETF
    const r = berechne(eingabe(viel))
    expect(r.anspar[1]!.eigenbeitrag).toBeCloseTo(6840, 9)
    expect(r.anspar[1]!.etfEinzahlung).toBeCloseTo(6840, 9)
  })

  it('Auszahlung vor 65 nur mit früherer gesetzlicher Rente', () => {
    expect(hinweis('auszahlung-vor-65', (e) => (e.person.auszahlungAbAlter = 63))?.stufe).toBe('warnung')
    expect(
      codes((e) => {
        e.person.auszahlungAbAlter = 63
        e.person.fruehereGesetzlicheRente = true
      }),
    ).not.toContain('auszahlung-vor-65')
  })

  it('Vertragsbeginn vor 2027 (Warnung), Beiträge davor ungefördert', () => {
    const vorher = (e: Eingabe) => (e.person.vertragsbeginn = '2026-07')
    expect(hinweis('vertragsbeginn-vor-2027', vorher)?.stufe).toBe('warnung')
    const r = berechne(eingabe(vorher))
    expect(r.anspar[0]!.jahr).toBe(2026)
    expect(r.anspar[0]!.zulagen.summe).toBe(0)
    expect(r.anspar[0]!.gefoerderterBeitrag).toBe(0)
    expect(r.anspar[0]!.avdKapitalUngefoerdert).toBeGreaterThan(900)
  })

  it('Kinder: Kindergeld nach 18, Zulage beim anderen Elternteil, Kinderzulage ersetzt Steuerersparnis', () => {
    expect(
      hinweis('kindergeld-nach-18', (e) => (e.kinder.liste = [kind('2020-01-10', { kindergeldBis: { art: 'alter', alter: 25 } })]))
        ?.stufe,
    ).toBe('info')
    expect(codes((e) => (e.kinder.liste = [kind('2020-01-10')]))).not.toContain('kindergeld-nach-18')
    expect(hinweis('zulage-anderer-elternteil', (e) => (e.kinder.liste = [kind('2020-01-10', { zulageAn: 'anderer' })]))?.stufe).toBe(
      'info',
    )
    const h = hinweis('kinderzulage-ersetzt-steuerersparnis', (e) => {
      e.einkommen.phasen = [{ abJahr: 2027, art: 'zve', betrag: 90_000, steigerung: 0 }]
      e.kinder.liste = [kind('2026-05-10')]
    })
    expect(h?.stufe).toBe('info')
    expect(h?.text).toMatch(/\d €/)
  })

  it('Brutto bei Zusammenveranlagung (Warnung)', () => {
    expect(hinweis('brutto-zusammen', (e) => (e.einkommen.veranlagung = 'zusammen'))?.stufe).toBe('warnung')
    expect(
      codes((e) => {
        e.einkommen.veranlagung = 'zusammen'
        e.einkommen.phasen = [{ abJahr: 2027, art: 'zve', betrag: 80_000, steigerung: 0 }]
      }),
    ).not.toContain('brutto-zusammen')
  })

  it('nicht förderberechtigt (Info): keine Zulagen, keine Steuerersparnis', () => {
    const r = berechne(eingabe((e) => (e.avd.foerderberechtigt = false)))
    expect(r.hinweise.find((h) => h.code === 'nicht-foerderberechtigt')?.stufe).toBe('info')
    expect(r.avd.zulagen.summe).toBe(0)
    expect(r.avd.steuerersparnis).toBe(0)
    expect(r.anspar.every((z) => z.avdKapitalGefoerdert === 0)).toBe(true)
  })

  it('Texte sind deutsch und nicht leer, Codes eindeutig', () => {
    const r = berechne(
      eingabe((e) => {
        e.person.vertragsbeginn = '2026-07'
        e.person.auszahlungAbAlter = 62
        e.einkommen.veranlagung = 'zusammen'
        e.avd.beitragsphasen = [
          { abJahr: 2026, monatsbeitrag: 1140 },
          { abJahr: 2040, monatsbeitrag: 5 },
        ]
        e.kinder.liste = [kind('2020-01-10', { kindergeldBis: { art: 'unbegrenzt' } }), kind('2021-01-10', { zulageAn: 'anderer' })]
      }),
    )
    const c = r.hinweise.map((h) => h.code)
    expect(new Set(c).size).toBe(c.length)
    expect(c).toEqual(
      expect.arrayContaining([
        'vertragsbeginn-vor-2027',
        'auszahlung-vor-65',
        'beitrag-unter-120',
        'ueber-1800',
        'ueber-einzahlungsgrenze',
        'kindergeld-nach-18',
        'zulage-anderer-elternteil',
        'brutto-zusammen',
        'rechtsstand-offen',
      ]),
    )
    for (const h of r.hinweise) expect(h.text.length).toBeGreaterThan(20)
  })
})
