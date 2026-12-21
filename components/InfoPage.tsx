import type { ReactNode } from "react";

// Plain reading page for the privacy policy and support page, which the App
// Store listing links to. Deliberately simple: it only has to be readable.
export default function InfoPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="info-page">
      <a className="info-back" href="/">← Paintris</a>
      <h1>{title}</h1>
      {children}
    </main>
  );
}
