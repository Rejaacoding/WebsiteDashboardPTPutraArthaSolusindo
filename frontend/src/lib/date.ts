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

export function getWibGreeting(referenceDate: Date = new Date()): string {
  const hourStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    hour12: false,
  }).format(referenceDate);
  const hour = Number.parseInt(hourStr, 10) % 24;
  if (hour >= 4 && hour <= 11) return "Selamat pagi";
  if (hour >= 12 && hour <= 14) return "Selamat siang";
  if (hour >= 15 && hour <= 17) return "Selamat sore";
  return "Selamat malam";
}