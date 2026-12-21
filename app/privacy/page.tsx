import type { Metadata } from "next";
import InfoPage from "@/components/InfoPage";

export const metadata: Metadata = { title: "Privacy — Paint Pour" };

export default function Privacy() {
  return (
    <InfoPage title="Privacy">
      <p className="info-date">Last updated 21 December 2026</p>
      <p>
        This covers Paint Pour, the iPhone app, and Paintris, the same game on the web. Neither
        asks who you are. There are no accounts, no sign-in and no ads, and the
        game never sends your scores or settings anywhere.
      </p>
      <h2>The iPhone app</h2>
      <p>
        The app collects no data. Your progress (high scores, the initials you enter, unlocked
        canvases, paint drops and settings) is saved only on your device, and deleting the app
        deletes it. The app contains no analytics, tracking or third-party code that talks to a
        server, and it works with no internet connection.
      </p>
      <p>
        The app has one optional purchase, which unlocks the full game. Apple handles the payment,
        and the app only learns whether this Apple Account owns the unlock. It never sees your
        name, email or card details.
      </p>
      <h2>The website</h2>
      <p>
        The web version at paintris.vercel.app stores your progress in your browser in the same
        way. It also uses Vercel Web Analytics to count page visits. That service doesn&apos;t use
        cookies, doesn&apos;t follow you across other sites, and only reports totals such as how
        many people visited and which country and device type they came from.
      </p>
      <h2>Children</h2>
      <p>
        Because nothing is collected from anyone, nothing is collected from children either.
      </p>
      <h2>Changes and contact</h2>
      <p>
        If this ever changes, this page will say so first and the date above will move. Questions
        are welcome through <a href="https://zaney.dev">zaney.dev</a>.
      </p>
    </InfoPage>
  );
}
