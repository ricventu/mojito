import { useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { isHttpUrl, type AwsProfile } from "@mojito/shared";
import { SHEET_CONTENT_CLASS } from "@/components/sheets/styles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAwsCode, useAwsLoginLink } from "@/hooks/useAwsLogin";
import { awsError, awsIdentity, firstRegion, loginIsOver, newProfileProblems, readAwsDraft, writeAwsDraft, type NewAwsProfile } from "@/lib/awsLogin";

interface Props {
  host: string | null;
  /** The machine's name, with peers only. */
  machine: string | null;
  /** The profile to sign in to, null to add one. */
  profile: AwsProfile | null;
  /** The host's profiles: a new one needs another name. */
  listed: AwsProfile[];
  onClose: () => void;
}

/**
 * A login in two steps: AWS's page in a new tab, then the code it shows; a new profile first says its name
 * and region. Mounted per opening; opened again while the first login still waits (the phone reloaded the
 * app), it gets the same link back.
 */
export function AwsLoginSheet({ host, machine, profile, listed, onClose }: Props) {
  const [draft, setDraft] = useState<NewAwsProfile>(() => readAwsDraft(loadDraft(), host, Date.now()) ?? { name: "", region: firstRegion(listed) });
  const [named, setNamed] = useState(false);
  const adding = profile === null;
  const name = profile?.name ?? draft.name;
  const identity = profile && awsIdentity(profile);

  // Dated again whenever the host starts the login's time again.
  const keepDraft = () => saveDraft(writeAwsDraft(host, draft, Date.now()));

  let what: string;
  if (adding) what = named ? "The account you sign in with becomes this profile's." : "It is created once you have signed in.";
  else what = identity ? `Sign in as ${identity}.` : "Sign in with the account this profile uses.";

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="bottom"
        className={SHEET_CONTENT_CLASS}
        tabIndex={-1}
        // Focused on itself: a field would raise the phone's keyboard before the first step.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
      >
        <SheetHeader className="pr-12">
          <SheetTitle>{adding && !named ? "New AWS profile" : `AWS login: ${name}`}</SheetTitle>
          <SheetDescription>
            {machine && `On ${machine}. `}
            {what}
          </SheetDescription>
        </SheetHeader>
        {adding && !named ? (
          <NewProfileForm
            draft={draft}
            listed={listed}
            onChange={setDraft}
            onContinue={() => {
              keepDraft();
              setNamed(true);
            }}
          />
        ) : (
          <LoginSteps
            host={host}
            profile={name}
            newRegion={adding ? draft.region : null}
            onBack={adding ? () => setNamed(false) : undefined}
            onRenew={adding ? keepDraft : undefined}
            onSignedIn={() => {
              // By then another profile may be on its way: its draft stays.
              if (adding && readAwsDraft(loadDraft(), host, Date.now())?.name === draft.name) saveDraft(null);
            }}
            onClose={onClose}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

interface FormProps {
  draft: NewAwsProfile;
  listed: AwsProfile[];
  onChange: (draft: NewAwsProfile) => void;
  onContinue: () => void;
}

function NewProfileForm({ draft, listed, onChange, onContinue }: FormProps) {
  // Nothing is called wrong while it is still being typed.
  const [tried, setTried] = useState(false);
  const problems = newProfileProblems(draft, listed);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (problems.name || problems.region) setTried(true);
    else onContinue();
  }

  const field = (key: keyof NewAwsProfile, label: string, placeholder?: string) => {
    const problem = tried ? problems[key] : null;
    return (
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`aws-new-${key}`}>{label}</Label>
        <Input
          id={`aws-new-${key}`}
          value={draft[key]}
          onChange={(e) => onChange({ ...draft, [key]: e.target.value.trim() })}
          placeholder={placeholder}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `aws-new-${key}-error` : undefined}
        />
        {problem && (
          <p id={`aws-new-${key}-error`} role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
      </div>
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 px-4 pb-4">
      {field("name", "Name")}
      {field("region", "Region", "eu-central-1")}
      <Button type="submit">Continue</Button>
    </form>
  );
}

interface StepsProps {
  host: string | null;
  profile: string;
  /** Of a profile this login creates. */
  newRegion: string | null;
  /** Back to the new profile's name and region. */
  onBack?: () => void;
  onRenew?: () => void;
  onSignedIn: () => void;
  onClose: () => void;
}

function LoginSteps({ host, profile, newRegion, onBack, onRenew, onSignedIn, onClose }: StepsProps) {
  const [code, setCode] = useState("");
  const { link, renew } = useAwsLoginLink(host, profile, newRegion);
  // Closed while the code was on its way, the sheet that is open by then may be another's.
  const shown = useRef(false);
  useEffect(() => {
    shown.current = true;
    return () => void (shown.current = false);
  }, []);
  const finish = useAwsCode(host, profile, ({ warning }) => {
    onSignedIn();
    if (!warning && shown.current) onClose();
    if (warning && !shown.current) toast.warning(warning, { duration: Infinity, closeButton: true });
  });

  const login = link.isFetching ? undefined : link.data;
  const over = finish.isError && loginIsOver(finish.error);
  const failure = finish.isError ? finish.error : link.isFetching ? null : link.error;
  const said = failure && awsError(failure, host, newRegion !== null && !finish.isError);

  function restart() {
    setCode("");
    finish.reset();
    onRenew?.();
    void renew();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (login && code.trim() !== "" && !finish.isPending) finish.mutate({ id: login.id, code });
  }

  if (finish.data?.warning) {
    return (
      <div className="flex flex-col gap-4 px-4 pb-4">
        <p role="alert" className="text-sm break-words">
          {finish.data.warning}
        </p>
        <Button type="button" onClick={onClose}>
          Close
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 px-4 pb-4">
      {failure && (over || !login) ? (
        <>
          <p role="alert" className="text-sm break-words text-destructive">
            {said}
          </p>
          {/* With no link at all it is most often the name or the region that was refused. */}
          {onBack && (
            <Button type="button" variant={login ? "outline" : "default"} onClick={onBack}>
              Change name or region
            </Button>
          )}
          <Button type="button" variant={onBack && !login ? "outline" : "default"} onClick={restart}>
            Get a new link
          </Button>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm leading-none font-medium">1. Sign in, then copy the code AWS shows</span>
            {login && isHttpUrl(login.url) ? (
              <Button asChild variant={code ? "outline" : "default"}>
                <a href={login.url} target="_blank" rel="noreferrer">
                  <ExternalLink size={16} /> Open AWS sign-in
                </a>
              </Button>
            ) : (
              <Button type="button" disabled>
                <Loader2 size={16} className="animate-spin" /> Getting the link…
              </Button>
            )}
            <div className="flex flex-wrap gap-x-2">
              {/* The host keeps answering the login that waits: one gone stale at AWS needs a way out. */}
              <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" disabled={!login || finish.isPending} onClick={restart}>
                Get a new link
              </Button>
              {onBack && (
                <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" disabled={finish.isPending} onClick={onBack}>
                  Change name or region
                </Button>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="aws-code">2. Paste the code</Label>
            <div className="flex gap-2">
              <Input
                id="aws-code"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  if (finish.isError) finish.reset();
                }}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                disabled={finish.isPending}
                aria-invalid={failure ? true : undefined}
                aria-describedby={failure ? "aws-code-error" : undefined}
                className="min-w-0 flex-1 font-mono"
              />
              <Button type="submit" variant={code ? "default" : "outline"} disabled={!login || code.trim() === "" || finish.isPending}>
                {finish.isPending && <Loader2 size={16} className="animate-spin" />}
                {finish.isPending ? "Logging in…" : "Log in"}
              </Button>
            </div>
            {failure && (
              <p id="aws-code-error" role="alert" className="text-sm break-words text-destructive">
                {said}
              </p>
            )}
          </div>
        </>
      )}
    </form>
  );
}

const DRAFT_KEY = "mojito-aws-new-profile";

/** Best effort, as every store of this browser: without it the form just starts empty. */
function loadDraft(): string | null {
  try {
    return localStorage.getItem(DRAFT_KEY);
  } catch {
    return null;
  }
}

function saveDraft(raw: string | null) {
  try {
    if (raw === null) localStorage.removeItem(DRAFT_KEY);
    else localStorage.setItem(DRAFT_KEY, raw);
  } catch {
    // No storage.
  }
}
