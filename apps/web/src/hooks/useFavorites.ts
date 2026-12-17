import type { Favorite } from "@mojito/shared";
import { useSettingsList, type SettingsList } from "@/hooks/useSettingsList";
import { favoritesMutationKey } from "@/lib/queryKeys";

const NONE: Favorite[] = [];

export interface Favorites {
  favorites: Favorite[];
  /** Settings have loaded. Until then there is no list to edit, and `save` refuses. */
  ready: boolean;
  save: SettingsList<Favorite>["save"];
}

/** The saved filter sets. */
export function useFavorites(): Favorites {
  const { list, save } = useSettingsList("favorites", favoritesMutationKey, "Saving favourites failed");
  return { favorites: list ?? NONE, ready: list !== undefined, save };
}
