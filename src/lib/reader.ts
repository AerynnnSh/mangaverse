// Keep the original storage values for Single and Webtoon.
export type Mode = "paged" | "double" | "scroll";

export function readerMode(value: string | null): Mode {
  return value === "paged" || value === "double" ? value : "scroll";
}

export function pageRange(page: number, total: number, mode: Mode) {
  const step = mode === "double" ? 2 : 1;
  const first = page - ((page - 1) % step);
  const last = Math.min(first + step - 1, total);
  return {
    first,
    last,
    previous: first > 1 ? first - step : null,
    next: last < total ? last + 1 : null,
  };
}
