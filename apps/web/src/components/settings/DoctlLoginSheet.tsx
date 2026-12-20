import { useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { isHttpUrl, type DoctlAccount, type DoctlLoginResult } from "@mojito/shared";
import { SHEET_CONTENT_CLASS } from "@/components/sheets/styles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { signedInToast, useDoctlCallback, useDoctlLoginLink, useDoctlLoginStatus } from "@/hooks/useDoctlLogin";
import { loginIsOver } from "@/lib/awsLogin";
import { accountChanged, doctlError, doctlIdentity, newAccountProblem, readDoctlDraft, writeDoctlDraft } from "@/lib/doctlLogin";
import { doctlKeys } from "@/lib/queryKeys";

interface Props {
  host: string | null;
  /** The machine's name, with peers only. */
  machine: string | null;
  /** The account to sign in to, null to add one. */
  account: DoctlAccount | null;
  /** The host's accounts: a new one needs another name. */
  listed: DoctlAccount[];
  onClose: () => void;
}

/**
 * A login in two steps: DigitalOcean's page in a new tab, then the address the browser lands on, which does not
 * load on a phone; a new account first says its name. Mounted per opening; opened again while the first login
 * still waits (the phone reloaded the app), it gets the same link back.
 */
export function DoctlLoginSheet({ host, machine, account, listed, onClose }: Props) {
  const [draft, setDraft] = useState(() => readDoctlDraft(loadDraft(), host, Date.now()) ?? "");
  const [named, setNamed] = useState(false);
  const adding = account === null;
  const name = account?.name ?? draft;
  const identity = account && doctlIdentity(account);

  // Dated again whenever the host starts the login's time again.
  const keepDraft = () => saveDraft(writeDoctlDraft(host, draft, Date.now()));

  let what: string;
  if (adding) what = named ? "The account you sign in with is saved under this name." : "It is created once you have signed in.";
  else what = identity ? `Sign in as ${identity}.` : "Sign in with the account this one uses.";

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
          <SheetTitle>{adding && !named ? "New DigitalOcean account" : `DigitalOcean login: ${name}`}</SheetTitle>
          <SheetDescription>
            {machine && `On ${machine}. `}
            {what}
          </SheetDescription>
        </SheetHeader>
        {adding && !named ? (
          <NewAccountForm
            name={draft}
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
            machine={machine}
            account={name}
            before={account}
            isNew={adding}
            onBack={adding ? () => setNamed(false) : undefined}
            onRenew={adding ? keepDraft : undefined}
            onSignedIn={() => {
              // By then another account may be on its way: its draft stays.
              if (adding && readDoctlDraft(loadDraft(), host, Date.now()) === draft) saveDraft(null);
            }}
            onClose={onClose}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

interface FormProps {
  name: string;
  listed: DoctlAccount[];
  onChange: (name: string) => void;
  onContinue: () => void;
}

function NewAccountForm({ name, listed, onChange, onContinue }: FormProps) {
  // Nothing is called wrong while it is still being typed.
  const [tried, setTried] = useState(false);
  const problem = tried ? newAccountProblem(name, listed) : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (newAccountProblem(name, listed)) setTried(true);
    else onContinue();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 px-4 pb-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="doctl-new-name">Name</Label>
        <Input
          id="doctl-new-name"
          value={name}
          // doctl lower-cases a context's name: typed so, it is the name the list will show.
          onChange={(e) => onChange(e.target.value.trim().toLowerCase())}
          placeholder="my-team"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? "doctl-new-name-error" : undefined}
        />
        {problem && (
          <p id="doctl-new-name-error" role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
      </div>
      <Button type="submit">Continue</Button>
    </form>
  );
}

interface StepsProps {
  host: string | null;
  machine: string | null;
  account: string;
  /** The account as listed, null for a new one. */
  before: DoctlAccount | null;
  isNew: boolean;
  /** Back to the new account's name. */
  onBack?: () => void;
  onRenew?: () => void;
  onSignedIn: () => void;
  onClose: () => void;
}

function LoginSteps({ host, machine, account, before, isNew, onBack, onRenew, onSignedIn, onClose }: StepsProps) {
  const qc = useQueryClient();
  const [address, setAddress] = useState("");
  /** What a sign-in that worked still has to say. */
  const [said, setSaid] = useState<string[] | null>(null);
  const { link, renew } = useDoctlLoginLink(host, account, isNew);
  const login = link.isFetching ? undefined : link.data;
  const status = useDoctlLoginStatus(host, login?.id);
  // Closed while the address was on its way, the sheet that is open by then may be another's.
  const shown = useRef(false);
  useEffect(() => {
    shown.current = true;
    return () => void (shown.current = false);
  }, []);

  // Once, whichever comes first: the answer to the address, or the login seen finished by itself.
  const settled = useRef<string | null>(null);
  function signedIn(id: string, result: DoctlLoginResult) {
    if (settled.current === id) return;
    settled.current = id;
    onSignedIn();
    void qc.invalidateQueries({ queryKey: doctlKeys.list(host) });
    const notes = [accountChanged(before, result), result.warning ?? null].filter((n): n is string => n !== null);
    if (notes.length === 0) {
      signedInToast(account);
      if (shown.current) onClose();
    } else if (shown.current) setSaid(notes);
    else toast.warning(notes.join(" "), { duration: Infinity, closeButton: true });
  }
  const finish = useDoctlCallback(host, (result) => login && signedIn(login.id, result));

  const done = status.data?.state === "signed-in" ? status.data.result : null;
  useEffect(() => {
    if (done && login) signedIn(login.id, done);
  });

  // A login that ended while nobody pasted (its time ran out, refused on DigitalOcean's page in this browser).
  const ended = status.data?.state === "failed" ? status.data.error : status.error ? doctlError(status.error, host) : null;
  let failure: string | null = null;
  if (finish.isError) failure = doctlError(finish.error, host);
  else if (!link.isFetching && link.error) failure = doctlError(link.error, host);
  else if (ended && !finish.isPending) failure = ended;
  const over = !login || (finish.isError ? loginIsOver(finish.error) : ended !== null);

  function restart() {
    setAddress("");
    finish.reset();
    onRenew?.();
    void renew();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (login && address.trim() !== "" && !finish.isPending) finish.mutate({ id: login.id, address });
  }

  if (said) {
    return (
      <div className="flex flex-col gap-4 px-4 pb-4">
        {said.map((note) => (
          <p key={note} role="alert" className="text-sm break-words">
            {note}
          </p>
        ))}
        <Button type="button" onClick={onClose}>
          Close
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 px-4 pb-4">
      {failure && over ? (
        <>
          <p role="alert" className="text-sm break-words text-destructive">
            {failure}
          </p>
          {/* With no link at all it is most often the name that was refused. */}
          {onBack && (
            <Button type="button" variant={login ? "outline" : "default"} onClick={onBack}>
              Change name
            </Button>
          )}
          <Button type="button" variant={onBack && !login ? "outline" : "default"} onClick={restart}>
            Get a new link
          </Button>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm leading-none font-medium">1. Open DigitalOcean and approve</span>
            {login && isHttpUrl(login.url) ? (
              <Button asChild variant={address ? "outline" : "default"}>
                <a href={login.url} target="_blank" rel="noreferrer">
                  <ExternalLink size={16} /> Open DigitalOcean
                </a>
              </Button>
            ) : (
              <Button type="button" disabled>
                <Loader2 size={16} className="animate-spin" /> Getting the link…
              </Button>
            )}
            <div className="flex flex-wrap gap-x-2">
              <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" disabled={!login || finish.isPending} onClick={restart}>
                Get a new link
              </Button>
              {onBack && (
                <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" disabled={finish.isPending} onClick={onBack}>
                  Change name
                </Button>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="doctl-address">2. Paste the address of the page that does not load</Label>
            <div className="flex gap-2">
              <Input
                id="doctl-address"
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                  if (finish.isError) finish.reset();
                }}
                inputMode="url"
                placeholder="http://127.0.0.1:…/callback?code=…"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                disabled={finish.isPending}
                aria-invalid={failure ? true : undefined}
                aria-describedby={failure ? "doctl-address-error doctl-address-hint" : "doctl-address-hint"}
                className="min-w-0 flex-1 font-mono"
              />
              <Button type="submit" variant={address ? "default" : "outline"} disabled={!login || address.trim() === "" || finish.isPending}>
                {finish.isPending && <Loader2 size={16} className="animate-spin" />}
                {finish.isPending ? "Logging in…" : "Log in"}
              </Button>
            </div>
            {failure && (
              <p id="doctl-address-error" role="alert" className="text-sm break-words text-destructive">
                {failure}
              </p>
            )}
            <p id="doctl-address-hint" className="text-xs text-muted-foreground">
              After you approve, the browser goes to a 127.0.0.1 page that cannot load: copy its address from the address bar. In a browser on{" "}
              {machine ?? "the machine Mojito runs on"} it finishes by itself.
            </p>
          </div>
        </>
      )}
    </form>
  );
}

const DRAFT_KEY = "mojito-doctl-new-account";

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
