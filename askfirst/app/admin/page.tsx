import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false } };

function lastDays(n: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    out.push(new Date(Date.now() - i * 86400000).toISOString().slice(0, 10));
  }
  return out;
}

export default async function Admin({ searchParams }: { searchParams: Promise<{ key?: string }> }) {
  const { key } = await searchParams;
  if (!process.env.ADMIN_KEY) {
    return (
      <main className="wrap">
        <p>Stats are switched off. Add an ADMIN_KEY password in Vercel to see them at /admin?key=YOUR_PASSWORD.</p>
      </main>
    );
  }
  if (key !== process.env.ADMIN_KEY) {
    return (
      <main className="wrap">
        <p>Not found.</p>
      </main>
    );
  }

  const s = getStore();
  const [signupsTotal, checksTotal, withImage, scam, suspicious, safe, unsure, forParent, forSelf] = await Promise.all([
    s.get("signups:total"),
    s.get("checks:total"),
    s.get("checks:with_image"),
    s.get("verdict:scam"),
    s.get("verdict:suspicious"),
    s.get("verdict:likely_safe"),
    s.get("verdict:not_sure"),
    s.get("signups:who:parent"),
    s.get("signups:who:myself"),
  ]);
  const [accounts, checkoutOpened, trials, paid, ended, familyLinks, familyOpened, familyChecks] = await Promise.all([
    s.get("users:total"),
    s.get("checkout:opened"),
    s.scard("subs:trials"),
    s.scard("subs:paid"),
    s.scard("subs:ended"),
    s.get("families:total"),
    s.scard("families:opened"),
    s.get("checks:family"),
  ]);
  const visitors = await s.smembers("visitors:all");
  const checkers = await s.smembers("visitors:checked");

  // Returning users: people who ran checks on 2 or more different days.
  let returning = 0;
  for (const v of checkers) {
    if ((await s.scard(`active:${v}`)) >= 2) returning++;
  }

  const days = await Promise.all(
    lastDays(14).map(async (d) => ({
      d,
      visitors: await s.scard(`visitors:day:${d}`),
      checks: await s.get(`checks:day:${d}`),
      checkers: await s.scard(`visitors:checked:${d}`),
      signups: await s.get(`signups:day:${d}`),
    })),
  );
  const signups = Object.entries(await s.hgetall("signups")).sort((a, b) =>
    String(b[1].date).localeCompare(String(a[1].date)),
  );

  const goal = 100;
  return (
    <main className="wrap">
      <h1>AskFirst test results</h1>
      <p>
        Goal: <strong>{goal} signups</strong> who come back and use the checker. Progress:{" "}
        <strong>
          {signupsTotal}/{goal}
        </strong>
      </p>
      <div className="kpis">
        <div className="kpi"><b>{visitors.length}</b>unique visitors</div>
        <div className="kpi"><b>{checkers.length}</b>people who ran a check</div>
        <div className="kpi"><b>{returning}</b>came back another day</div>
        <div className="kpi"><b>{checksTotal}</b>total checks</div>
        <div className="kpi"><b>{signupsTotal}</b>email signups</div>
        <div className="kpi"><b>{forParent}</b>signed up for a parent</div>
        <div className="kpi"><b>{forSelf}</b>signed up for themselves</div>
        <div className="kpi"><b>{withImage}</b>checks with a photo</div>
      </div>

      <h2>Money funnel</h2>
      <div className="kpis">
        <div className="kpi"><b>{accounts}</b>accounts</div>
        <div className="kpi"><b>{checkoutOpened}</b>opened checkout</div>
        <div className="kpi"><b>{trials}</b>started free trial</div>
        <div className="kpi"><b>{paid}</b>paying</div>
        <div className="kpi"><b>{ended}</b>cancelled</div>
        <div className="kpi"><b>{familyLinks}</b>parent links made</div>
        <div className="kpi"><b>{familyOpened}</b>parent links opened</div>
        <div className="kpi"><b>{familyChecks}</b>checks by parents</div>
      </div>

      <h2>Verdicts</h2>
      <p>
        Scam {scam} · Be careful {suspicious} · Looks OK {safe} · Not sure {unsure}
      </p>

      <h2>Last 14 days</h2>
      <table className="stats">
        <thead>
          <tr><th>Day</th><th>Visitors</th><th>Checkers</th><th>Checks</th><th>Signups</th></tr>
        </thead>
        <tbody>
          {days.map((r) => (
            <tr key={r.d}><td>{r.d}</td><td>{r.visitors}</td><td>{r.checkers}</td><td>{r.checks}</td><td>{r.signups}</td></tr>
          ))}
        </tbody>
      </table>

      <h2>Signups ({signups.length})</h2>
      <table className="stats">
        <thead>
          <tr><th>Email</th><th>For</th><th>Where</th><th>Date</th></tr>
        </thead>
        <tbody>
          {signups.map(([email, v]) => (
            <tr key={email}><td>{email}</td><td>{String(v.who)}</td><td>{String(v.source)}</td><td>{String(v.date)}</td></tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
