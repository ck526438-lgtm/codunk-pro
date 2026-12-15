import { describe, expect, it } from 'vitest'
import {
  MAX_UUID_BATCH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  countText,
  decodeBase64,
  encodeBase64,
  estimatePasswordStrength,
  formatJson,
  generatePassword,
  generateUuids,
  minifyJson,
  secureRandomInt,
} from '@renderer/lib/tools/textTools'

describe('formatJson / minifyJson', () => {
  it('formate un JSON valide avec une indentation de 2 espaces', () => {
    const result = formatJson('{"a":1,"b":[true,null]}')
    expect(result.ok).toBe(true)
    expect(result.output).toBe('{\n  "a": 1,\n  "b": [\n    true,\n    null\n  ]\n}')
    expect(result.error).toBeNull()
  })

  it('minifie un JSON valide', () => {
    const result = minifyJson('{\n  "a": 1,\n  "b": [true, null]\n}')
    expect(result).toEqual({ ok: true, output: '{"a":1,"b":[true,null]}', error: null })
  })

  it('signale une saisie vide', () => {
    expect(formatJson('   ').ok).toBe(false)
    expect(formatJson('   ').error).toContain('JSON')
    expect(minifyJson('').ok).toBe(false)
  })

  it('renvoie un message clair pour un JSON invalide', () => {
    const result = formatJson('{"a": }')
    expect(result.ok).toBe(false)
    expect(result.output).toBe('')
    expect(result.error).toMatch(/JSON invalide/)
  })
})

describe('Base64 UTF-8', () => {
  it('encode et décode un texte accentué', () => {
    const text = "L'été à Paris — 日本語 🚀"
    const encoded = encodeBase64(text)
    expect(encoded).not.toContain('\n')
    const decoded = decodeBase64(encoded)
    expect(decoded).toEqual({ ok: true, output: text })
  })

  it('ignore les espaces et retours à la ligne', () => {
    const encoded = encodeBase64('bonjour')
    const spaced = `${encoded.slice(0, 2)} \n ${encoded.slice(2)}`
    expect(decodeBase64(spaced)).toEqual({ ok: true, output: 'bonjour' })
  })

  it('refuse une saisie vide ou invalide', () => {
    expect(decodeBase64('   ').ok).toBe(false)
    expect(decodeBase64('%%%pas-du-base64%%%').ok).toBe(false)
  })
})

describe('UUID v4', () => {
  it('génère des UUID v4 uniques au bon format', () => {
    const uuids = generateUuids(MAX_UUID_BATCH)
    expect(uuids).toHaveLength(MAX_UUID_BATCH)
    expect(new Set(uuids).size).toBe(MAX_UUID_BATCH)
    for (const uuid of uuids) {
      expect(uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    }
  })

  it('rejette un nombre hors bornes', () => {
    expect(() => generateUuids(0)).toThrow(RangeError)
    expect(() => generateUuids(MAX_UUID_BATCH + 1)).toThrow(RangeError)
    expect(() => generateUuids(1.5)).toThrow(RangeError)
  })
})

describe('secureRandomInt', () => {
  it('reste dans [0, maxExclusive[', () => {
    for (let i = 0; i < 200; i++) {
      const value = secureRandomInt(7)
      expect(Number.isInteger(value)).toBe(true)
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(7)
    }
  })

  it('rejette une borne invalide', () => {
    expect(() => secureRandomInt(0)).toThrow(RangeError)
    expect(() => secureRandomInt(-3)).toThrow(RangeError)
  })
})

describe('generatePassword', () => {
  const allSets = { length: 24, lowercase: true, uppercase: true, digits: true, symbols: true }

  it('respecte la longueur et contient chaque catégorie sélectionnée', () => {
    for (let i = 0; i < 40; i++) {
      const password = generatePassword(allSets)
      expect(password).toHaveLength(24)
      expect(/[a-z]/.test(password)).toBe(true)
      expect(/[A-Z]/.test(password)).toBe(true)
      expect(/[0-9]/.test(password)).toBe(true)
      expect(/[^a-zA-Z0-9]/.test(password)).toBe(true)
    }
  })

  it('ne contient que les catégories demandées', () => {
    const password = generatePassword({
      length: 16,
      lowercase: false,
      uppercase: false,
      digits: true,
      symbols: false,
    })
    expect(password).toMatch(/^[0-9]{16}$/)
  })

  it('produit des mots de passe variés', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 20; i++) seen.add(generatePassword(allSets))
    expect(seen.size).toBeGreaterThan(15)
  })

  it('mélange les caractères imposés (le premier caractère varie)', () => {
    const firstCharCategories = new Set<string>()
    for (let i = 0; i < 60; i++) {
      const password = generatePassword({
        length: 8,
        lowercase: true,
        uppercase: true,
        digits: true,
        symbols: true,
      })
      const first = password.charAt(0)
      if (/[a-z]/.test(first)) firstCharCategories.add('lower')
      else if (/[A-Z]/.test(first)) firstCharCategories.add('upper')
      else if (/[0-9]/.test(first)) firstCharCategories.add('digit')
      else firstCharCategories.add('symbol')
    }
    expect(firstCharCategories.size).toBeGreaterThan(1)
  })

  it('valide les options', () => {
    expect(() => generatePassword({ ...allSets, length: PASSWORD_MIN_LENGTH - 1 })).toThrow(RangeError)
    expect(() => generatePassword({ ...allSets, length: PASSWORD_MAX_LENGTH + 1 })).toThrow(RangeError)
    expect(() =>
      generatePassword({
        length: 12,
        lowercase: false,
        uppercase: false,
        digits: false,
        symbols: false,
      }),
    ).toThrow(RangeError)
  })
})

describe('estimatePasswordStrength', () => {
  it('classe un mot de passe vide comme nul', () => {
    expect(estimatePasswordStrength('')).toEqual({ score: 0, label: 'Aucun' })
  })

  it('augmente avec la longueur et la diversité', () => {
    const weak = estimatePasswordStrength('abc')
    const medium = estimatePasswordStrength('motdepasse1')
    const strong = estimatePasswordStrength('Tr0ub4dour&3xKp!9zz')
    expect(weak.score).toBe(1)
    expect(medium.score).toBeGreaterThan(weak.score)
    expect(strong.score).toBeGreaterThanOrEqual(3)
    expect(strong.label).toBe('Excellent')
  })
})

describe('countText', () => {
  it('compte mots, caractères, phrases, lignes et temps de lecture', () => {
    const stats = countText('Bonjour le monde. Ceci est un test !\nDeuxième ligne.')
    expect(stats.words).toBe(10)
    expect(stats.sentences).toBe(3)
    expect(stats.lines).toBe(2)
    expect(stats.characters).toBe('Bonjour le monde. Ceci est un test !\nDeuxième ligne.'.length)
    expect(stats.charactersNoSpaces).toBe(
      'Bonjour le monde. Ceci est un test !\nDeuxième ligne.'.replace(/\s/g, '').length,
    )
    expect(stats.readingMinutes).toBe(1)
  })

  it('renvoie des zéros pour un texte vide', () => {
    expect(countText('')).toEqual({
      words: 0,
      characters: 0,
      charactersNoSpaces: 0,
      sentences: 0,
      lines: 0,
      readingMinutes: 0,
    })
  })

  it('estime au moins une minute dès qu’il y a du texte', () => {
    const words = Array.from({ length: 450 }, () => 'mot').join(' ')
    expect(countText(words).readingMinutes).toBe(3)
  })
})
