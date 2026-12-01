import { useState } from "react";
import { Loader2, Play, Square, Trash2 } from "lucide-react";
import type { DockerAction, DockerContainer, DockerTarget } from "@mojito/shared";
import { Button } from "@/components/ui/button";
import { useDockerAction } from "@/hooks/useDocker";
import { volumePlan } from "@/lib/docker";
import { DeleteDockerDialog } from "./DeleteDockerDialog";

const VIEW: Record<DockerAction, { verb: string; Icon: typeof Play }> = {
  start: { verb: "Start", Icon: Play },
  stop: { verb: "Stop", Icon: Square },
  remove: { verb: "Delete", Icon: Trash2 },
};

interface Props {
  host: string | null;
  target: DockerTarget;
  label: string;
  actions: DockerAction[];
  /** The containers a Delete removes, and every container on the host (for the volumes it would keep). */
  targets: DockerContainer[];
  all: DockerContainer[];
  /** The Delete dialog's line under its title. */
  detail: string;
}

/** A row's Start/Stop/Delete: icons on a phone, icon and word from `sm`. Delete asks first. */
export function DockerActions({ host, target, label, actions, targets, all, detail }: Props) {
  const mutation = useDockerAction(host);
  const [confirming, setConfirming] = useState(false);
  const pending = mutation.isPending ? mutation.variables?.action : undefined;

  return (
    <div className="flex shrink-0 items-center gap-1">
      {actions.map((action) => {
        const { verb, Icon } = VIEW[action];
        return (
          <Button
            key={action}
            variant="ghost"
            size="sm"
            className="max-sm:size-9 max-sm:px-0"
            aria-label={`${verb} ${label}`}
            title={`${verb} ${label}`}
            disabled={mutation.isPending}
            onClick={() => (action === "remove" ? setConfirming(true) : mutation.mutate({ target, action, label }))}
          >
            {pending === action ? <Loader2 size={16} className="animate-spin" /> : <Icon size={16} />}
            <span className="max-sm:sr-only">{verb}</span>
          </Button>
        );
      })}
      {confirming && (
        <DeleteDockerDialog
          label={label}
          detail={detail}
          volumes={volumePlan(targets, all)}
          pending={mutation.isPending}
          onCancel={() => setConfirming(false)}
          onConfirm={(volumes) =>
            mutation.mutate({ target, action: "remove", volumes, label }, { onSettled: () => setConfirming(false) })
          }
        />
      )}
    </div>
  );
}
