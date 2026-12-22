import type { Metadata } from "next";
import InfoPage from "@/components/InfoPage";

export const metadata: Metadata = {
  title: "Paint Pour for iPhone and iPad",
  description: "Paintris is coming to iPhone and iPad under a new name: Paint Pour.",
};

export default function AppPage() {
  return (
    <InfoPage title="Paint Pour">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="info-icon" src="/paint-pour-icon.png" width={120} height={120} alt="The Paint Pour app icon" />
      <p className="info-lead">Paintris is coming to iPhone and iPad, and it has a new name there: Paint Pour.</p>
      <p>
        It&apos;s the same game you play here. Blocks of wet paint fall, run together and pop, with
        the same six modes, sound packs and canvases.
      </p>
      <h2>What&apos;s different in the app</h2>
      <ul>
        <li>It works offline, with no browser bars around the board.</li>
        <li>It plays alongside your own music, and the silent switch turns it off.</li>
        <li>Classic and Zen are free. One payment unlocks everything else, for good.</li>
        <li>There are no ads or accounts, and it collects no data.</li>
      </ul>
      <h2>When</h2>
      <p>
        It isn&apos;t on the App Store yet. This page will link to it once it is. Until then, the
        game is right here.
      </p>
      <p>
        <a href="/">Play Paintris in your browser</a> · <a href="/privacy/">Privacy</a> ·{" "}
        <a href="/support/">Support</a>
      </p>
    </InfoPage>
  );
}
