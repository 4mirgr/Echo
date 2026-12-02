import { requestDeadline } from "../compat";

/** This client only uses the main site's HttpOnly-cookie account boundary. */
export interface SiteAccount {
  id: string;
  role: "user" | "admin" | "secretary";
  name: string;
  username: string;
}

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;
type SessionLock = <T>(task: () => Promise<T>) => Promise<T>;
interface ClientOptions {
  fetcher?: Fetcher;
  withLock?: SessionLock;
}
const MAX_RESPONSE_BYTES = 32_768;

export function pathnameIsHostedEcho(pathname: string): boolean {
  return pathname === "/echo" || pathname === "/echo/";
}

export class SiteAccountUnavailable extends Error {
  constructor(public status = 503) {
    super("shared_account_unavailable");
    this.name = "SiteAccountUnavailable";
  }
}

async function sharedSessionLock<T>(task: () => Promise<T>): Promise<T> {
  if (globalThis.navigator?.locks)
    return navigator.locks.request("gerami-account-session", task);
  return task();
}

async function readBoundedJson(response: Response): Promise<unknown> {
  const contentType = response.headers
    .get("Content-Type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  if (contentType !== "application/json") throw new SiteAccountUnavailable();
  const declaredLength = Number(response.headers.get("Content-Length") || 0);
  if (declaredLength > MAX_RESPONSE_BYTES) throw new SiteAccountUnavailable();
  const reader = response.body?.getReader();
  if (!reader) throw new SiteAccountUnavailable();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new SiteAccountUnavailable();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    throw new SiteAccountUnavailable();
  }
}

function sessionEnvelope(value: unknown): {
  account: SiteAccount | null;
  canRefresh: boolean;
} {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new SiteAccountUnavailable();
  const envelope = value as Record<string, unknown>;
  if (
    typeof envelope.authenticated !== "boolean" ||
    (envelope.canRefresh !== undefined &&
      typeof envelope.canRefresh !== "boolean")
  )
    throw new SiteAccountUnavailable();
  if (!envelope.authenticated)
    return { account: null, canRefresh: envelope.canRefresh === true };
  if (
    !envelope.account ||
    typeof envelope.account !== "object" ||
    Array.isArray(envelope.account)
  )
    throw new SiteAccountUnavailable();
  const account = envelope.account as Record<string, unknown>;
  const role = account.role;
  if (
    typeof account.id !== "string" ||
    !account.id ||
    account.id.length > 256 ||
    !["user", "admin", "secretary"].includes(String(role))
  )
    throw new SiteAccountUnavailable();
  const name = account.name ?? "";
  const username = account.username ?? "";
  if (
    typeof name !== "string" ||
    typeof username !== "string" ||
    name.length > 200 ||
    username.length > 128
  )
    throw new SiteAccountUnavailable();
  return {
    account: {
      id: account.id,
      role: role as SiteAccount["role"],
      name: name.trim(),
      username: username.trim(),
    },
    canRefresh: false,
  };
}

export function createSiteAccountClient({
  fetcher = (input, init) => fetch(input, init),
  withLock = sharedSessionLock,
}: ClientOptions = {}) {
  let pending: Promise<SiteAccount | null> | undefined;
  let queue: Promise<void> = Promise.resolve();
  const serialized = <T>(task: () => Promise<T>): Promise<T> => {
    const result = queue.then(() => withLock(task));
    queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
  const request = async (
    path: "session" | "refresh" | "logout",
    post = false,
    expectedSubject?: string,
  ): Promise<{ status: number; value: unknown }> => {
    let response: Response;
    // Include body reading in the deadline, not just receipt of response headers.
    const deadline = requestDeadline(path === "refresh" ? 30_000 : 16_000);
    try {
      response = await fetcher(`/api/account/${path}`, {
        method: post ? "POST" : "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          ...(post ? { "Content-Type": "application/json" } : {}),
        },
        ...(post
          ? { body: JSON.stringify(expectedSubject ? { expectedSubject } : {}) }
          : {}),
        // Refresh may need two bounded provider stages; match the shared account client.
        signal: deadline.signal,
      });
      if (response.status === 400 || response.status === 401)
        return { status: response.status, value: null };
      if (!response.ok) throw new SiteAccountUnavailable(response.status);
      return {
        status: response.status,
        value: await readBoundedJson(response),
      };
    } catch (error) {
      if (error instanceof SiteAccountUnavailable) throw error;
      throw new SiteAccountUnavailable();
    } finally {
      deadline.dispose();
    }
  };
  return {
    getSession(): Promise<SiteAccount | null> {
      if (pending) return pending;
      pending = serialized(async () => {
        const session = await request("session");
        if (session.status === 400) throw new SiteAccountUnavailable(400);
        const current =
          session.status === 401
            ? { account: null, canRefresh: true }
            : sessionEnvelope(session.value);
        if (!current.canRefresh) return current.account;
        const refreshed = await request("refresh", true);
        if (refreshed.status === 400 || refreshed.status === 401) return null;
        return sessionEnvelope(refreshed.value).account;
      }).finally(() => {
        pending = undefined;
      });
      return pending;
    },
    async logout(expectedSubject?: string): Promise<void> {
      await serialized(async () => {
        const response = await request("logout", true, expectedSubject);
        if (response.status !== 200)
          throw new SiteAccountUnavailable(response.status);
        const envelope = sessionEnvelope(response.value);
        if (envelope.account) throw new SiteAccountUnavailable();
      });
    },
  };
}

export const siteAccountClient = createSiteAccountClient();
