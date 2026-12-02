import Link from "next/link";
import SiteFooter from "./SiteFooter";

export default function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <main className="wrap narrow legal">
      <header className="top">
        <Link className="logo" href="/">
          Ask<span>First</span>
        </Link>
        <Link href="/account">My account</Link>
      </header>
      <h1>{title}</h1>
      <p className="hint">Last updated {updated}</p>
      {children}
      <SiteFooter />
    </main>
  );
}
