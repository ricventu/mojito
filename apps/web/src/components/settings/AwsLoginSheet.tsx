import { useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { isHttpUrl, type AwsProfile } from "@mojito/shared";
import { SHEET_CONTENT_CLASS } from "@/components/sheets/styles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAwsCode, useAwsLoginLink } from "@/hooks/useAwsLogin";
import { awsError, awsIdentity, loginIsOver } from "@/lib/awsLogin";

interface Props {
  host: string | null;
  /** The machine's name, with peers only. */
  machine: string | null;
  profile: AwsProfile;
  onClose: () => void;
}

/**
 * A login in two steps: AWS's page in a new tab, then the code it shows. Mounted per opening; opened again
 * while the first login still waits (the phone reloaded the app), it gets the same link back.
 */
export function AwsLoginSheet({ host, machine, profile, onClose }: Props) {
  const [code, setCode] = useState("");
  const { link, renew } = useAwsLoginLink(host, profile.name);
  const finish = useAwsCode(host, profile.name, onClose);
  const identity = awsIdentity(profile);

  const login = link.isFetching ? undefined : link.data;
  const over = finish.isError && loginIsOver(finish.error);
  const failure = finish.isError ? finish.error : link.isFetching ? null : link.error;

  function restart() {
    setCode("");
    finish.reset();
    void renew();
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (login && code.trim() !== "" && !finish.isPending) finish.mutate({ id: login.id, code });
  }

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="bottom"
        className={SHEET_CONTENT_CLASS}
        tabIndex={-1}
        // Focused on itself: the code's field would raise the phone's keyboard before the first step.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
      >
        <SheetHeader className="pr-12">
          <SheetTitle>AWS login: {profile.name}</SheetTitle>
          <SheetDescription>
            {machine && `On ${machine}. `}
            {identity ? `Sign in as ${identity}.` : "Sign in with the account this profile uses."}
          </SheetDescription>
        </SheetHeader>
        <form onSubmit={submit} className="flex flex-col gap-4 px-4 pb-4">
          {failure && (over || !login) ? (
            <>
              <p role="alert" className="text-sm break-words text-destructive">
                {awsError(failure, host)}
              </p>
              <Button type="button" onClick={restart}>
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
                {/* The host keeps answering the login that waits: one gone stale at AWS needs a way out. */}
                <Button type="button" variant="ghost" size="sm" className="self-start text-muted-foreground" disabled={!login || finish.isPending} onClick={restart}>
                  Get a new link
                </Button>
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
                    {awsError(failure, host)}
                  </p>
                )}
              </div>
            </>
          )}
        </form>
      </SheetContent>
    </Sheet>
  );
}
