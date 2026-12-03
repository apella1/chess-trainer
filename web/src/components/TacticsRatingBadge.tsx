import { Link } from "react-router-dom";
import { useTacticsRating } from "@/hooks/useTacticsRating";
import { overall, ratingText } from "@/lib/tactics";

/** The overall find-the-move rating, linking to the ratings on Progress (ADR 0034). */
export default function TacticsRatingBadge() {
  const rating = useTacticsRating();
  const row = overall(rating.data, "move");
  if (!rating.data) return null;
  return (
    <Link to="/progress#tactics" className="rounded-full border px-3 py-1 text-xs font-medium hover:bg-muted">
      {row ? <>Tactics rating <span className="tabular-nums">{ratingText(row)}</span></> : "Tactics rating: not rated yet"}
    </Link>
  );
}
