/** Keep exact integer labels readable; use extra rows instead of truncating. */
export function raisePresetLayout(width: number, amounts: number[]) {
  const area = Math.max(100, Math.min(360, width - 32));
  const fontSize = 12;
  const needed = Math.max(44, ...amounts.map(n => String(n).length * fontSize * 0.65 + 18));
  const columns = Math.max(1, Math.min(amounts.length || 1, Math.floor(area / needed)));
  const cellWidth = Math.min(area / columns, needed + 6);
  const rows = Math.ceil(amounts.length / columns);
  return { columns, cellWidth, rows, width: columns * cellWidth, fontSize };
}
