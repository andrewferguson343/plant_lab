import { st } from '../lib/store';

/** Why a sign-in was turned away (the server's ?signin= code). */
const REFUSED: Record<string, string> = {
  suspended: "This account is suspended. If you think that's a mistake, write to the address on the privacy page.",
  closed: "New accounts aren't being made right now. If you already have one, sign in the same way as before.",
};

/** Shown to anyone not signed in: every lab is private to its owner. */
export function SignIn() {
  const why = new URLSearchParams(location.search).get('signin');
  return (
    <section className="band dark gate signin">
      <div className="wrap">
        <h1>Your lab, private to you</h1>
        <p className="mut">
          Seed &amp; Flask keeps your grows, germination counts, seed stock and plants in one place, synced live across your devices.
          Sign in to open your lab, or to start one.
        </p>
        {why !== null && <p className="err" role="alert">{REFUSED[why] ?? "That sign-in didn't go through. Try again."}</p>}
        {st.signIn.length ? (
          <div className="signin-opts">
            {st.signIn.map((o) => (
              // a plain link: signing in is a trip to the provider and back
              <a key={o.id} className="btn pri" href={o.url}>{o.id.startsWith('dev-') ? `Sign in as ${o.name}` : `Continue with ${o.name}`}</a>
            ))}
          </div>
        ) : (
          <p className="mut">Sign-in isn't set up on this server yet.</p>
        )}
        <p className="hint"><a href="/privacy">Privacy</a>: your lab is yours. No ads, no tracking, and you can download or delete it all.</p>
      </div>
    </section>
  );
}
