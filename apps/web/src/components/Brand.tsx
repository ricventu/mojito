import { useSyncExternalStore } from "react";
import { ChevronDown, Monitor } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { usePeers } from "@/hooks/usePeers";
import { peerHref } from "@/lib/peers";
import { getToken, subscribeToken } from "@/lib/token";

/**
 * "Mojito", and with other machines the name of this one, opening a menu of the others: each a plain
 * link to its own client (`peerHref`, the token it already shares), in the same tab, so Back returns.
 */
export function Brand() {
  const answer = usePeers().data;
  const token = useSyncExternalStore(subscribeToken, getToken);
  const peers = answer?.peers ?? [];
  if (!answer || peers.length === 0) return <span className="truncate px-2 text-sm font-semibold max-lg:px-0 max-lg:text-base">Mojito</span>;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        aria-label={`Mojito on ${answer.self}: other machines`}
        className="flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-md px-2 text-sm max-lg:-ml-2 max-lg:text-base outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-focus pointer-coarse:h-10"
      >
        <span className="shrink-0 font-semibold">Mojito</span>
        <span className="min-w-0 truncate text-sm text-muted-foreground">{answer.self}</span>
        <ChevronDown size={14} className="shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-48">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Open Mojito on</DropdownMenuLabel>
        {peers.map((peer) =>
          peer.online ? (
            <DropdownMenuItem key={peer.name} asChild>
              <a href={peerHref(peer, "/", token)}>
                <Monitor size={16} /> {peer.name}
              </a>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem key={peer.name} disabled>
              <Monitor size={16} /> {peer.name} <span className="ml-auto pl-4 text-xs">offline</span>
            </DropdownMenuItem>
          ),
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
