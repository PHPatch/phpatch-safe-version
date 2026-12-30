export interface Ranked { id: string | number; name: string; open: number; days: number }

/** Sites that need work now come first, whatever the count of days on the others. Then the most days. */
export const byNeed = (a: Ranked, b: Ranked) => Number(b.open > 0) - Number(a.open > 0) || b.days - a.days;
