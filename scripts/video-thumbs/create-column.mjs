// One-off script: the `videos.thumb` column (text, optional). Each new clip
// gets a small picture (about 30 KB, in R2 under images/) and its displayed
// width and height, made on the athlete's phone when it uploads, stored here
// as JSON (utils/videoThumb.ts):
//   {"url":"https://…/images/<user>/….jpg","w":720,"h":1280}
// The coach's Videos tab then shows the picture instead of reading every
// clip from R2, and the feedback screens know the clip's shape without
// reading it. Unset = an older clip: the app keeps making its picture from
// the clip, so existing rows need no backfill. Until the column exists the
// app saves clips without it (no error). A text column is stored outside the
// row, so it can't run into the row size limit. Skips it if it's already
// there. Run it BEFORE the EAS update.
//
// Usage (dry run by default — prints what it would create):
//   node --env-file=.env.local scripts/video-thumbs/create-column.mjs [--apply]
// (.env.local: APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, APPWRITE_DATABASE_ID)

const { APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, APPWRITE_DATABASE_ID } = process.env
const APPLY = process.argv.includes("--apply")

for (const [name, value] of Object.entries({
  APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, APPWRITE_DATABASE_ID,
})) {
  if (!value) { console.error(`Missing env var: ${name}`); process.exit(1) }
}

async function api(method, path, body) {
  const res = await fetch(`${APPWRITE_ENDPOINT}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Appwrite-Project": APPWRITE_PROJECT_ID,
      "X-Appwrite-Key": APPWRITE_API_KEY,
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${json.message ?? ""}`)
  return json
}

const path = `/tablesdb/${APPWRITE_DATABASE_ID}/tables/videos/columns`
const { columns = [] } = await api("GET", path)
console.log(`videos: ${columns.length} columns`)
for (const c of columns) console.log(`  ${c.key}: ${c.type}${c.size ? ` ${c.size}` : ""}${c.array ? " (array)" : ""}`)
if (columns.some((c) => c.key === "thumb")) console.log("videos.thumb: already there")
else if (!APPLY) console.log("videos.thumb: would create (text, optional). Re-run with --apply.")
else {
  await api("POST", `${path}/text`, { key: "thumb", required: false })
  console.log("videos.thumb: created")
}
