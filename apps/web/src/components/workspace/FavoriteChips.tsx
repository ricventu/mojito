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
  if (favorites.length === 0) return null;
  const active = activeFavorite(favorites, canonicalSearch(filters));

  return (
    <div className={cn("flex gap-1 overflow-x-auto", className)}>
      {favorites.map((fav, i) => (
        <Button
          key={fav.name}
          variant={i === active ? "secondary" : "ghost"}
          size="sm"
          className={cn("h-7 shrink-0 px-2 font-normal", i !== active && "text-muted-foreground")}
          aria-pressed={i === active}
          onClick={() => setFilters(i === active ? NO_FILTERS : parseFilters(new URLSearchParams(fav.search)))}
        >
          <Star className={cn("size-3.5", i === active && "fill-current")} />
          <span className="max-w-40 truncate">{fav.name}</span>
        </Button>
      ))}
    </div>
  );
}
