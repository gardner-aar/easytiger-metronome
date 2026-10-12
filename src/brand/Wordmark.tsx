// The app name, "EasyTiger Metronome", in the Offside font. Plain text in a
// font subset to just these letters (index.css's Offside @font-face), so it
// gets the browser's text rendering -- sharper than outlines at this size
// on a 1x screen.

interface WordmarkProps {
  className?: string;
}

export function Wordmark({ className }: WordmarkProps) {
  return <span className={className}>EasyTiger Metronome</span>;
}
