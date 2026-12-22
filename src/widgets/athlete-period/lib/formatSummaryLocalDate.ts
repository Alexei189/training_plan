const MONTHS_RU = [
  "янв",
  "фев",
  "мар",
  "апр",
  "май",
  "июн",
  "июл",
  "авг",
  "сен",
  "окт",
  "ноя",
  "дек",
] as const;

export function formatSummaryLocalDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);

  if (!year || !month || !day || month < 1 || month > 12) {
    return isoDate;
  }

  return `${day} ${MONTHS_RU[month - 1]}`;
}
