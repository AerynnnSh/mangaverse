import type { Source, SourceAdapter } from "../model";
import { mangaDex } from "./mangadex";

const adapters: Record<Source, SourceAdapter> = { mangadex: mangaDex };
export function sourceFor(source = "") {
  if (!source) return adapters.mangadex;
  return Object.hasOwn(adapters, source) ? adapters[source as Source] : null;
}
export async function lookup(source: string, id: string, chapter?: string) {
  const adapter = source && sourceFor(source);
  if (!adapter || !adapter.validId(id) || (chapter !== undefined && !adapter.validId(chapter)))
    return null;
  const title = await adapter.title(id);
  return title ? { adapter, title } : null;
}
