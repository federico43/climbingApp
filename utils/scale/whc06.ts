// The WH-C06 Bluetooth crane scale (Weiheng; climbers use it as a cheap
// force gauge). It doesn't pair and has no GATT service: it broadcasts the
// reading in its advertisement's manufacturer data, a few times a second,
// while it's on. Layout from @hangtime/grip-connect (BSD-2,
// src/models/device/wh-c06.model.ts), checked against react-native-ble-plx,
// which keeps the 2-byte company id at the start on both iOS and Android:
//
//   bytes 0-1   company id 0x0100, little-endian (00 01)
//   bytes 12-13 weight, signed int16 big-endian, hundredths of the scale's unit
//   byte  16    status (stable / unit nibbles — not confirmed, not used)
//
// The scale must be set to kg (its UNIT button): the reading is taken as kg.
// Pure — no Bluetooth here (services/scale.ts).

export const WHC06_COMPANY_ID = 0x0100
export const WHC06_NAME = "IF_B7"

const WEIGHT_AT = 12
// A 300 kg scale: anything past this is a different device or a bad packet.
const MAX_KG = 310

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

// Base64 (as react-native-ble-plx gives manufacturer data) → bytes. Invalid
// input → empty.
export function base64ToBytes(b64: string | null | undefined): Uint8Array {
  const s = (b64 ?? "").replace(/[\s=]/g, "")
  if (!s || /[^A-Za-z0-9+/]/.test(s)) return new Uint8Array(0)
  const out: number[] = []
  let buf = 0
  let bits = 0
  for (const ch of s) {
    buf = (buf << 6) | B64.indexOf(ch)
    bits += 6
    if (bits >= 8) {
      bits -= 8
      out.push((buf >> bits) & 0xff)
    }
  }
  return Uint8Array.from(out)
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(" ")
}

export interface WhC06Reading {
  kg: number      // as the scale shows it (its own zero), 0.01 resolution
  status: number  // byte 16, -1 when the packet is shorter
}

// One advertisement's manufacturer data → the reading, or null when it isn't
// a WH-C06 packet.
export function parseWhC06(raw: Uint8Array): WhC06Reading | null {
  if (raw.length < WEIGHT_AT + 2) return null
  if (raw[0] !== (WHC06_COMPANY_ID & 0xff) || raw[1] !== WHC06_COMPANY_ID >> 8) return null
  const u = (raw[WEIGHT_AT] << 8) | raw[WEIGHT_AT + 1]
  const kg = (u >= 0x8000 ? u - 0x10000 : u) / 100
  if (Math.abs(kg) > MAX_KG) return null
  return { kg, status: raw.length > 16 ? raw[16] : -1 }
}

// When several devices send packets that parse, the one named like the scale
// wins (iOS often leaves the name out, so a missing name doesn't rule one out).
export function namedLikeWhC06(name: string | null | undefined): boolean {
  return !!name && (name.startsWith(WHC06_NAME) || name.toUpperCase().includes("C06"))
}
