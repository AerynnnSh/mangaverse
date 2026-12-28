"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import { empty, type Library } from "@/lib/library/store";

type Theme = "light" | "dark";
export type Mode = "scroll" | "paged";
type Prefs = {
  library: Library;
  ready: boolean;
  theme: Theme;
  mode: Mode;
  change: (fn: (old: Library) => Library) => void;
  setTheme: (value: Theme) => void;
  setMode: (value: Mode) => void;
};
const Context = createContext<Prefs | null>(null);
const storageKey = "mangaverse.library.v1";
function load(): Library {
  const raw = localStorage.getItem(storageKey);
  if (!raw) return empty;
  const value = JSON.parse(raw);
  if (!Array.isArray(value?.history) || !Array.isArray(value?.bookmarks)) throw Error("Invalid library");
  return value;
}
export function Preferences({ children }: { children: ReactNode }) {
  const [library, setLibrary] = useState(empty);
  const saved = useRef(empty);
  const [ready, setReady] = useState(false);
  const [warning, setWarning] = useState(false);
  const [theme, setColor] = useState<Theme>("light");
  const [mode, setLayout] = useState<Mode>("scroll");
  useEffect(() => {
    const sync = () => {
      try {
        setColor(localStorage.getItem("mv.theme") === "dark" ? "dark" : "light");
        setLayout(localStorage.getItem("mv.mode") === "paged" ? "paged" : "scroll");
        saved.current = load();
        setLibrary(saved.current);
      } catch {
        setWarning(true);
      }
      setReady(true);
    };
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  useEffect(() => {
    if (ready) document.documentElement.dataset.theme = theme;
  }, [theme, ready]);
  function write(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      setWarning(true);
    }
  }
  const change = useCallback((fn: (old: Library) => Library) => {
    saved.current = fn(saved.current);
    setLibrary(saved.current);
    write(storageKey, JSON.stringify(saved.current));
  }, []);
  return (
    <Context.Provider
      value={{
        library,
        ready,
        mode,
        theme,
        change,
        setTheme: (value) => {
          setColor(value);
          document.documentElement.dataset.theme = value;
          write("mv.theme", value);
        },
        setMode: (value) => {
          setLayout(value);
          write("mv.mode", value);
        },
      }}
    >
      {warning && (
        <p className="notice" role="alert">
          Browser storage is unavailable or full. Changes may only last until you reload.
        </p>
      )}
      {children}
    </Context.Provider>
  );
}
export function usePrefs() {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("Missing preferences");
  return ctx;
}
