import ReactMarkdown, { type Components } from "react-markdown";
import { Link } from "react-router";
import remarkGfm from "remark-gfm";
import { classifyHref } from "@/lib/docs/links";
import { docsHref } from "@/lib/docs/url";
import { cn } from "@/lib/utils";

interface Props {
  content: string;
  /** A peer's name; null is this instance. Its links stay on the same host. */
  host: string | null;
  project: string;
  ticket: string | null;
  /** The branch whose worktree the document is read in; its links stay there. */
  branch?: string | null;
  /** The document's own path: relative links resolve against its directory. */
  path: string;
  /** Small type at every width, for a panel (a ticket's description) rather than a page. */
  compact?: boolean;
}

/**
 * How rendered Markdown looks. Inline code loses the plugin's literal backticks for a tint; code
 * inside `pre` keeps the block's look.
 */
export const PROSE_CLASS =
  "prose prose-neutral prose-sm max-w-none wrap-break-word dark:prose-invert prose-code:font-normal prose-code:before:content-none prose-code:after:content-none [&_:not(pre)>code]:rounded [&_:not(pre)>code]:bg-muted [&_:not(pre)>code]:px-1 [&_:not(pre)>code]:py-0.5";

/** Headings that stay under the title of the panel they are in. */
export const PANEL_HEADINGS_CLASS = "prose-headings:mt-4 prose-headings:mb-1 prose-headings:text-sm prose-headings:font-semibold";

/**
 * A document rendered. Raw HTML in the markdown is not rendered (react-markdown's default, no
 * `rehype-raw`), so nothing here needs sanitizing. Images show their alt text only: a relative one
 * would need a file route, a remote one a fetch nobody asked for.
 */
export function MarkdownView({ content, host, project, ticket, branch = null, path, compact = false }: Props) {
  const components: Components = {
    a: ({ href, title, children }) => {
      const link = classifyHref(href, path);
      switch (link.kind) {
        case "external":
          return (
            <a href={link.href} title={title} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          );
        case "mail":
          return (
            <a href={link.href} title={title}>
              {children}
            </a>
          );
        case "doc":
          return (
            <Link to={docsHref(project, { host, ticket, branch, path: link.path })} title={title}>
              {children}
            </Link>
          );
        default:
          return <span title={title}>{children}</span>;
      }
    },
    img: ({ alt }) => (alt ? <span className="text-muted-foreground italic">[{alt}]</span> : null),
    // Wide code and tables scroll inside their own box; the page never pans.
    pre: ({ children }) => <pre className="overflow-x-auto">{children}</pre>,
    table: ({ children }) => (
      <div className="overflow-x-auto">
        <table>{children}</table>
      </div>
    ),
  };
  return (
    <div className={cn(PROSE_CLASS, compact ? PANEL_HEADINGS_CLASS : "sm:prose-base")}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
