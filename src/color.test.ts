import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rgbaToHex } from './color.ts'

test('rgbaToHex: pure white opaque → #FFFFFF', () => {
  assert.equal(rgbaToHex({ r: 1, g: 1, b: 1, a: 1 }), '#FFFFFF')
})

test('rgbaToHex: pure black opaque → #000000', () => {
  assert.equal(rgbaToHex({ r: 0, g: 0, b: 0, a: 1 }), '#000000')
})

test('rgbaToHex: mid gray → rounded hex', () => {
  assert.equal(rgbaToHex({ r: 0.5, g: 0.5, b: 0.5, a: 1 }), '#808080')
})

test('rgbaToHex: half-transparent red → #FF000080', () => {
  assert.equal(rgbaToHex({ r: 1, g: 0, b: 0, a: 0.5 }), '#FF000080')
})

test('rgbaToHex: fully transparent → #00000000', () => {
  assert.equal(rgbaToHex({ r: 0, g: 0, b: 0, a: 0 }), '#00000000')
})

test('rgbaToHex: known Figma value {0.1, 0.2, 0.3, 1} → #1A334D', () => {
  assert.equal(rgbaToHex({ r: 0.1, g: 0.2, b: 0.3, a: 1 }), '#1A334D')
})

test('rgbaToHex: clamps over-range channels', () => {
  assert.equal(rgbaToHex({ r: 1.5, g: -0.1, b: 0.5, a: 2 }), '#FF0080')
})

test('rgbaToHex: returns #000000 when RGBA is malformed (NaN)', () => {
  assert.equal(rgbaToHex({ r: NaN, g: 0, b: 0, a: 1 }), '#000000')
})
