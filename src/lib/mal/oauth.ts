import { randomBytes } from "node:crypto";
import { z } from "zod";

export const randomId = () => randomBytes(32).toString("base64url");
export const flowSchema = z.object({ state: z.string(), verifier: z.string() });
export const sessionSchema = z.object({
  userId: z.number().int().positive(),
  username: z.string().min(1),
  access: z.string().min(1),
  refresh: z.string().min(1),
  expires: z.number(),
});
export type Session = z.infer<typeof sessionSchema>;
export class Expired extends Error {}

export function authorization(clientId: string, redirectUri: string) {
  const flow = { state: randomId(), verifier: randomBytes(64).toString("base64url") };
  const url = new URL("https://myanimelist.net/v1/oauth2/authorize");
  // MAL currently supports only the plain PKCE method.
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    state: flow.state,
    code_challenge: flow.verifier,
    code_challenge_method: "plain",
  }).toString();
  return { flow, url };
}

const options = { cache: "no-store", redirect: "error" } as const;
async function tokens(clientId: string, grant: Record<string, string>) {
  const body = new URLSearchParams({ client_id: clientId, ...grant });
  const secret = process.env.MAL_CLIENT_SECRET?.trim();
  if (secret) body.set("client_secret", secret);
  const res = await fetch("https://myanimelist.net/v1/oauth2/token", {
    ...options, method: "POST", body, signal: AbortSignal.timeout(10000),
  });
  if (res.status === 400 || res.status === 401) throw new Expired();
  if (!res.ok) throw new Error("MAL token request failed");
  const data = z.object({
    token_type: z.string().regex(/^Bearer$/i),
    expires_in: z.number().int().positive(),
    access_token: z.string().min(1),
    refresh_token: z.string().min(1),
  }).parse(await res.json());
  return {
    access: data.access_token,
    refresh: data.refresh_token,
    expires: Date.now() + data.expires_in * 1000,
  };
}

async function request(access: string, path: string, body?: URLSearchParams) {
  return fetch("https://api.myanimelist.net/v2/" + path, {
    ...options,
    method: body ? "PATCH" : "GET",
    headers: { Authorization: "Bearer " + access },
    body,
    signal: AbortSignal.timeout(10000),
  });
}

export async function exchange(clientId: string, redirectUri: string, code: string, verifier: string) {
  const credentials = await tokens(clientId, {
    grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: verifier,
  });
  const profile = await request(credentials.access, "users/@me");
  if (!profile.ok) throw new Error("MAL profile unavailable");
  const { id, name } = await profile.json();
  return sessionSchema.parse({ ...credentials, userId: id, username: name });
}

export function authorizedApi(clientId: string, session: Session, save: (s: Session) => Promise<void>) {
  async function refresh() {
    const fresh = await tokens(clientId, { grant_type: "refresh_token", refresh_token: session.refresh });
    session = { ...session, ...fresh };
    await save(session);
  }
  return {
    async ensureFresh() {
      if (session.expires <= Date.now() + 60_000) await refresh();
    },
    async call(path: string, body?: URLSearchParams) {
      let res = await request(session.access, path, body);
      if (res.status === 401) {
        await res.body?.cancel();
        await refresh();
        res = await request(session.access, path, body);
        if (res.status === 401) throw new Expired();
      }
      return res;
    },
  };
}
