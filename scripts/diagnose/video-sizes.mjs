// Read-only: how big the athletes' clips are and why they take long to open.
// For every `videos` row it asks R2 for the file size (HEAD), and for the
// newest ones it reads only the file's index (a few KB, never the video
// itself) to show codec, resolution, frame rate, video bitrate and whether
// the index sits at the start (plays while downloading) or at the end.
// Then it times a full download of the newest clips from this computer.
// Changes nothing (only GET/HEAD requests to Appwrite and R2).
//   node --env-file=.env.local scripts/diagnose/video-sizes.mjs
//   options: --limit=25 (clips shown in detail) --speed=2 (clips downloaded
//            to time them, 0 = skip) --athlete=USERNAME (only that athlete)
import { Buffer } from "node:buffer"

const { APPWRITE_ENDPOINT: E, APPWRITE_PROJECT_ID: P, APPWRITE_API_KEY: K, APPWRITE_DATABASE_ID: DB } = process.env
for (const [n, v] of Object.entries({ E, P, K, DB })) if (!v) { console.error("Missing variable", n); process.exit(1) }
const arg = (name, d) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1] ?? d
const LIMIT = Number(arg("limit", 25))
const SPEED = Number(arg("speed", 2))
const ATHLETE = arg("athlete", null)

const q = (o) => "queries[]=" + encodeURIComponent(JSON.stringify(o))
const get = async (path) => {
  const r = await fetch(E + path, { headers: { "X-Appwrite-Project": P, "X-Appwrite-Key": K } })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`GET ${path} → ${r.status} ${j.message ?? ""}`)
  return j
}
async function rows(table, queries = []) {
  const out = []
  for (let cursor; ;) {
    const qs = [...queries, { method: "limit", values: [100] }, ...(cursor ? [{ method: "cursorAfter", values: [cursor] }] : [])]
    const page = (await get(`/tablesdb/${DB}/tables/${table}/rows?${qs.map(q).join("&")}`)).rows
    out.push(...page)
    if (page.length < 100) return out
    cursor = page.at(-1).$id
  }
}

// ── Small helpers ─────────────────────────────────────────────────────────────
const MB = (b) => (b == null ? "?" : (b / 1e6).toFixed(1))
const pad = (s, n) => String(s ?? "").padEnd(n).slice(0, n)
const lpad = (s, n) => String(s ?? "").padStart(n).slice(-n)
async function pool(items, size, fn) {
  const out = new Array(items.length)
  let i = 0
  await Promise.all(Array.from({ length: size }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k) }
  }))
  return out
}
async function head(url) {
  try {
    const r = await fetch(url, { method: "HEAD" })
    if (!r.ok) return { status: r.status }
    return { status: r.status, size: Number(r.headers.get("content-length")), type: r.headers.get("content-type") }
  } catch (e) {
    return { status: "error " + (e?.message ?? e) }
  }
}
async function range(url, start, end) {
  const r = await fetch(url, { headers: { Range: `bytes=${start}-${end ?? ""}` } })
  if (r.status !== 206 && r.status !== 200) throw new Error(`range ${start}-${end ?? ""} → ${r.status}`)
  return Buffer.from(await r.arrayBuffer())
}

// ── MP4 / QuickTime index (moov) reader ───────────────────────────────────────
// Boxes: [size u32][type 4cc] (size 1 → u64 follows, size 0 → to the end).
function boxes(buf, start = 0, end = buf.length) {
  const out = []
  let off = start
  while (off + 8 <= end) {
    let size = buf.readUInt32BE(off)
    const type = buf.toString("latin1", off + 4, off + 8)
    let headerLen = 8
    if (size === 1) { size = Number(buf.readBigUInt64BE(off + 8)); headerLen = 16 }
    else if (size === 0) size = end - off
    if (size < headerLen) break
    out.push({ type, off, size, body: off + headerLen })
    off += size
  }
  return out
}
const child = (buf, box, type) => boxes(buf, box.body, Math.min(box.off + box.size, buf.length)).find((b) => b.type === type)
const children = (buf, box, type) => boxes(buf, box.body, Math.min(box.off + box.size, buf.length)).filter((b) => b.type === type)

function parseMoov(buf) {
  const moov = boxes(buf).find((b) => b.type === "moov")
  if (!moov) return null
  const info = { tracks: [] }
  const mvhd = child(buf, moov, "mvhd")
  if (mvhd) {
    const v = buf[mvhd.body]
    const ts = v === 1 ? buf.readUInt32BE(mvhd.body + 20) : buf.readUInt32BE(mvhd.body + 12)
    const dur = v === 1 ? Number(buf.readBigUInt64BE(mvhd.body + 24)) : buf.readUInt32BE(mvhd.body + 16)
    info.durationSec = ts ? dur / ts : null
  }
  for (const trak of children(buf, moov, "trak")) {
    const t = {}
    const tkhd = child(buf, trak, "tkhd")
    if (tkhd) {
      const v = buf[tkhd.body]
      const base = tkhd.body + (v === 1 ? 52 : 40) // → matrix (then width, height)
      const a = buf.readInt32BE(base), b = buf.readInt32BE(base + 4)
      t.width = buf.readUInt32BE(base + 36) / 65536
      t.height = buf.readUInt32BE(base + 40) / 65536
      t.rotated = a === 0 && Math.abs(b) === 65536
    }
    const mdia = child(buf, trak, "mdia")
    const hdlr = mdia && child(buf, mdia, "hdlr")
    t.kind = hdlr ? buf.toString("latin1", hdlr.body + 8, hdlr.body + 12) : "?"
    const mdhd = mdia && child(buf, mdia, "mdhd")
    if (mdhd) {
      const v = buf[mdhd.body]
      const ts = v === 1 ? buf.readUInt32BE(mdhd.body + 20) : buf.readUInt32BE(mdhd.body + 12)
      const dur = v === 1 ? Number(buf.readBigUInt64BE(mdhd.body + 24)) : buf.readUInt32BE(mdhd.body + 16)
      t.durationSec = ts ? dur / ts : null
    }
    const minf = mdia && child(buf, mdia, "minf")
    const stbl = minf && child(buf, minf, "stbl")
    const stsd = stbl && child(buf, stbl, "stsd")
    if (stsd) t.codec = buf.toString("latin1", stsd.body + 12, stsd.body + 16)
    const stsz = stbl && child(buf, stbl, "stsz")
    if (stsz) {
      const fixed = buf.readUInt32BE(stsz.body + 4)
      const count = buf.readUInt32BE(stsz.body + 8)
      let bytes = 0
      if (fixed) bytes = fixed * count
      else for (let i = 0; i < count && stsz.body + 12 + i * 4 + 4 <= buf.length; i++) bytes += buf.readUInt32BE(stsz.body + 12 + i * 4)
      t.samples = count
      t.bytes = bytes
    }
    info.tracks.push(t)
  }
  return info
}

// Walks the top-level boxes by reading only their headers, so the video data
// (mdat) itself is never downloaded. Returns the box order and the index.
async function inspect(url, size) {
  const order = []
  let off = 0
  let moovBuf = null
  for (let hops = 0; off < size && hops < 20; hops++) {
    const headBuf = await range(url, off, Math.min(off + 15, size - 1))
    let boxSize = headBuf.readUInt32BE(0)
    const type = headBuf.toString("latin1", 4, 8)
    if (boxSize === 1) boxSize = Number(headBuf.readBigUInt64BE(8))
    else if (boxSize === 0) boxSize = size - off
    if (boxSize < 8) break
    order.push({ type, off, size: boxSize })
    if (type === "moov") moovBuf = await range(url, off, off + boxSize - 1)
    off += boxSize
  }
  return { order, moov: moovBuf ? parseMoov(moovBuf) : null }
}

function describe(row, h, ins) {
  const dur = ins?.moov?.durationSec ?? row.durationSec ?? null
  const video = ins?.moov?.tracks.find((t) => t.kind === "vide")
  const audio = ins?.moov?.tracks.find((t) => t.kind === "soun")
  const w = video ? (video.rotated ? video.height : video.width) : null
  const hgt = video ? (video.rotated ? video.width : video.height) : null
  const fps = video?.samples && video?.durationSec ? video.samples / video.durationSec : null
  const vMbps = video?.bytes && video?.durationSec ? (video.bytes * 8) / video.durationSec / 1e6 : null
  const totalMbps = h.size && dur ? (h.size * 8) / dur / 1e6 : null
  const types = (ins?.order ?? []).map((b) => b.type)
  const moovAt = types.indexOf("moov"), mdatAt = types.indexOf("mdat")
  const index = moovAt < 0 ? "no index?" : mdatAt < 0 || moovAt < mdatAt ? "START" : "end"
  return {
    dur, w, hgt, fps, vMbps, totalMbps, index,
    codec: video?.codec ?? "?", audio: audio?.codec ?? "none",
    boxes: (ins?.order ?? []).map((b) => `${b.type}${b.type === "mdat" || b.size > 1e6 ? `(${MB(b.size)} MB)` : ""}`).join(" "),
  }
}

// ── Data ──────────────────────────────────────────────────────────────────────
const users = await rows("users", [{ method: "select", values: ["$id", "username"] }])
const nameOf = new Map(users.map((u) => [u.$id, u.username ?? u.$id]))
let videos = await rows("videos", [{ method: "orderDesc", attribute: "$createdAt" }])
if (ATHLETE) {
  const ids = users.filter((u) => (u.username ?? "").toLowerCase() === ATHLETE.toLowerCase()).map((u) => u.$id)
  if (!ids.length) { console.error(`No user "${ATHLETE}"`); process.exit(1) }
  videos = videos.filter((v) => ids.includes(v.userId))
}
const athleteIds = new Set(videos.map((v) => v.userId))
const feedback = (await rows("video_feedback", [{ method: "orderDesc", attribute: "$createdAt" }]).catch(() => []))
  .filter((f) => !ATHLETE || athleteIds.has(f.athleteId))

const hosts = [...new Set([...videos.map((v) => v.url), ...feedback.map((f) => f.bubbleVideoUrl)].filter(Boolean).map((u) => new URL(u).host))]
console.log(`Playback host(s): ${hosts.join(", ") || "none"}${hosts.some((h) => h.endsWith(".r2.dev")) ? "  ← r2.dev = Cloudflare's development URL (no cache, throttled)" : ""}`)

console.log(`\nAsking R2 for the size of ${videos.length} clips + ${feedback.length} coach feedback bubbles…`)
const heads = await pool(videos, 8, (v) => head(v.url))
const fbHeads = await pool(feedback, 8, (f) => head(f.bubbleVideoUrl))

// ── Totals ────────────────────────────────────────────────────────────────────
const ok = videos.map((v, i) => ({ v, h: heads[i] })).filter((x) => x.h.size > 0)
const missing = videos.length - ok.length
const total = ok.reduce((s, x) => s + x.h.size, 0)
const fbTotal = fbHeads.reduce((s, h) => s + (h.size > 0 ? h.size : 0), 0)
console.log(`\nClips: ${ok.length} found${missing ? `, ${missing} missing in R2` : ""} · ${(total / 1e9).toFixed(2)} GB · average ${MB(total / Math.max(1, ok.length))} MB`)
console.log(`Coach bubbles: ${fbHeads.filter((h) => h.size > 0).length} · ${(fbTotal / 1e9).toFixed(2)} GB`)
console.log(`R2 free storage is 10 GB/month (photos and other files in the bucket count too).`)

const groups = new Map()
for (const { v, h } of ok) {
  const ext = (/\.([a-z0-9]+)$/i.exec(v.key ?? v.url)?.[1] ?? "?").toLowerCase()
  const key = `${ext}${v.imported ? " imported" : " recorded"}`
  const g = groups.get(key) ?? { n: 0, bytes: 0, secs: 0, withDur: 0, bytesWithDur: 0 }
  g.n++; g.bytes += h.size
  if (v.durationSec > 0) { g.withDur++; g.secs += v.durationSec; g.bytesWithDur += h.size }
  groups.set(key, g)
}
console.log("\nBy file type:")
for (const [key, g] of groups) {
  const mbps = g.secs ? ((g.bytesWithDur * 8) / g.secs / 1e6).toFixed(1) : "?"
  const mbMin = g.secs ? (g.bytesWithDur / 1e6 / (g.secs / 60)).toFixed(0) : "?"
  console.log(`  .${pad(key, 16)} ${lpad(g.n, 4)} clips · avg ${lpad(MB(g.bytes / g.n), 6)} MB · ${lpad(mbps, 5)} Mbps · ${lpad(mbMin, 4)} MB per minute${g.withDur < g.n ? ` (rate from the ${g.withDur} with a duration)` : ""}`)
}

const perAthlete = new Map()
for (const { v, h } of ok) {
  const a = perAthlete.get(v.userId) ?? { n: 0, bytes: 0 }
  a.n++; a.bytes += h.size
  perAthlete.set(v.userId, a)
}
console.log("\nBy athlete (clips · GB · avg MB):")
for (const [id, a] of [...perAthlete].sort((x, y) => y[1].bytes - x[1].bytes)) {
  console.log(`  ${pad(nameOf.get(id) ?? id, 18)} ${lpad(a.n, 4)} · ${lpad((a.bytes / 1e9).toFixed(2), 5)} GB · ${lpad(MB(a.bytes / a.n), 6)} MB`)
}

// ── Newest clips in detail (reads only each file's index, not the video) ───────
const newest = ok.slice(0, LIMIT)
console.log(`\nNewest ${newest.length} clips (index read only, a few KB each):`)
console.log(`  ${pad("date", 10)} ${pad("athlete", 14)} ${pad("type", 20)} ${lpad("sec", 4)} ${lpad("MB", 6)} ${lpad("Mbps", 5)} ${pad("codec", 5)} ${pad("size", 10)} ${lpad("fps", 3)} ${pad("index", 6)} boxes`)
const details = await pool(newest, 4, async ({ v, h }) => {
  try { return describe(v, h, await inspect(v.url, h.size)) } catch (e) { return { error: e?.message ?? String(e) } }
})
newest.forEach(({ v, h }, i) => {
  const d = details[i]
  const type = `${v.blockType ?? "clip"}${v.imported ? "*" : ""}`
  if (d.error) { console.log(`  ${pad(v.$createdAt.slice(0, 10), 10)} ${pad(nameOf.get(v.userId), 14)} ${pad(type, 20)} could not read index: ${d.error}`); return }
  console.log(`  ${pad(v.$createdAt.slice(0, 10), 10)} ${pad(nameOf.get(v.userId), 14)} ${pad(type, 20)} ${lpad(d.dur ? Math.round(d.dur) : "?", 4)} ${lpad(MB(h.size), 6)} ${lpad(d.totalMbps?.toFixed(1) ?? "?", 5)} ${pad(d.codec, 5)} ${pad(d.w ? `${d.w}x${d.hgt}` : "?", 10)} ${lpad(d.fps ? Math.round(d.fps) : "?", 3)} ${pad(d.index, 6)} ${d.boxes}`)
})
console.log("  (* = imported from the camera roll. index START = can play while downloading; end = the player has to fetch the end of the file first)")

if (feedback.length) {
  const fbNewest = feedback.map((f, i) => ({ f, h: fbHeads[i] })).filter((x) => x.h.size > 0).slice(0, 5)
  console.log(`\nNewest ${fbNewest.length} coach feedback bubbles:`)
  const fbDetails = await pool(fbNewest, 4, async ({ f, h }) => {
    try { return describe({ durationSec: f.bubbleDurationMs / 1000 }, h, await inspect(f.bubbleVideoUrl, h.size)) } catch (e) { return { error: e?.message ?? String(e) } }
  })
  fbNewest.forEach(({ f, h }, i) => {
    const d = fbDetails[i]
    if (d.error) { console.log(`  ${f.$createdAt.slice(0, 10)} could not read index: ${d.error}`); return }
    console.log(`  ${pad(f.$createdAt.slice(0, 10), 10)} for ${pad(nameOf.get(f.athleteId), 14)} ${lpad(d.dur ? Math.round(d.dur) : "?", 4)} s ${lpad(MB(h.size), 6)} MB ${lpad(d.totalMbps?.toFixed(1) ?? "?", 5)} Mbps ${pad(d.codec, 5)} ${pad(d.w ? `${d.w}x${d.hgt}` : "?", 10)} index ${d.index}`)
  })
}

// ── Download speed from this computer ─────────────────────────────────────────
if (SPEED > 0 && ok.length) {
  console.log(`\nDownload speed from this computer (${Math.min(SPEED, ok.length)} newest clips, same as the coach's phone does today):`)
  for (const { v, h } of ok.slice(0, SPEED)) {
    const t0 = performance.now()
    const r = await fetch(v.url)
    const tHeaders = performance.now()
    let bytes = 0, tFirst = null, tOneMB = null
    const reader = r.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (tFirst == null) tFirst = performance.now()
      bytes += value.length
      if (tOneMB == null && bytes >= 1e6) tOneMB = performance.now()
    }
    const t1 = performance.now()
    const secs = (t1 - t0) / 1000
    console.log(`  ${pad(nameOf.get(v.userId), 14)} ${lpad(MB(bytes), 6)} MB in ${secs.toFixed(1)} s = ${((bytes * 8) / secs / 1e6).toFixed(1)} Mbps · first byte after ${((tFirst ?? tHeaders) - t0).toFixed(0)} ms · first MB after ${tOneMB ? ((tOneMB - t0) / 1000).toFixed(1) + " s" : "-"} · status ${r.status}${h.size !== bytes ? ` (expected ${MB(h.size)} MB)` : ""}`)
  }
}
