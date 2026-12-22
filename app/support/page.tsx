import type { Metadata } from "next";
import InfoPage from "@/components/InfoPage";
import { pageHref, SUPPORT_EMAIL, supportMailto } from "@/lib/brand";

export const metadata: Metadata = { title: "Support — Paint Pour" };

export default function Support() {
  return (
    <InfoPage title="Support">
      <p>
        Found a bug, or have an idea? Email{" "}
        <a href={supportMailto()}>{SUPPORT_EMAIL}</a>. It helps to say which device you play on
        and which mode you were in.
      </p>
      <h2>Common questions</h2>
      <h3>There&apos;s no sound</h3>
      <p>
        The iPhone and iPad app follows silent mode, so check it isn&apos;t on. Paint Pour plays
        alongside your own music, so turn that down if you can&apos;t hear the game over it. Sound
        packs and background beds are under Settings in the game.
      </p>
      <h3>How do I play?</h3>
      <p>
        On iPhone and iPad, drag to move, tap to turn, flick down to drop and swipe up to hold. If you
        prefer buttons, turn them on in Settings. On the web, use the arrow keys or the buttons
        under the board. Build up big
        connected patches of one colour and they pop. Colours mix where they touch: red and blue
        make purple, blue and yellow make green, red and yellow make orange. Zen mode never ends,
        so it&apos;s the place to learn.
      </p>
      <h3>I bought the full game but it&apos;s locked</h3>
      <p>
        In the iPhone or iPad app, open Settings and tap Restore purchases. Use the same Apple
        Account you bought it with. It&apos;s a one-time purchase that covers both iPhone and iPad, so
        you never pay twice. Apple
        handles refunds at <a href="https://reportaproblem.apple.com">reportaproblem.apple.com</a>.
      </p>
      <h3>Will I lose my progress?</h3>
      <p>
        Progress is saved on your device. Deleting the app deletes it, and it doesn&apos;t move
        between devices.
      </p>
      <p>
        <a href={pageHref("privacy")}>Privacy policy</a>
      </p>
    </InfoPage>
  );
}
