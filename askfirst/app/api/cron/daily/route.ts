import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { emailLayout, escapeHtml, sendEmail } from "@/lib/email";
import { allFamilies, familyEvents, type Family } from "@/lib/family";
import { getRadar } from "@/lib/radar";
import { refreshFeed, shieldRedis } from "@/lib/shield";
import { today } from "@/lib/store";
import { getUser, hasPlan } from "@/lib/users";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Runs once a day (vercel.json):
 * 1. Refresh the scam-website list for AskFirst Shield.
 * 2. Write today's Scam Radar (English, then the most used languages).
 * 3. On Mondays: email each family their weekly protection report.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  // Without a secret, allow at most one run per 6 hours so nobody can hammer it.
  const r = shieldRedis();
  if (r && !(await r.set(`cron:daily:${today()}:${Math.floor(new Date().getUTCHours() / 6)}`, "1", { nx: true, ex: 60 * 60 * 6 }))) {
    return NextResponse.json({ ok: true, skipped: "already ran" });
  }

  const out: Record<string, unknown> = {};
  try {
    out.feed = await refreshFeed();
  } catch (err) {
    out.feed = String(err);
  }
  const radar = await getRadar("en");
  out.radar = radar?.title ?? null;
  for (const lang of ["es", "vi", "zh"]) await getRadar(lang);

  if (new Date().getUTCDay() === 1 && config.emailLinks) out.reports = await weeklyReports(radar?.title ?? null);
  return NextResponse.json({ ok: true, ...out });
}

const WEEK = 7 * 24 * 60 * 60 * 1000;

async function weeklyReports(radarTitle: string | null): Promise<number> {
  const byOwner = new Map<string, Family[]>();
  for (const f of await allFamilies()) byOwner.set(f.ownerEmail, [...(byOwner.get(f.ownerEmail) ?? []), f]);
  let sent = 0;
  for (const [owner, fams] of byOwner) {
    if (!hasPlan(await getUser(owner))) continue;
    const rows: string[] = [];
    for (const f of fams) {
      const ev = (await familyEvents(f.id, 200)).filter((e) => Date.now() - e.at < WEEK);
      const n = (k: string) => ev.filter((e) => e.verdict === k).length;
      const checks = ev.filter((e) => ["scam", "suspicious", "likely_safe", "not_sure"].includes(e.verdict)).length;
      const name = escapeHtml(f.parentName);
      rows.push(`<tr><td style="padding:10px 0"><strong>${name}</strong></td><td>
        ${checks} checks · <strong>${n("scam")} scams caught</strong> · ${n("shield_blocked")} scam websites blocked · ${n("shield_popup")} fake virus warnings stopped${n("pause") ? ` · ${n("pause")} “pause before paying”` : ""}
      </td></tr>`);
    }
    const ok = await sendEmail(
      owner,
      "Your family's AskFirst week",
      emailLayout(`<p>Here's what AskFirst did for your family this week.</p>
<table style="font-size:16px;border-collapse:collapse;width:100%">${rows.join("")}</table>
${radarTitle ? `<p><strong>Scam to talk about this week:</strong> ${escapeHtml(radarTitle)}. A 2-minute chat about it is one of the best protections there is.</p>` : ""}
<p style="font-size:14px;color:#4a5563">We never see what your family checks, only the answers.</p>`),
    );
    if (ok) sent++;
  }
  return sent;
}
