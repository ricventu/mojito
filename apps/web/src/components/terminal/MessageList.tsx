import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Copy } from "lucide-react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { isHttpUrl, type MessagesAnswer, type SessionMessage } from "@mojito/shared";
import { PANEL_HEADINGS_CLASS, PROSE_CLASS } from "@/components/docs/MarkdownView";
import { copyWithToast } from "@/components/terminal/copyWithToast";
import { Button } from "@/components/ui/button";
import { codeTap, codeText, messageHtml } from "@/lib/terminal/messageCopy";
import { messageTime } from "@/lib/terminal/messages";
import { cn } from "@/lib/utils";

/** A code block and its Copy, which stays put while a long line scrolls sideways. */
function CodeBlock({ children }: { children?: ReactNode }) {
  const pre = useRef<HTMLPreElement>(null);
  return (
    <div className="not-prose my-3 flex items-start rounded-md border bg-muted">
      <pre ref={pre} className="m-0 min-w-0 flex-1 overflow-x-auto px-3 py-2.5 font-mono text-xs leading-relaxed select-text">
        {children}
      </pre>
      <Button
        data-copy-skip=""
        variant="ghost"
        size="icon-sm"
        className="m-0.5 shrink-0"
        aria-label="Copy code"
        onClick={() => copyWithToast(codeText(pre.current?.textContent ?? ""))}
      >
        <Copy size={16} />
      </Button>
    </div>
  );
}

const COMPONENTS: Components = {
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
  code: ({ children }) => (
    <code
      className="cursor-pointer in-[pre]:cursor-auto"
      onClick={(e) => {
        const at = e.currentTarget;
        const selecting = window.getSelection()?.isCollapsed === false;
        if (codeTap({ inLink: at.closest("a") !== null, inBlock: at.closest("pre") !== null, selecting }))
          copyWithToast(at.textContent ?? "");
      }}
    >
      {children}
    </code>
  ),
  // Only the web's links: a document's would need the session's project, which General has not.
  a: ({ href, children }) =>
    href && isHttpUrl(href) ? (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  img: ({ alt }) => (alt ? <span className="text-muted-foreground italic">[{alt}]</span> : null),
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table>{children}</table>
    </div>
  ),
};

function Message({ message, now }: { message: SessionMessage; now: Date }) {
  const body = useRef<HTMLDivElement>(null);
  // An older peer sends claude's messages only, unmarked.
  const human = message.author === "human";
  return (
    <li className="border-b py-3 last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {human && <span className="font-medium text-foreground">You · </span>}
          <time dateTime={message.at} className="tabular-nums">
            {messageTime(message.at, now)}
          </time>
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            copyWithToast(message.text, { html: !human && body.current ? messageHtml(body.current) : undefined })
          }
        >
          <Copy size={16} /> Copy
        </Button>
      </div>
      {human ? (
        // As it was typed: a prompt is no Markdown, and rendered as one a `*` or a `#` would be lost.
        <div className="mt-2 rounded-md bg-muted px-3 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap select-text">
          {message.text}
        </div>
      ) : (
        <div ref={body} className={cn(PROSE_CLASS, PANEL_HEADINGS_CLASS, "mt-1 select-text")}>
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
            {message.text}
          </ReactMarkdown>
        </div>
      )}
    </li>
  );
}

/** The last messages, claude's as it wrote them and the human's as typed, the newest at the bottom and in view. */
export function MessageList({ messages, more }: MessagesAnswer) {
  const scroller = useRef<HTMLDivElement>(null);
  const [now] = useState(() => new Date());
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);
  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1rem,var(--sab))]">
      {more && <p className="pt-3 text-center text-xs text-muted-foreground">Older messages are not shown</p>}
      <ol>
        {messages.map((message) => (
          <Message key={message.id} message={message} now={now} />
        ))}
      </ol>
    </div>
  );
}
