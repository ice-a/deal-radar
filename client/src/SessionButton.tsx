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
  return <form method="post" action="/auth/logout"><button type="submit" className="text-button">退出</button></form>;
}
