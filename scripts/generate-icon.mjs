/**
 * Génère resources/icon.png (512x512) sans dépendance externe :
 * carré arrondi dégradé bleu → violet avec un « C » blanc.
 * Usage : npm run icon
 */
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SIZE = 512
const OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'resources', 'icon.png')

function crc32(buffer) {
  let crc = 0xffffffff
  for (let i = 0; i < buffer.length; i++) {
    crc ^= buffer[i]
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const typeBuffer = Buffer.from(type, 'ascii')
  const crcBuffer = Buffer.alloc(4)
  crcBuffer.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0)
  return Buffer.concat([length, typeBuffer, data, crcBuffer])
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bits par canal
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0 // filtre « None »
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }
  const compressed = deflateSync(raw, { level: 9 })

  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function mix(a, b, t) {
  return a + (b - a) * t
}

/** Distance signée d'un rectangle arrondi centré sur (cx, cy). */
function roundedRectSdf(px, py, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(px - cx) - halfW + radius
  const qy = Math.abs(py - cy) - halfH + radius
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0))
  const inside = Math.min(Math.max(qx, qy), 0)
  return outside + inside - radius
}

/** Anneau ouvert (« C ») : couronne moins le secteur droit. */
function letterCSdf(px, py) {
  const cx = SIZE / 2
  const cy = SIZE / 2
  const dx = px - cx
  const dy = py - cy
  const dist = Math.hypot(dx, dy)
  const outer = dist - 122
  const inner = 70 - dist
  const ring = Math.max(outer, inner)
  // Ouverture à droite : secteur retiré entre -38° et +38°.
  const angle = Math.atan2(dy, dx)
  const halfGap = (38 * Math.PI) / 180
  const gapDist = Math.max(Math.abs(angle) - halfGap, 0) * dist
  const body = Math.max(ring, 46 - gapDist)
  return body
}

function shade(px, py) {
  const cx = SIZE / 2
  const cy = SIZE / 2

  // Fond : carré arrondi avec dégradé diagonal bleu → violet.
  const bg = roundedRectSdf(px, py, cx, cy, 256, 256, 112)
  const bgAlpha = clamp(0.5 - bg / 2, 0, 1)
  if (bgAlpha <= 0) return [0, 0, 0, 0]

  const t = clamp((px + py) / (2 * SIZE), 0, 1)
  let r = mix(79, 123, t)
  let g = mix(124, 63, t)
  let b = mix(255, 242, t)

  // Halo clair en haut à gauche pour un rendu moins plat.
  const glow = clamp(1 - Math.hypot(px - 150, py - 120) / 380, 0, 1)
  r = clamp(r + glow * 28, 0, 255)
  g = clamp(g + glow * 28, 0, 255)
  b = clamp(b + glow * 20, 0, 255)

  // Lettre « C » blanche.
  const letter = letterCSdf(px, py)
  const letterAlpha = clamp(0.5 - letter / 2, 0, 1)
  if (letterAlpha > 0) {
    r = mix(r, 255, letterAlpha)
    g = mix(g, 255, letterAlpha)
    b = mix(b, 255, letterAlpha)
  }
  return [Math.round(r), Math.round(g), Math.round(b), Math.round(bgAlpha * 255)]
}

function render() {
  const rgba = Buffer.alloc(SIZE * SIZE * 4)
  const samples = 3
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const [sr, sg, sb, sa] = shade(x + (sx + 0.5) / samples, y + (sy + 0.5) / samples)
          r += sr
          g += sg
          b += sb
          a += sa
        }
      }
      const count = samples * samples
      const offset = (y * SIZE + x) * 4
      rgba[offset] = Math.round(r / count)
      rgba[offset + 1] = Math.round(g / count)
      rgba[offset + 2] = Math.round(b / count)
      rgba[offset + 3] = Math.round(a / count)
    }
  }
  return rgba
}

mkdirSync(dirname(OUTPUT), { recursive: true })
const png = encodePng(SIZE, SIZE, render())
writeFileSync(OUTPUT, png)
console.log(`[CODUNK] Icône générée : ${OUTPUT} (${png.length} octets)`)
