export function formatDateTimeWIB(isoString: string): string {
  if (!isoString) return "-";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;

  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date) + " WIB";
}

export function toLocalDateTimeInput(isoString: string): string {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";

  const offsetMs = 7 * 60 * 60 * 1000;
  const wibDate = new Date(date.getTime() + offsetMs);
  return wibDate.toISOString().slice(0, 16);
}

export function fromLocalDateTimeInputToWIB(localValue: string): string {
  if (!localValue) return "";
  return `${localValue}:00+07:00`;
}
