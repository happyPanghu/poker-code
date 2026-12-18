export function seatNumbers(room) {
  const used = new Set(),
    slots = new Map(),
    size = room.capacity;
  for (const m of room.members) {
    if (m.watching) continue;
    const n = m.seatNo;
    if (Number.isInteger(n) && n >= 0 && n < size && !used.has(n)) {
      used.add(n);
      slots.set(m.id, n);
    }
  }
  for (const m of room.members) {
    if (m.watching) continue;
    if (slots.has(m.id)) continue;
    let best = -1,
      bestGap = -1;
    for (let n = 0; n < size; n++) {
      if (used.has(n)) continue;
      const gap = used.size
        ? Math.min(
            ...[...used].map((k) =>
              Math.min(Math.abs(n - k), size - Math.abs(n - k)),
            ),
          )
        : 0;
      if (gap > bestGap) {
        best = n;
        bestGap = gap;
      }
    }
    used.add(best);
    slots.set(m.id, best);
  }
  return slots;
}
export function assignSeats(room) {
  const slots = seatNumbers(room);
  for (const m of room.members) m.seatNo = slots.get(m.id);
}
