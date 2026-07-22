import { useTheme, type Theme } from '../theme/ThemeProvider'

/**
 * Hex color tokens for both themes.
 *
 * These MIRROR the CSS variables declared in `index.css`. Tailwind/DOM styling
 * should use the CSS-variable classes (bg-bg, text-orange, ...). WebGL / Three.js
 * cannot read CSS variables, so 3D scenes read the raw hex values from here via
 * `useTokens()`.
 */
export const TOKENS = {
  dark: {
    bg: '#050505',
    panel: '#0c0c0e',
    line: '#1e1e22',
    text: '#f5f5f5',
    muted: '#8a8a8f',
    faint: '#4a4a50',
    orange: '#ff4d00',
    blue: '#00f3ff',
    good: '#00ff8c',
    warn: '#ffb000',
    // --- 3D scene palette ---
    coreHot: '#c81400',
    coreMid: '#ff3d00',
    coreTip: '#ff8a1e',
    wire: '#2b2b33',
    particle: '#ffffff',
    particleDim: '#7a7a80',
    dot: '#ff4d00',
    fog: '#050505',
  },
  light: {
    bg: '#eaecf0',
    panel: '#ffffff',
    line: '#cdd3dc',
    text: '#0c1016',
    muted: '#5c6674',
    faint: '#96a0ac',
    orange: '#ff4d00',
    blue: '#0052be',
    good: '#009654',
    warn: '#c27600',
    // --- 3D scene palette ---
    coreHot: '#d21800',
    coreMid: '#ff3d00',
    coreTip: '#ff7a00',
    wire: '#b6bec9',
    particle: '#141922',
    particleDim: '#8a94a2',
    dot: '#ff4d00',
    fog: '#eaecf0',
  },
} satisfies Record<Theme, Record<string, string>>

export type SceneTokens = (typeof TOKENS)['dark']

/** Read the active theme's hex palette (for Three.js / canvas rendering). */
export function useTokens(): SceneTokens {
  const { theme } = useTheme()
  return TOKENS[theme]
}
