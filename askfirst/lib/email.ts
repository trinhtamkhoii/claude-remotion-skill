import { config } from "./config";

/** Send an email through Resend's REST API. Returns false if email isn't set up or sending failed. */
export async function sendEmail(to: string, subject: string, html: string): Promise<boolean> {
  if (!config.emailLinks) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, html }),
    });
    if (!res.ok) console.error("Resend error", res.status, await res.text());
    return res.ok;
  } catch (err) {
    console.error("Resend error", err);
    return false;
  }
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function emailLayout(body: string): string {
  return `<div style="font-family:Arial,sans-serif;font-size:18px;line-height:1.5;color:#1b2430;max-width:520px">
<p style="font-size:22px;font-weight:bold">Ask<span style="color:#1f5f52">First</span></p>
${body}
<p style="color:#4a5563;font-size:14px;margin-top:30px">AskFirst gives general guidance using AI and may make mistakes.</p>
</div>`;
}
