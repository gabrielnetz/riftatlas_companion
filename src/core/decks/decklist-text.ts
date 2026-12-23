import type { DecklistEntry } from '../live/game-state';

const SECTION_HEADER = /^(\w+):$/;
const ENTRY = /^(\d+) (.+) \[([^\]]+)\]$/;

// RiftAtlas's text decklist: a header such as "MainDeck:" per section, then
// lines such as "3 Baron Nashor [UNL-147]". Sections are keyed like a replay's
// deck sections, such as mainDeck.
export function parseDecklistText(text: string): Record<string, DecklistEntry[]> {
  const sections: Record<string, DecklistEntry[]> = {};
  let section: DecklistEntry[] | null = null;
  for (const line of text.split('\n').map((untrimmed) => untrimmed.trim())) {
    if (!line) continue;
    const header = SECTION_HEADER.exec(line);
    if (header) {
      const name = header[1]!;
      section = sections[name[0]!.toLowerCase() + name.slice(1)] = [];
      continue;
    }
    const entry = ENTRY.exec(line);
    if (!entry || !section) throw new Error(`Unexpected decklist line: ${line}`);
    section.push({ cardCode: entry[3]!, name: entry[2]!, count: Number(entry[1]) });
  }
  return sections;
}
