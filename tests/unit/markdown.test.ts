// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { renderMarkdown } from '@renderer/lib/markdown'

describe('renderMarkdown', () => {
  it('convertit le Markdown en HTML', () => {
    const html = renderMarkdown('# Titre\n\nUn **texte** avec du `code`.')
    expect(html).toContain('<h1>Titre</h1>')
    expect(html).toContain('<strong>texte</strong>')
    expect(html).toContain('<code>code</code>')
  })

  it('supprime les scripts et attributs dangereux', () => {
    const html = renderMarkdown(
      '<script>window.hacked = true</script>\n\n<img src="x" onerror="alert(1)">\n\n[clic](javascript:alert(1))',
    )
    expect(html).not.toContain('<script')
    expect(html).not.toContain('onerror')
    expect(html).not.toContain('javascript:')
  })

  it('interdit les balises de formulaire et les styles', () => {
    const html = renderMarkdown('<form action="/x"><input value="1"></form><p style="color:red">Texte</p>')
    expect(html).not.toContain('<form')
    expect(html).not.toContain('<input')
    expect(html).not.toContain('style=')
    expect(html).toContain('Texte')
  })

  it('gère une chaîne vide sans erreur', () => {
    expect(renderMarkdown('')).toBe('')
  })
})
