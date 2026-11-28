import { describe, expect, it } from "vitest";
import { createSiteAccountClient, pathnameIsHostedEcho } from "./site-account";

const account = {
  id: "shared-user",
  role: "user",
  name: "کاربر آزمایشی",
  username: "echo-student",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("shared site account boundary", () => {
  it("activates only on exact Echo mount paths", () => {
    expect(pathnameIsHostedEcho("/echo")).toBe(true);
    expect(pathnameIsHostedEcho("/echo/")).toBe(true);
    for (const path of [
      "/",
      "/echocardiography/",
      "/echo/demo",
      "/echo?next=/",
      "//echo/",
      "/ECHO/",
    ])
      expect(pathnameIsHostedEcho(path)).toBe(false);
  });

  it("keeps authoritative identity and role from the shared session", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const client = createSiteAccountClient({
      fetcher: async (input, init) => {
        calls.push({ url: String(input), init });
        return json({
          authenticated: true,
          account: { ...account, role: "secretary" },
        });
      },
    });
    expect(await client.getSession()).toEqual({
      ...account,
      role: "secretary",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("/api/account/session");
    expect(calls[0].init?.credentials).toBe("same-origin");
    expect(calls[0].init?.cache).toBe("no-store");
  });

  it("performs one refresh for a refreshable session and shares concurrent requests", async () => {
    const requests: string[] = [];
    const client = createSiteAccountClient({
      fetcher: async (input, init) => {
        requests.push(`${init?.method} ${String(input)}`);
        if (String(input).endsWith("/session"))
          return json({
            authenticated: false,
            account: null,
            canRefresh: true,
          });
        expect(init?.body).toBe("{}");
        return json({ authenticated: true, account });
      },
    });
    expect(
      await Promise.all([client.getSession(), client.getSession()]),
    ).toEqual([account, account]);
    expect(requests).toEqual([
      "GET /api/account/session",
      "POST /api/account/refresh",
    ]);
  });

  it("refreshes a 401 session once and treats rejected refresh as anonymous", async () => {
    const requests: string[] = [];
    const client = createSiteAccountClient({
      fetcher: async (input) => {
        requests.push(String(input));
        return new Response("not signed in", { status: 401 });
      },
    });
    expect(await client.getSession()).toBeNull();
    expect(requests).toEqual(["/api/account/session", "/api/account/refresh"]);
  });

  it("does not turn a provider outage into an anonymous or refreshed session", async () => {
    const requests: string[] = [];
    const client = createSiteAccountClient({
      fetcher: async (input) => {
        requests.push(String(input));
        return json({ error: "account_unavailable" }, 503);
      },
    });
    await expect(client.getSession()).rejects.toThrow();
    expect(requests).toEqual(["/api/account/session"]);
  });

  it("rejects malformed session claims instead of trusting client entitlement flags", async () => {
    const client = createSiteAccountClient({
      fetcher: async () =>
        json({
          authenticated: true,
          account: { id: "x", role: "paid", subscription: true },
        }),
    });
    await expect(client.getSession()).rejects.toThrow();
  });

  it("bounds a JSON response before accepting account data", async () => {
    const client = createSiteAccountClient({
      fetcher: async () =>
        json({
          authenticated: true,
          account: { ...account, name: "x".repeat(40_000) },
        }),
    });
    await expect(client.getSession()).rejects.toThrow();
  });

  it("rejects failed logout so the caller can retain the current identity", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    const client = createSiteAccountClient({
      fetcher: async (input, init) => {
        requests.push({ url: String(input), init });
        return json({ error: "account_unavailable" }, 503);
      },
    });
    await expect(client.logout()).rejects.toThrow();
    expect(requests[0].url).toBe("/api/account/logout");
    expect(requests[0].init?.method).toBe("POST");
    expect(requests[0].init?.body).toBe("{}");
  });

  it("binds module logout to the displayed account instead of an unrelated new cookie owner", async () => {
    let sent: unknown;
    const client = createSiteAccountClient({
      fetcher: async (_input, init) => {
        sent = JSON.parse(String(init?.body));
        return json({ authenticated: false, account: null });
      },
    });
    await client.logout("shown-account-id");
    expect(sent).toEqual({ expectedSubject: "shown-account-id" });
  });

  it("serializes account mutations using the supplied shared-session lock", async () => {
    let inside = false;
    const client = createSiteAccountClient({
      withLock: async (task) => {
        inside = true;
        try {
          return await task();
        } finally {
          inside = false;
        }
      },
      fetcher: async () => {
        expect(inside).toBe(true);
        return json({ authenticated: false, account: null });
      },
    });
    expect(await client.getSession()).toBeNull();
    await client.logout();
  });
});
