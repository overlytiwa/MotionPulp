import type { TextStyle } from './model';

export function textArtwork(text: string, style: TextStyle = {}) {
  const fontSize = style.fontSize ?? 27;
  return { text, fontUri: style.fontUri ?? '', fontSize, color: style.color ?? '#FFFFFF',
    strokeColor: style.strokeColor ?? '#000000', strokeWidth: style.strokeWidth ?? 0,
    letterSpacing: style.letterSpacing ?? 0, lineHeightRatio: style.lineHeightRatio ?? (style.lineHeight === undefined ? 1.1 : style.lineHeight / fontSize),
    shadowColor: style.shadowColor ?? '#000000', shadowRadius: style.shadowRadius ?? 4 };
}
export type TextArtwork = ReturnType<typeof textArtwork>;
