import { totalRounds } from "@/lib/arena-types"

export type Pair = [number | null, number | null]

export interface PlannedMatch {
  round: number
  slot: number
  a: number | null
  b: number | null
  winner: number | null
  status: "pending" | "done"
}

// Classic tournament order: seed 1 meets the last seed, and the top two seeds
// can only meet in the final.
export function standardSeedOrder(size: number): number[] {
  let order = [1]
  while (order.length < size) {
    const n = order.length * 2
    order = order.flatMap((s) => [s, n + 1 - s])
  }
  return order
}

export function firstRoundPairs(ids: number[], size: number, mode: "seeded" | "order"): Pair[] {
  const matchCount = size / 2
  if (mode === "seeded") {
    const order = standardSeedOrder(size)
    return Array.from({ length: matchCount }, (_, i) => [ids[order[2 * i] - 1] ?? null, ids[order[2 * i + 1] - 1] ?? null])
  }
  // In order: 1 v 2, 3 v 4… and anyone left over gets a bye at the bottom.
  const full = ids.length - matchCount
  const pairs: Pair[] = []
  let i = 0
  for (let m = 0; m < matchCount; m++) {
    if (m < full) {
      pairs.push([ids[i], ids[i + 1]])
      i += 2
    } else {
      pairs.push([ids[i] ?? null, null])
      i += 1
    }
  }
  return pairs
}

export function planBracket(pairs: Pair[]): PlannedMatch[] {
  const size = pairs.length * 2
  const rounds = totalRounds(size)
  const plan: PlannedMatch[] = []

  for (let r = 1; r <= rounds; r++) {
    const count = size / 2 ** r
    for (let slot = 0; slot < count; slot++) {
      plan.push({ round: r, slot, a: null, b: null, winner: null, status: "pending" })
    }
  }

  pairs.forEach(([a, b], slot) => {
    if (a === null && b === null) throw new Error("Every first-round matchup needs at least one artist.")
    const match = plan[slot]
    match.a = a
    match.b = b
    const lone = a === null ? b : b === null ? a : null
    if (lone !== null && rounds > 1) {
      match.winner = lone
      match.status = "done"
      const next = plan.find((m) => m.round === 2 && m.slot === Math.floor(slot / 2))!
      if (slot % 2 === 0) next.a = lone
      else next.b = lone
    }
  })

  return plan
}
