export interface McTextSpan {
  text: string;
  color: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  obfuscated: boolean;
}

export const MC_COLOR_CODES: { code: string; name: string; hex: string }[] = [
  { code: '0', name: 'Black', hex: '#000000' },
  { code: '1', name: 'Dark Blue', hex: '#0000aa' },
  { code: '2', name: 'Dark Green', hex: '#00aa00' },
  { code: '3', name: 'Dark Aqua', hex: '#00aaaa' },
  { code: '4', name: 'Dark Red', hex: '#aa0000' },
  { code: '5', name: 'Dark Purple', hex: '#aa00aa' },
  { code: '6', name: 'Gold', hex: '#ffaa00' },
  { code: '7', name: 'Gray', hex: '#aaaaaa' },
  { code: '8', name: 'Dark Gray', hex: '#555555' },
  { code: '9', name: 'Blue', hex: '#5555ff' },
  { code: 'a', name: 'Green', hex: '#55ff55' },
  { code: 'b', name: 'Aqua', hex: '#55ffff' },
  { code: 'c', name: 'Red', hex: '#ff5555' },
  { code: 'd', name: 'Light Purple', hex: '#ff55ff' },
  { code: 'e', name: 'Yellow', hex: '#ffff55' },
  { code: 'f', name: 'White', hex: '#ffffff' },
];

export const MC_FORMAT_CODES: { code: string; name: string; label: string }[] = [
  { code: 'l', name: 'Bold', label: 'B' },
  { code: 'o', name: 'Italic', label: 'I' },
  { code: 'n', name: 'Underline', label: 'U' },
  { code: 'm', name: 'Strikethrough', label: 'S' },
  { code: 'k', name: 'Obfuscated', label: '§k' },
  { code: 'r', name: 'Reset', label: 'Rst' },
];

const COLOR_MAP: Record<string, string> = Object.fromEntries(
  MC_COLOR_CODES.map((c) => [c.code, c.hex])
);

export function parseMinecraftText(input: string, defaultColor = '#ffffff'): McTextSpan[] {
  const spans: McTextSpan[] = [];
  let color = defaultColor;
  let bold = false;
  let italic = false;
  let underline = false;
  let strikethrough = false;
  let obfuscated = false;
  let buffer = '';

  const flush = () => {
    if (buffer.length > 0) {
      spans.push({ text: buffer, color, bold, italic, underline, strikethrough, obfuscated });
      buffer = '';
    }
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '§' && i + 1 < input.length) {
      const code = input[i + 1].toLowerCase();
      if (COLOR_MAP[code]) {
        flush();
        color = COLOR_MAP[code];
        bold = false;
        italic = false;
        underline = false;
        strikethrough = false;
        obfuscated = false;
        i++;
        continue;
      }
      if (code === 'l') {
        flush();
        bold = true;
        i++;
        continue;
      }
      if (code === 'o') {
        flush();
        italic = true;
        i++;
        continue;
      }
      if (code === 'n') {
        flush();
        underline = true;
        i++;
        continue;
      }
      if (code === 'm') {
        flush();
        strikethrough = true;
        i++;
        continue;
      }
      if (code === 'k') {
        flush();
        obfuscated = true;
        i++;
        continue;
      }
      if (code === 'r') {
        flush();
        color = defaultColor;
        bold = false;
        italic = false;
        underline = false;
        strikethrough = false;
        obfuscated = false;
        i++;
        continue;
      }
    }
    buffer += ch;
  }

  flush();
  return spans;
}

export function stripMinecraftCodes(input: string): string {
  return input.replace(/§[0-9a-fklmnor]/gi, '');
}
