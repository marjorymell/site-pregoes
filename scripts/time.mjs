const formatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo',
  dateStyle: 'short',
  timeStyle: 'medium',
});

// PNCP, BLL and BNC publish Brasília time without an offset, so every date is
// kept as a local "YYYY-MM-DDTHH:mm:ss" string, which also sorts correctly.
export const toLocal = (date) => formatter.format(date).replace(' ', 'T');

export function parseBrazilianDate(text) {
  const match = text?.match(/(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})/);
  if (!match) return null;
  const [, day, month, year, hour, minute] = match;
  return `${year}-${month}-${day}T${hour}:${minute}:00`;
}
