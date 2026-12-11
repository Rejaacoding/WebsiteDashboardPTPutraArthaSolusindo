import { useEffect, useState } from "react";

function formatNowWib(date: Date): string {
  const datePart = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);

  const timePart = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(date)
    .replace(":", ".");

  return `${datePart} · ${timePart} WIB`;
}

export function useWibClock(): string {
  const [label, setLabel] = useState(() => formatNowWib(new Date()));

  useEffect(() => {
    const tick = () => setLabel(formatNowWib(new Date()));
    const timer = window.setInterval(tick, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  return label;
}
