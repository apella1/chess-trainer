/** "12. Bxe2" for White's move, "12... Bxf4" for Black's (ply is 1-based). */
export function moveLabel(ply: number, san: string): string {
  const number = Math.ceil(ply / 2);
  return ply % 2 === 1 ? `${number}. ${san}` : `${number}... ${san}`;
}
