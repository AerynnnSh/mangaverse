"use client";
import { Moon, Sun, Check } from "lucide-react";
import { usePrefs } from "@/components/preferences";
import { MalSettings } from "@/components/mal";
export default function Settings() {
  const { theme, setTheme } = usePrefs();
  return (
    <div className="wrap page">
      <h1 className="section-title">Settings</h1>
      <h2 className="text-xl mt-9 mb-2">Appearance</h2>
      <p className="muted">Choose how Mangaverse looks in this browser.</p>
      <div className="theme-grid">
        {(["light", "dark"] as const).map((t) => (
          <button key={t} aria-pressed={theme === t} onClick={() => setTheme(t)}>
            <span className={"sample " + t}>
              <span>Aa</span>
              <i />
              <i />
            </span>
            <span className="flex items-center gap-2 pt-4">
              {t === "light" ? <Sun size={18} /> : <Moon size={18} />}
              {t === "light" ? "Light" : "Dark"} mode
              {theme === t && <Check className="ml-auto" size={18} />}
            </span>
          </button>
        ))}
      </div>
      <MalSettings />
    </div>
  );
}
