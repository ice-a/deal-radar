import { useEffect, useState } from "react";

export function SessionButton() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/auth/session", { signal: ctrl.signal, cache: "no-store" })
      .then(r => r.ok ? r.json() : null)
      .then(v => setEnabled(v?.enabled === true))
      .catch(() => {});
    return () => ctrl.abort();
  }, []);
  if (!enabled) return null;
  return <form method="post" action="/auth/logout"><button type="submit" className="inline-flex h-9 items-center rounded-md px-3 text-sm text-[var(--dim)] hover:bg-[var(--accent-soft)]">退出</button></form>;
}
