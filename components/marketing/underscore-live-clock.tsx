"use client";

import { useEffect, useState } from "react";

type Props = {
  className?: string;
  withDate?: boolean;
};

const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Lagos",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Lagos",
  day: "numeric",
  month: "long",
});

/** Live Lagos time, matching the template's nav and hero sentence. */
export function LiveClock({ className = "", withDate = false }: Props) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  const time = now ? formatter.format(now) : "--:--";
  const date = now ? dateFormatter.format(now) : "";

  return (
    <span className={className}>
      {withDate ? `Lagos · ${date}, ${time}` : time}
    </span>
  );
}
