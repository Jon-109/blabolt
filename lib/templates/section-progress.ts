export type SectionCount = { answered: number; total: number };

export function completionPercent(sections: SectionCount[]) {
  const answered = sections.reduce((sum, section) => sum + section.answered, 0);
  const total = sections.reduce((sum, section) => sum + section.total, 0);
  if (!total) return 0;
  return answered === total ? 100 : Math.min(99, Math.round(100 * answered / total));
}

export function countFields(checks: boolean[]): SectionCount {
  return { answered: checks.filter(Boolean).length, total: checks.length };
}
