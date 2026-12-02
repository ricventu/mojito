import type { SessionMeta } from "@mojito/shared";
import { splitLoose } from "@/lib/board";
import { EndedSessions } from "./EndedSessions";
import { LooseSessionRow } from "./LooseSessionRow";

/**
 * A project's loose sessions as one plain list (a name needs the room): the live ones first, then
 * the ended ones under a heading that removes them all.
 */
export function LooseSessions({ project, loose }: { project: string; loose: SessionMeta[] }) {
  const { live, ended } = splitLoose(loose);
  return (
    <div className="flex flex-col gap-2">
      {live.length > 0 && (
        <ul className="flex flex-col gap-2">
          {live.map((s) => (
            <LooseSessionRow key={s.id} session={s} />
          ))}
        </ul>
      )}
      <EndedSessions ended={ended} label={`Ended sessions in ${project}`} />
    </div>
  );
}
