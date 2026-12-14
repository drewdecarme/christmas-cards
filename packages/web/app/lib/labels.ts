// Avery 8163 label sheets: 2" × 4" shipping labels, 10 per US Letter sheet.

/** Sheet geometry in inches, from Avery's template for 8163 (and 5163). */
export const AVERY_8163 = {
  columns: 2,
  rows: 5,
  labelWidth: 4,
  labelHeight: 2,
  topMargin: 0.5,
  sideMargin: 0.15625,
  columnGap: 0.1875
} as const;

export const LABELS_PER_SHEET = AVERY_8163.columns * AVERY_8163.rows;

/** Read the "start at label" option: 1–10, anything else is 1. */
export function startPosition(value: string | null) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= LABELS_PER_SHEET ? n : 1;
}

/**
 * Lay labels out on sheets, filled across then down (as Avery numbers them),
 * leaving the first `start - 1` spots of the first sheet empty so a partly
 * used sheet can go back in the printer. Empty spots are null.
 */
export function labelSheets<T>(labels: T[], start = 1): (T | null)[][] {
  const slots: (T | null)[] = [
    ...Array.from({ length: start - 1 }, () => null),
    ...labels
  ];
  if (!labels.length) return [];
  const sheets: (T | null)[][] = [];
  for (let i = 0; i < slots.length; i += LABELS_PER_SHEET) {
    const sheet = slots.slice(i, i + LABELS_PER_SHEET);
    while (sheet.length < LABELS_PER_SHEET) sheet.push(null);
    sheets.push(sheet);
  }
  return sheets;
}
