/** "maps, rivers, maps" gives two tags. */
export const parseTags = (input: string): string[] => [...new Set(input.split(',').map((t) => t.trim()).filter(Boolean))];
