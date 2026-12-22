import type { ITheme } from "@xterm/xterm";

/** The dashboard's own colors, read where they are written (tokens.css). */
export function terminalTheme(el: HTMLElement): ITheme {
  const css = getComputedStyle(el);
  const v = (name: string) => css.getPropertyValue(`--ch-${name}`).trim();
  return {
    background: v("canvas"),
    foreground: v("fg-secondary"),
    cursor: v("canvas"),
    cursorAccent: v("canvas"),
    selectionBackground: v("line-emphasis"),
    black: v("control"),
    brightBlack: v("fg-muted"),
    white: v("fg-secondary"),
    brightWhite: v("fg-strong"),
    red: v("bad"),
    brightRed: v("bad-strong"),
    green: v("good"),
    brightGreen: v("good-strong"),
    yellow: v("warn"),
    brightYellow: v("warn-strong"),
    blue: v("accent"),
    brightBlue: v("accent-strong"),
    magenta: v("done"),
    brightMagenta: v("done-strong"),
    cyan: v("info"),
    brightCyan: v("info-strong"),
  };
}
