/** Names and descriptions of the classifier's mistake types (`chess_analysis.md`). */
export const TYPE_LABELS: Record<string, string> = {
  hanging_piece: "Hanging Piece",
  missed_mate: "Missed Mate",
  missed_check: "Missed Check",
  missed_capture: "Missed Capture",
  missed_fork: "Missed Fork",
  missed_pin: "Missed Pin",
  missed_skewer: "Missed Skewer",
  ignored_threat: "Ignored Threat",
  back_rank: "Back Rank",
  conversion: "Failed Conversion",
  opening_error: "Opening Error",
  other: "Other",
};

export const TYPE_DESCRIPTIONS: Record<string, string> = {
  hanging_piece: "You left a piece undefended or underdefended after your move",
  missed_mate: "The best move delivered checkmate",
  missed_check: "The best move gave a decisive check",
  missed_capture: "The best move won material; you played a non-capture",
  missed_fork: "The best move attacked two valuable pieces at once",
  missed_pin: "The best move pinned an opponent piece",
  missed_skewer: "The best move skewered a more valuable piece",
  ignored_threat: "Opponent's last move created a threat you didn't address",
  back_rank: "Back rank mating pattern was available",
  conversion: "You had a winning position (>75%) but let it slip",
  opening_error: "Out-of-theory move with significant loss in the opening",
  other: "Tactical mistake without a specific pattern",
};

/** The display name of a mistake type. */
export function typeLabel(type: string): string {
  return TYPE_LABELS[type] ?? type.replace(/_/g, " ");
}

