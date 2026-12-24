import { X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { byProjectName } from "@/lib/board";
import { skipOptions, toggleExcluded } from "@/lib/commandForm";

/** A select item cannot have an empty value, so "All projects" travels under this one. */
const ALL = "__all__";

interface Props {
  /** The fields' ids: `<idPrefix>-project`, `<idPrefix>-skip`. */
  idPrefix: string;
  /** Null: all projects, but `excluded`. */
  project: string | null;
  excluded: string[];
  /** The projects to pick from. The one picked is always among them, mapped here or not. */
  choices: string[];
  /** This node's projects: what can be skipped. */
  mapped: string[];
  onProject(project: string | null): void;
  /** Applied to the latest list: two quick taps must both land. */
  onExcluded(update: (excluded: string[]) => string[]): void;
}

/** Where a command or a quick prompt is offered: one project, or all of them but those in "Skip on". */
export function ProjectScopeFields({ idPrefix, project, excluded, choices, mapped, onProject, onExcluded }: Props) {
  // One the server no longer maps still shows, so opening the form never changes what it edits.
  const projects = [...new Set(project ? [...choices, project] : choices)].sort(byProjectName);
  const skipChoices = skipOptions(mapped, excluded);
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${idPrefix}-project`}>Project</Label>
        <Select value={project ?? ALL} onValueChange={(v) => onProject(v === ALL ? null : v)}>
          <SelectTrigger id={`${idPrefix}-project`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All projects</SelectItem>
            {projects.map((name) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {project === null && (skipChoices.length > 0 || excluded.length > 0) && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${idPrefix}-skip`}>Skip on</Label>
          {skipChoices.length > 0 && (
            // Keyed on the list so it remounts empty after each pick: it adds, it holds no value.
            <Select key={excluded.join("\u0000")} onValueChange={(name) => onExcluded((current) => toggleExcluded(current, name, true))}>
              <SelectTrigger id={`${idPrefix}-skip`} className="w-full">
                <SelectValue placeholder="Add a project to skip" />
              </SelectTrigger>
              <SelectContent>
                {skipChoices.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {excluded.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {[...excluded].sort(byProjectName).map((name) => (
                <li key={name} className="min-w-0">
                  <Badge variant="secondary" className="max-w-full gap-1 pr-0.5">
                    <span className="truncate">{name}</span>
                    <button
                      type="button"
                      aria-label={`Offer on ${name} again`}
                      onClick={() => onExcluded((current) => toggleExcluded(current, name, false))}
                      className="rounded-sm p-0.5 outline-none hover:bg-foreground/10 focus-visible:ring-[3px] focus-visible:ring-focus"
                    >
                      <X size={12} />
                    </button>
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
