"use client";

import { useEffect, useState } from "react";

/** Shows "Shield is on" when the extension is installed in this browser (it marks askfirst.now pages). */
export default function ShieldStatus() {
  const [on, setOn] = useState(false);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    setInstalled(new URLSearchParams(window.location.search).get("installed") === "1");
    const check = () => setOn(document.documentElement.getAttribute("data-askfirst-shield") === "on");
    check();
    const id = setInterval(check, 1000);
    return () => clearInterval(id);
  }, []);
  if (!on && !installed) return null;
  return (
    <p className="notice" role="status">
      ✅ AskFirst Shield is on in this browser. {installed ? "Next: open the family link once on this computer." : ""}
    </p>
  );
}
