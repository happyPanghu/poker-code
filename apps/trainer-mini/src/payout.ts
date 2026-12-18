type Rect = { left: number; top: number; width: number; height: number }
export type Flight = ReturnType<typeof flightPath>

// The measured rectangles include the compact-table scale and safe-area offset.
export function flightPath(field: Rect, chip: Rect, board: Rect, ring: Rect) {
  const x = chip.left + chip.width / 2
  const y = chip.top + chip.height / 2
  const dx = ring.left + ring.width / 2 - x
  const dy = ring.top + ring.height / 2 - y
  const bottom = board.top + board.height
  const via = board.width && ring.top > bottom
  const edge =
    x + dx > board.left + board.width
      ? board.left + board.width + 12
      : board.left - 12
  const offset = (a: number, b: number) =>
    'translate3d(' + Math.round(a) + 'px,' + Math.round(b) + 'px,0)'
  function point(t: number) {
    if (via) {
      const turn = Math.min(1, t / 0.3)
      const across = Math.max(0, Math.min(1, (t - 0.2) / 0.35))
      const finish = Math.max(0, (t - 0.55) / 0.45)
      const exit = bottom + 10 - y
      return offset(
        dx +
          (edge - x - dx + (x - edge) * (1 - turn) ** 2) * (1 - finish ** 1.45),
        exit * across ** 1.35 + (dy - exit) * finish,
      )
    }
    const arc = Math.sin(t * Math.PI)
    const middle = Math.abs(dx) < 72
    return offset(
      dx * t - (middle ? 47 : 0) * arc,
      dy * t - (middle ? 0 : 32) * arc,
    )
  }
  return {
    left: x - field.left + 'px',
    top: y - field.top + 'px',
    '--lift': point(0.2),
    '--turn': point(0.3),
    '--pass': point(0.55),
    '--land': point(0.8),
    '--target': offset(dx, dy),
  }
}
