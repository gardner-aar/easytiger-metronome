// The end of the install steps (the install guide and Settings > Add to Home
// Screen): the same question and button as the guide's "Did it work?", in a
// box of its own so it doesn't read as part of the last step. Yes marks it
// added (installMarkedAt), and from then on the website opens to the
// post-install screen.
export function MarkAdded({ onMarkAdded }: { onMarkAdded: () => void }) {
  return (
    <section className="install-mark" aria-label="Done adding it?">
      <p className="install-mark__question">Is the tiger on your Home Screen?</p>
      <p className="install-mark__hint">
        Tap Yes once you've added it. After that, this website will remind you to open EasyTiger from your Home Screen
        instead.
      </p>
      <button type="button" className="settings-update__btn install-now" onClick={onMarkAdded}>
        Yes, it's there
      </button>
    </section>
  );
}
