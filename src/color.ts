import type { RGBA } from './types.ts'

/**
 * Convertit une couleur RGBA Figma (canaux 0..1) en chaîne hexadécimale.
 * Retourne "#RRGGBB" quand alpha === 1, sinon "#RRGGBBAA".
 * Retourne "#000000" si un canal est NaN/Infinity (entrée malformée).
 */
export function rgbaToHex(color: RGBA): string {
  const channels = [color.r, color.g, color.b, color.a]
  if (channels.some((c) => !Number.isFinite(c))) return '#000000'

  const to255 = (c: number) => {
    const clamped = Math.max(0, Math.min(1, c))
    return Math.round(clamped * 255)
  }
  const hex2 = (n: number) => n.toString(16).padStart(2, '0').toUpperCase()

  const r = hex2(to255(color.r))
  const g = hex2(to255(color.g))
  const b = hex2(to255(color.b))

  const aValue = Math.max(0, Math.min(1, color.a))
  if (aValue === 1) return `#${r}${g}${b}`
  const a = hex2(to255(color.a))
  return `#${r}${g}${b}${a}`
}
