/** Today's date where the person is (YYYY-MM-DD). In the browser only: servers are elsewhere. */
export function localToday() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const day = { month: "short", day: "numeric" } as const;
const withYear = new Intl.DateTimeFormat("en-US", { ...day, year: "numeric" });
const withoutYear = new Intl.DateTimeFormat("en-US", day);

/** The day of a moment where the person is: "Dec 19, 2026", or "Dec 19". In the browser only. */
export function localDay(iso: string, short = false) {
  return (short ? withoutYear : withYear).format(new Date(iso));
}
