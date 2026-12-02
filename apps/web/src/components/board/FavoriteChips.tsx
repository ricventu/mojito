import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFavorites } from "@/hooks/useFavorites";
import { activeFavorite } from "@/lib/favorites";
import { canonicalSearch, NO_FILTERS, parseFilters, type BoardFilters } from "@/lib/filters";
import { cn } from "@/lib/utils";

interface Props {
  filters: BoardFilters;
  setFilters: (next: BoardFilters) => void;
  className?: string;
}

/** One tap per favourite; the one matching the current filters is lit, and tapping it clears them. */
export function FavoriteChips({ filters, setFilters, className }: Props) {
  const { favorites } = useFavorites();
  // An empty spacer still pushes the search and Filter to the row's end.
  if (favorites.length === 0) return <div className={className} />;
  const active = activeFavorite(favorites, canonicalSearch(filters));

  return (
    // On a phone the chips bleed to the left edge as they scroll; the row's buttons sit to their right.
    <div className={cn("-ml-4 flex gap-2 overflow-x-auto pl-4 @5xl/toolbar:ml-0 @5xl/toolbar:pl-0", className)}>
      {favorites.map((fav, i) => (
        <Button
          key={fav.name}
          variant={i === active ? "default" : "outline"}
          size="sm"
          className="shrink-0"
          aria-pressed={i === active}
          onClick={() => setFilters(i === active ? NO_FILTERS : parseFilters(new URLSearchParams(fav.search)))}
        >
          <Star size={14} />
          <span className="max-w-40 truncate">{fav.name}</span>
        </Button>
      ))}
    </div>
  );
}
