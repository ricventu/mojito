import type { EventSocket, QuickPromptsAnswer } from "@mojito/shared";
import { listedQuickPrompts } from "@mojito/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PeerLink } from "../../src/peers/link";
import { setup, TOKEN } from "../http/setup";

/** Two whole nodes, each the other's peer: the links call the other's app and hear its bus. */
type Node = ReturnType<typeof setup> & { link: PeerLink; texts(): string[]; changes(): number; post(path: string, json?: unknown): Promise<QuickPromptsAnswer>; idOf(text: string): string };

const links: PeerLink[] = [];
afterEach(() => {
  for (const l of links.splice(0)) l.stop();
});

function pair(before: (a: ReturnType<typeof setup>, b: ReturnType<typeof setup>) => void = () => {}) {
  let clock = Date.parse("2026-12-24T10:00:00.000Z");
  const now = () => (clock += 1000);
  const [a, b] = [setup({ now }), setup({ now })];
  before(a, b);
  const node = (self: ReturnType<typeof setup>, other: ReturnType<typeof setup>, name: string): Node => {
    const connect = () => {
      const socket: EventSocket = { onopen: null, onmessage: null, onclose: null, close: () => {} };
      const unsubscribe = other.bus.subscribe((e) => socket.onmessage?.({ data: JSON.stringify(e) }));
      socket.close = () => {
        unsubscribe();
        socket.onclose?.();
      };
      queueMicrotask(() => socket.onopen?.());
      return socket;
    };
    const link = new PeerLink({
      peer: { name, url: "http://peer" },
      token: TOKEN,
      bus: self.bus,
      fetch: (async (url: string, init?: RequestInit) => other.app.request(new URL(url).pathname, init)) as unknown as typeof fetch,
      connect,
      schedule: () => () => {},
      settings: self.settings,
      projects: () => self.projects.list().map((p) => p.name),
    });
    links.push(link);
    return {
      ...self,
      link,
      texts: () => listedQuickPrompts(self.settings.quickPrompts().items).map((i) => i.text),
      changes: () => self.events.filter((e) => e.type === "quickPrompts.changed").length,
      post: async (path, json) => (await (await self.req(`/api/quick-prompts${path}`, { method: "POST", json })).json()) as QuickPromptsAnswer,
      idOf: (text) => self.settings.quickPrompts().items.find((i) => i.text === text)!.id,
    };
  };
  return { a: node(a, b, "b"), b: node(b, a, "a") };
}

/** Until nothing has moved for a while: the links have nothing left to say to each other. */
async function settled(...nodes: Node[]) {
  let last = -1;
  for (;;) {
    await new Promise((r) => setTimeout(r, 30));
    const total = nodes.reduce((sum, n) => sum + n.events.length, 0);
    if (total === last) return;
    if (total > 500) throw new Error("the two nodes keep answering each other");
    last = total;
  }
}

const start = async (...nodes: Node[]) => {
  for (const n of nodes) n.link.start();
  await vi.waitFor(() => expect(nodes.every((n) => n.link.snapshot().online)).toBe(true));
  await settled(...nodes);
};
const draft = (text: string, project: string | null = null, excluded: string[] = []) => ({ text, project, excluded });
const oldList = (s: ReturnType<typeof setup>, texts: string[]) => s.db.prepare("INSERT INTO settings (key, value) VALUES ('quickPrompts', ?)").run(JSON.stringify(texts));

describe("quick prompts between two nodes", () => {
  it("joins the two lists at first, one prompt for a text on both", async () => {
    const { a, b } = pair((x, y) => {
      oldList(x, ["both", "only a"]);
      oldList(y, ["only b", "both"]);
    });
    await start(a, b);
    expect(a.texts()).toEqual(["both", "only a", "only b"]);
    expect(b.texts()).toEqual(["only b", "both", "only a"]);
  });

  it("an add, an edit and a delete on one reach the other, which then falls silent", async () => {
    const { a, b } = pair();
    await start(a, b);
    await a.post("", draft("one"));
    await settled(a, b);
    expect(b.texts()).toEqual(["one"]);
    await b.post(`/${b.idOf("one")}`, draft("uno", "Web"));
    await settled(a, b);
    expect(a.settings.quickPrompts().items).toMatchObject([{ text: "uno", project: "Web" }]);
    await a.post(`/${a.idOf("uno")}/remove`);
    await settled(a, b);
    expect([a.texts(), b.texts()]).toEqual([[], []]);
    expect([a.changes(), b.changes()]).toEqual([3, 3]); // each change once on each node, no echo
  });

  it("a delete made while apart is not undone by the other's old copy", async () => {
    const { a, b } = pair((x, y) => {
      oldList(x, ["kept", "deleted"]);
      oldList(y, ["kept", "deleted"]);
    });
    await a.post(`/${a.idOf("deleted")}/remove`);
    await start(a, b);
    expect([a.texts(), b.texts()]).toEqual([["kept"], ["kept"]]);
  });

  it("the same text added on both while apart is one prompt, and stays deleted once deleted", async () => {
    const { a, b } = pair();
    await a.post("", draft("same"));
    await b.post("", draft("same"));
    await start(a, b);
    expect([a.texts(), b.texts()]).toEqual([["same"], ["same"]]);
    const [listed] = listedQuickPrompts(a.settings.quickPrompts().items);
    await a.post(`/${listed.id}/remove`);
    await settled(a, b);
    expect([a.texts(), b.texts()]).toEqual([[], []]);
  });

  it("each keeps its own order and Skip on", async () => {
    const { a, b } = pair((x) => x.projects.upsert({ name: "Web", path: "/repo/web", teamKey: "RIC" }));
    await start(a, b);
    await a.post("", draft("one", null, ["Web"]));
    await a.post("", draft("two"));
    await settled(a, b);
    await a.post(`/${a.idOf("two")}/move`, { delta: -1 });
    await settled(a, b);
    expect([a.texts(), b.texts()]).toEqual([["two", "one"], ["one", "two"]]);
    const skips = (n: Node) => n.settings.quickPrompts().items.find((i) => i.text === "one")!.excluded;
    expect([skips(a), skips(b)]).toEqual([["Web"], []]);
    await b.post(`/${b.idOf("one")}`, draft("uno"));
    await settled(a, b);
    expect(a.settings.quickPrompts().items.find((i) => i.text === "uno")?.excluded).toEqual(["Web"]);
  });
});
