import { NO_CONVERSATION } from "@mojito/shared";
import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { messagesPath, messagesProblem } from "@/lib/terminal/messages";

describe("messagesPath", () => {
  it("names the session", () => {
    expect(messagesPath("mj-RIC-1")).toBe("/api/sessions/mj-RIC-1/messages");
  });
});

describe("messagesProblem", () => {
  const failed = (status: number, message: string) => new ApiError(status, message, { error: message });

  it("says a session with no conversation has said nothing yet", () => {
    expect(messagesProblem(failed(404, NO_CONVERSATION), null)).toBe("No messages yet");
    expect(messagesProblem(failed(404, NO_CONVERSATION), "mac")).toBe("No messages yet");
  });

  it("tells an older peer by its catch-all 404", () => {
    expect(messagesProblem(failed(404, "not found"), "mac")).toBe("mac runs an older Mojito");
    expect(messagesProblem(failed(404, "not found"), null)).toBe("Could not read the messages");
  });

  it("says any other failure plainly", () => {
    expect(messagesProblem(failed(500, "boom"), "mac")).toBe("Could not read the messages");
    expect(messagesProblem(new TypeError("Load failed"), null)).toBe("Could not read the messages");
  });
});
