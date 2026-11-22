// GTFS loading for travel.mjs. CSV parsing follows build-subway.mjs (quoted fields,
// doubled quotes); lines without a quote take a fast split, since stop_times.txt has 560k rows.
import { readFileSync } from "fs"
import path from "path"

function splitCsvLine(line) {
  if (!line.includes('"')) return line.split(",")
  const fields = [], n = line.length
  let i = 0, field = ""
  while (i <= n) {
    if (i === n || line[i] === ",") { fields.push(field); field = ""; i++ }
    else if (line[i] === '"') {
      i++
      while (i < n) {
        if (line[i] === '"' && line[i + 1] === '"') { field += '"'; i += 2 }
        else if (line[i] === '"') { i++; break }
        else field += line[i++]
      }
    } else field += line[i++]
  }
  return fields
}

/** Reads one GTFS file into row objects. Throws if any of `need` is missing from the header. */
export function readGtfs(dir, file, need) {
  const lines = readFileSync(path.join(dir, file), "utf8").replace(/^﻿/, "").trim().split(/\r?\n/)
  const headers = splitCsvLine(lines[0]).map(h => h.trim())
  const missing = need.filter(f => !headers.includes(f))
  if (missing.length) throw new Error(`${file}: missing field(s) ${missing.join(", ")} (header: ${headers.join(",")})`)
  const rows = []
  for (let k = 1; k < lines.length; k++) {
    const l = lines[k]
    if (!l.trim()) continue
    const vals = splitCsvLine(l), row = {}
    for (let i = 0; i < headers.length; i++) row[headers[i]] = vals[i] ?? ""
    rows.push(row)
  }
  return rows
}

/** "HH:MM:SS" (HH may exceed 23 in GTFS) → seconds after midnight. */
export function gtfsSeconds(t) {
  const [h, m, s] = t.split(":").map(Number)
  return h * 3600 + m * 60 + s
}
