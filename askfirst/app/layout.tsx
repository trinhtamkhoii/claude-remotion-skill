import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "AskFirst: 1-minute dramas where you decide",
  description: "Binge 1-minute dramas and vote on what happens next.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
