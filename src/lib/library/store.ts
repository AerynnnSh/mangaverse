import { keyOf, type TitleCard } from "../model";

export type Progress = {
  title: TitleCard;
  chapter: string;
  label: string;
  page: number;
  total: number;
  updatedAt: number;
};
export type Library = { bookmarks: TitleCard[]; history: Progress[] };
// A sync provider can use the source key, malId and progress timestamp without touching reader UI.
export interface LibrarySync {
  sync(local: Library): Promise<Library>;
}
export const empty: Library = { bookmarks: [], history: [] };
export function toggleBookmark(lib: Library, title: TitleCard): Library {
  const rest = lib.bookmarks.filter((t) => keyOf(t) !== keyOf(title));
  return { ...lib, bookmarks: rest.length === lib.bookmarks.length ? [title, ...rest] : rest };
}
export function updateProgress(lib: Library, progress: Progress): Library {
  const rest = lib.history.filter(
    (p) => !(p.chapter === progress.chapter && keyOf(p.title) === keyOf(progress.title)),
  );
  return { ...lib, history: [progress, ...rest].slice(0, 300) };
}
export function uniqueTitles(history: Progress[]) {
  const seen = new Set<string>();
  return history.filter((p) => {
    const key = keyOf(p.title);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
