import { createHmac } from "node:crypto";
import { z } from "zod";
import { lookup } from "../sources";
import { candidate, isComic, listStatus, progress, resolveManga, type MalApi } from "./progress";
import type { sessionStore } from "./store";

const malId = z.number().int().positive().max(9_999_999_999);
const title = z.object({ id: z.string().uuid() });
const account = title.extend({ user: z.number().int().positive() });
const values = z.object({
  status: listStatus,
  chapters: z.number().int().min(0).max(9_999_999),
  score: z.number().int().min(0).max(10),
}).strict();

export const trackerInput = z.discriminatedUnion("op", [
  title.extend({ op: z.literal("load") }).strict(),
  account.extend({ op: z.literal("search"), q: z.string().trim().min(1).max(200) }).strict(),
  account.extend({ op: z.literal("match"), malId }).strict(),
  account.extend({
    op: z.literal("edit"), malId,
    previous: values.extend({ status: listStatus.nullable() }),
    next: values,
  }).strict(),
]);
export type TrackerInput = z.infer<typeof trackerInput>;
export type Candidate = z.infer<typeof candidate>;

// Reuse the encrypted store without putting user preferences in OAuth tokens.
// Scope each record to one account and title, including across sign-ins.
// Local public clients without a server secret keep matches for this session.
export function titleMapping(
  store: NonNullable<ReturnType<typeof sessionStore>>, sessionId: string, user: number, id: string,
) {
  const secret = process.env.MAL_CLIENT_SECRET?.trim();
  const key = createHmac("sha256", secret || sessionId)
    .update("mangaverse:mal:match:v1:" + user + ":" + id).digest("base64url");
  return {
    async read() {
      const record = await store.read(key, "match");
      return record === null ? undefined : z.object({ malId }).parse(record).malId;
    },
    async save(id: number) {
      const replace = (await this.read()) !== undefined;
      await store.save(key, "match", { malId: id }, (secret ? 365 : 28) * 86400, replace);
    },
  };
}

function listValues(list: z.infer<typeof progress> | null | undefined) {
  return { status: list?.status ?? null, chapters: list?.num_chapters_read ?? 0, score: list?.score ?? 0 };
}
type Entry = ReturnType<typeof listValues> & { malId: number; title: string; total: number };
export type TrackerResult =
  | { status: "matched"; user: number; entry: Entry }
  | { status: "unmatched"; user: number }
  | { status: "results"; results: Candidate[] }
  | { status: "changed" | "invalid" | "missing" | "query" | "rejected" | "unconfirmed" };

export async function track(
  input: TrackerInput, user: number, mapping: ReturnType<typeof titleMapping>, api: MalApi,
): Promise<TrackerResult> {
  if ("user" in input && input.user !== user) return { status: "changed" };
  if (input.op === "search") {
    const params = new URLSearchParams({ q: input.q, limit: "12", fields: "id,title,media_type,start_date" });
    const response = await api.call("manga?" + params);
    if (response.status === 400) return { status: "query" };
    if (!response.ok) throw new Error("MAL search unavailable");
    const { data } = z.object({ data: z.array(z.object({ node: candidate })) }).parse(await response.json());
    return { status: "results", results: data.map(({ node }) => node).filter(c => isComic(c.media_type)) };
  }

  const source = await lookup("mangadex", input.id);
  if (source?.title.id !== input.id) return { status: "missing" };
  const selected = input.op === "match" ? input.malId : await mapping.read();
  const manga = await resolveManga(source.title, api, selected);
  if (!manga) return input.op === "match" ? { status: "missing" } : { status: "unmatched", user };
  const { id: malId, title, num_chapters: total } = manga;
  let list = listValues(manga.my_list_status);
  if (input.op === "match") await mapping.save(malId);
  if (input.op === "edit") {
    // A reader or another tab may have advanced the list while this form was open.
    const { previous, next } = input;
    if (malId !== input.malId || list.status !== previous.status ||
        list.chapters !== previous.chapters || list.score !== previous.score)
      return { status: "changed" };
    if (total && next.chapters > total) return { status: "invalid" };
    const body = new URLSearchParams();
    if (next.status !== list.status) body.set("status", next.status);
    if (next.chapters !== list.chapters) body.set("num_chapters_read", String(next.chapters));
    if (next.score !== list.score) body.set("score", String(next.score));
    if (body.size) {
      const response = await api.call("manga/" + malId + "/my_list_status", body);
      if (!response.ok) return { status: response.status >= 500 ? "unconfirmed" : "rejected" };
      const saved = progress.required({ score: true, status: true }).safeParse(await response.json().catch(() => null));
      if (!saved.success) return { status: "unconfirmed" };
      list = listValues(saved.data);
    }
  }
  return { status: "matched", user, entry: { malId, title, total, ...list } };
}
