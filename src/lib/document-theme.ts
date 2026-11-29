type ColorScheme = "light" | "dark";
type ThemePreference = ColorScheme | "system";
type ThemeColors = Record<ColorScheme, string>;

// This factory is also emitted inline before first paint. Keep its body self-contained.
export function createDocumentTheme(colors: ThemeColors) {
  const key = "stellarchain-theme";
  const defaultPreference = "system";

  return {
    key,
    defaultPreference,
    preference(): ThemePreference {
      try {
        const value = window.localStorage.getItem(key);
        return value === "light" || value === "dark" ? value : defaultPreference;
      } catch {
        return defaultPreference;
      }
    },
    systemMedia(): MediaQueryList | null {
      try {
        return window.matchMedia("(prefers-color-scheme: dark)");
      } catch {
        return null;
      }
    },
    apply(value: ThemePreference, systemDark: boolean) {
      const dark = value === "dark" || (value === "system" && systemDark);
      const scheme = dark ? "dark" : "light";
      const root = document.documentElement;
      root.classList.toggle("dark", dark);
      root.classList.toggle("light", !dark);
      root.style.colorScheme = scheme;
      for (const meta of document.querySelectorAll('meta[name="theme-color"]'))
        meta.setAttribute("content", colors[scheme]);
    },
  } as const;
}

export function themeBootstrap(colors: ThemeColors) {
  return `(()=>{const theme=(${createDocumentTheme.toString()})(${JSON.stringify(colors)});theme.apply(theme.preference(),theme.systemMedia()?.matches??false)})()`;
}
