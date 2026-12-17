import { useSettingsList, type SettingsList } from "@/hooks/useSettingsList";
import { quickPromptsMutationKey } from "@/lib/queryKeys";

const NONE: string[] = [];

export interface QuickPrompts {
  quickPrompts: string[];
  /** Settings have loaded. Until then there is no list to edit, and `save` refuses. */
  ready: boolean;
  save: SettingsList<string>["save"];
}

/** The quick prompts (RIC-660), this instance's, for its own sessions and a peer's alike. */
export function useQuickPrompts(): QuickPrompts {
  const { list, save } = useSettingsList("quickPrompts", quickPromptsMutationKey, "Saving quick prompts failed");
  return { quickPrompts: list ?? NONE, ready: list !== undefined, save };
}
