import type { ThemeConfig } from "antd";

/** One antd theme per mode; the same shape as the provider's `AntuikitTheme`. */
interface ThemePair {
  light: ThemeConfig;
  dark: ThemeConfig;
}

/**
 * The one class antd keys its CSS variables on. `<html>` carries it, so plain
 * elements and portalled layers read the same variables as antd's components.
 */
export const ANTUIKIT_CSS_VAR_KEY = "antuikit";

/** Apple's system stack first; Geist where there is no SF. */
const FONT_SANS =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", var(--font-geist-sans), "Segoe UI", system-ui, sans-serif';
const FONT_MONO = '"SF Mono", SFMono-Regular, ui-monospace, var(--font-geist-mono), Menlo, Consolas, monospace';

/**
 * The kit sets secondary and tertiary text at 65% and 45%. At 11-12px, 45% is
 * under AA on both surfaces, and the explorer's secondary text is small and
 * dense, so both tones are a step stronger. The order of the scale is kept.
 */
const TEXT = {
  light: { colorTextSecondary: "rgba(0,0,0,0.72)", colorTextTertiary: "rgba(0,0,0,0.6)" },
  dark: { colorTextSecondary: "rgba(255,255,255,0.72)", colorTextTertiary: "rgba(255,255,255,0.55)" },
};

/** The kit theme with the explorer's type stacks and text tones. Everything else is the kit's. */
export function explorerTheme(theme: ThemePair): ThemePair {
  const adapt = (config: ThemeConfig, text: (typeof TEXT)["light"]): ThemeConfig => ({
    ...config,
    token: { ...config.token, fontFamily: FONT_SANS, fontFamilyCode: FONT_MONO, ...text },
  });
  return { light: adapt(theme.light, TEXT.light), dark: adapt(theme.dark, TEXT.dark) };
}
