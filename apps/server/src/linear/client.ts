import { isPriority, type TicketBlocker, type TicketSummary } from "@mojito/shared";

const ENDPOINT = "https://api.linear.app/graphql";

/**
 * Every request to Linear is bounded. Without a deadline a hung connection stalls whatever
 * awaits it for good: the board poll (whose next tick never comes), a launch's status write,
 * a ticket task holding one of the queue's two slots.
 */
export const LINEAR_TIMEOUT_MS = 15_000;
/** Issues per page of the open-issues read (Linear's query complexity keeps it modest). */
const ISSUE_PAGE = 100;
/** At most this many pages (2000 open issues, far past any board). */
const ISSUE_PAGES_MAX = 20;
const TICKET_RE =/^([A-Z][A-Z0-9]*)-(\d+)$/;

interface IssueNode {
  identifier?: string;
  title?: string;
  url?: string;
  state?: { name?: string; type?: string };
  project?: { name?: string } | null;
  labels?: { nodes?: { name: string; color?: string }[] };
  assignee?: { isMe?: boolean } | null;
  priority?: unknown;
}

interface IssuePage {
  issues: { nodes: IssueNode[]; pageInfo?: { hasNextPage?: boolean; endCursor?: string | null } };
}

function parseIdentifier(ticket: string): { teamKey: string; number: number } {
  const m = TICKET_RE.exec(ticket);
  if (!m) throw new Error(`invalid ticket id: ${ticket}`);
  return { teamKey: m[1], number: Number(m[2]) };
}

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

function mapIssueNode(node: IssueNode): TicketSummary {
  const labels = node.labels?.nodes ?? [];
  return {
    identifier: node.identifier ?? "",
    title: node.title ?? "",
    // Linear hands out the canonical url per issue; no workspace slug to learn and keep.
    url: node.url ?? "",
    statusName: node.state?.name ?? "",
    statusType: node.state?.type ?? "",
    project: node.project?.name ?? null,
    labels: labels.map((l) => l.name),
    // Only a #rrggbb colour is kept: the web puts it in a style attribute.
    labelColors: Object.fromEntries(
      labels.flatMap((l) => (l.color && HEX_COLOR_RE.test(l.color) ? [[l.name, l.color.toLowerCase()]] : [])),
    ),
    assignedToMe: node.assignee?.isMe ?? false,
    // Linear's 0-4; anything else (it is sorted and compared on) reads as no priority.
    priority: isPriority(node.priority) ? node.priority : 0,
  };
}

/** State types of an issue that no longer blocks anything. */
const CLOSED_STATE_TYPES = ["completed", "canceled", "duplicate"];

/** Direct GraphQL client for Linear. Every value reaches the API as a variable, never interpolated. */
export class LinearClient {
  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly timeoutMs = LINEAR_TIMEOUT_MS,
  ) {}

  /**
   * One fetch plus whatever reads its body, under one deadline: the signal also aborts a body
   * still streaming in. A timeout becomes a plain Error, so callers see it like any other failure.
   */
  private async request<T>(url: string, init: RequestInit, read: (res: Response) => Promise<T>): Promise<T> {
    const signal = AbortSignal.timeout(this.timeoutMs);
    try {
      return await read(await this.fetchImpl(url, { ...init, signal }));
    } catch (err) {
      if (signal.aborted) throw new Error(`Linear API timeout after ${this.timeoutMs} ms`);
      throw err;
    }
  }

  private async query<T>(body: object): Promise<T> {
    const init = {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: this.apiKey },
      body: JSON.stringify(body),
    };
    return this.request(ENDPOINT, init, async (res) => {
      if (!res.ok) throw new Error(`Linear API error: ${res.status}`);
      const json = (await res.json()) as { data: T; errors?: unknown };
      if (json.errors) throw new Error("Linear GraphQL error");
      return json.data;
    });
  }

  /**
   * The open issues of the given projects (every open issue of the workspace when the list is
   * empty: a malformed projects map must not blank the board). Not just the viewer's: "Mine"
   * is a UI filter over `assignedToMe`.
   */
  async listOpenIssues(projects: readonly string[]): Promise<TicketSummary[]> {
    const scoped = projects.length > 0;
    // A variable is declared only when used: GraphQL rejects a document defining an unused one.
    const header = scoped ? "query ($projects: [String!]!, $after: String)" : "query ($after: String)";
    const open = `state: { type: { nin: ["completed", "canceled"] } }`;
    const filter = scoped ? `${open}, project: { name: { in: $projects } }` : open;
    const query = `${header} {
        issues(filter: { ${filter} }, first: ${ISSUE_PAGE}, after: $after) {
          nodes {
            identifier title url state { name type } project { name }
            labels { nodes { name color } } assignee { isMe } priority
          }
          pageInfo { hasNextPage endCursor }
        }
      }`;
    // Every page, not just the first: a board cut at 100 silently dropped tickets (a project's
    // Backlog showed 39 of 44). Bounded, so a cursor that never ends cannot loop for good.
    const nodes: IssueNode[] = [];
    let after: string | null = null;
    for (let page = 0; page < ISSUE_PAGES_MAX; page++) {
      const variables = { ...(scoped ? { projects: [...projects] } : {}), ...(after ? { after } : {}) };
      const data: IssuePage = await this.query<IssuePage>({
        query,
        ...(Object.keys(variables).length > 0 ? { variables } : {}),
      });
      nodes.push(...data.issues.nodes);
      const info = data.issues.pageInfo;
      if (!info?.hasNextPage || !info.endCursor) break;
      after = info.endCursor;
    }
    return nodes
      .map(mapIssueNode)
      .sort((a, b) => (a.project ?? "").localeCompare(b.project ?? "") || a.identifier.localeCompare(b.identifier));
  }

  /** The team's workflow state names, in board order. */
  async listTeamStates(teamKey: string): Promise<string[]> {
    const data = await this.query<{ teams: { nodes: { states: { nodes: { name: string; position: number }[] } }[] } }>({
      query: `query ($key: String!) {
        teams(filter: { key: { eq: $key } }) { nodes { states { nodes { name position } } } }
      }`,
      variables: { key: teamKey },
    });
    const team = data.teams.nodes[0];
    if (!team) throw new Error(`team not found: ${teamKey}`);
    return [...team.states.nodes].sort((a, b) => a.position - b.position).map((s) => s.name);
  }

  async setStatus(identifier: string, stateName: string): Promise<void> {
    const ref = await this.issueRef(identifier);
    const states = await this.query<{ team: { states: { nodes: { id: string; name: string }[] } } }>({
      query: `query ($teamId: String!) {
        team(id: $teamId) { states { nodes { id name } } }
      }`,
      variables: { teamId: ref.teamId },
    });
    const target = states.team.states.nodes.find((s) => s.name === stateName);
    if (!target) throw new Error(`workflow state "${stateName}" not found in team`);
    await this.query<{ issueUpdate: { success: boolean } }>({
      query: `mutation ($id: String!, $stateId: String!) {
        issueUpdate(id: $id, input: { stateId: $stateId }) { success }
      }`,
      variables: { id: ref.id, stateId: target.id },
    });
  }

  /** Sets Linear's priority (0 none, 1 urgent … 4 low). */
  async setPriority(identifier: string, priority: number): Promise<void> {
    const ref = await this.issueRef(identifier);
    await this.query<{ issueUpdate: { success: boolean } }>({
      query: `mutation ($id: String!, $priority: Int!) {
        issueUpdate(id: $id, input: { priority: $priority }) { success }
      }`,
      variables: { id: ref.id, priority },
    });
  }

  /**
   * The issue's description, markdown as Linear stores it ("" for none); null when Linear has no
   * such issue. Read live for the ticket inspector: the board's poll never carries descriptions.
   */
  async issueDescription(identifier: string): Promise<string | null> {
    const { teamKey, number } = parseIdentifier(identifier);
    const data = await this.query<{ issues: { nodes: { description?: string | null }[] } }>({
      query: `query ($key: String!, $n: Float!) {
        issues(filter: { team: { key: { eq: $key } }, number: { eq: $n } }, first: 1) {
          nodes { description }
        }
      }`,
      variables: { key: teamKey, n: number },
    });
    const node = data.issues.nodes[0];
    return node ? (node.description ?? "") : null;
  }

  /**
   * The open issues that block this one, in any project; null when Linear has no such issue. In a
   * `blocks` relation the source (`issue`) blocks the target, so they are the inverse relations. A
   * relation outlives its blocker's closing: the state decides. In Review still blocks.
   */
  async issueBlockers(identifier: string): Promise<TicketBlocker[] | null> {
    const { teamKey, number } = parseIdentifier(identifier);
    const data = await this.query<{
      issues: { nodes: { inverseRelations: { nodes: { type: string; issue: IssueNode }[] } }[] };
    }>({
      query: `query ($key: String!, $n: Float!) {
        issues(filter: { team: { key: { eq: $key } }, number: { eq: $n } }, first: 1) {
          nodes {
            inverseRelations(first: 100) {
              nodes { type issue { identifier title url state { name type } } }
            }
          }
        }
      }`,
      variables: { key: teamKey, n: number },
    });
    const node = data.issues.nodes[0];
    if (!node) return null;
    return node.inverseRelations.nodes
      .filter((r) => r.type === "blocks" && !CLOSED_STATE_TYPES.includes(r.issue.state?.type ?? ""))
      .map(({ issue }) => ({
        identifier: issue.identifier ?? "",
        title: issue.title ?? "",
        url: issue.url ?? "",
        statusName: issue.state?.name ?? "",
      }));
  }

  /** Assigns the issue to the API key's owner. */
  async assignToMe(identifier: string): Promise<void> {
    const ref = await this.issueRef(identifier);
    const viewer = await this.query<{ viewer: { id: string } }>({ query: `query { viewer { id } }` });
    await this.query<{ issueUpdate: { success: boolean } }>({
      query: `mutation ($id: String!, $assigneeId: String) {
        issueUpdate(id: $id, input: { assigneeId: $assigneeId }) { success }
      }`,
      variables: { id: ref.id, assigneeId: viewer.viewer.id },
    });
  }

  async uploadImage(file: { filename: string; contentType: string; size: number; bytes: Uint8Array }): Promise<string> {
    const data = await this.query<{
      fileUpload: {
        success: boolean;
        uploadFile?: { uploadUrl: string; assetUrl: string; headers: { key: string; value: string }[] };
      };
    }>({
      query: `mutation ($size: Int!, $contentType: String!, $filename: String!) {
        fileUpload(size: $size, contentType: $contentType, filename: $filename) {
          success
          uploadFile { uploadUrl assetUrl headers { key value } }
        }
      }`,
      variables: { size: file.size, contentType: file.contentType, filename: file.filename },
    });
    const uf = data.fileUpload.uploadFile;
    if (!data.fileUpload.success || !uf) throw new Error("Linear fileUpload failed");
    const headers: Record<string, string> = { "Content-Type": file.contentType };
    for (const h of uf.headers) headers[h.key] = h.value;
    await this.request(uf.uploadUrl, { method: "PUT", headers, body: file.bytes as unknown as Buffer }, async (put) => {
      if (!put.ok) throw new Error(`Linear asset upload failed: ${put.status}`);
    });
    return uf.assetUrl;
  }

  /**
   * Issue labels usable on the team: its own and the workspace-level ones (team null). Read from
   * the root `issueLabels` connection because `team.labels` may leave the workspace ones out.
   * Retired labels are dropped client-side on the selected `retiredAt` node field: it is not a
   * field of IssueLabelFilter, so the query cannot do it.
   */
  async listLabels(teamKey: string): Promise<{ id: string; name: string }[]> {
    const data = await this.query<{
      issueLabels: { nodes: { id: string; name: string; retiredAt?: string | null }[] };
    }>({
      query: `query ($key: String!) {
        issueLabels(
          filter: {
            or: [{ team: { key: { eq: $key } } }, { team: { null: true } }]
          }
          first: 250
        ) { nodes { id name retiredAt } }
      }`,
      variables: { key: teamKey },
    });
    return data.issueLabels.nodes.filter((l) => !l.retiredAt).map((l) => ({ id: l.id, name: l.name }));
  }

  /**
   * `status` is the workflow state's name; without one Linear files the issue in the team's
   * default state. A name the team lacks fails before anything is created.
   */
  async createIssue(input: {
    teamKey: string;
    project: string;
    title: string;
    description: string;
    labelId?: string;
    status?: string;
  }): Promise<{ identifier: string; url: string }> {
    const data = await this.query<{
      teams: { nodes: { id: string; projects: { nodes: { id: string }[] }; states: { nodes: { id: string; name: string }[] } }[] };
    }>({
      query: `query ($key: String!, $name: String!) {
        teams(filter: { key: { eq: $key } }) {
          nodes {
            id
            projects(filter: { name: { eq: $name } }, first: 1) { nodes { id } }
            states { nodes { id name } }
          }
        }
      }`,
      variables: { key: input.teamKey, name: input.project },
    });
    const team = data.teams.nodes[0];
    if (!team) throw new Error(`team not found: ${input.teamKey}`);
    const project = team.projects.nodes[0];
    if (!project) throw new Error(`project "${input.project}" not found in team ${input.teamKey}`);
    const state = input.status === undefined ? undefined : team.states.nodes.find((s) => s.name === input.status);
    if (input.status !== undefined && !state) throw new Error(`workflow state "${input.status}" not found in team ${input.teamKey}`);
    const created = await this.query<{
      issueCreate: { success: boolean; issue?: { identifier: string; url: string } };
    }>({
      query: `mutation ($input: IssueCreateInput!) {
        issueCreate(input: $input) { success issue { identifier url } }
      }`,
      variables: {
        input: {
          teamId: team.id,
          projectId: project.id,
          title: input.title,
          description: input.description,
          ...(input.labelId ? { labelIds: [input.labelId] } : {}),
          ...(state ? { stateId: state.id } : {}),
        },
      },
    });
    const issue = created.issueCreate.issue;
    if (!created.issueCreate.success || !issue) throw new Error("Linear issueCreate failed");
    return { identifier: issue.identifier, url: issue.url };
  }

  private async issueRef(identifier: string): Promise<{ id: string; teamId: string }> {
    const { teamKey, number } = parseIdentifier(identifier);
    const data = await this.query<{ issues: { nodes: { id?: string; team?: { id?: string } }[] } }>({
      query: `query ($key: String!, $n: Float!) {
        issues(filter: { team: { key: { eq: $key } }, number: { eq: $n } }, first: 1) {
          nodes { id team { id } }
        }
      }`,
      variables: { key: teamKey, n: number },
    });
    const node = data.issues.nodes[0];
    if (!node?.id || !node.team?.id) throw new Error(`issue not found: ${identifier}`);
    return { id: node.id, teamId: node.team.id };
  }
}
