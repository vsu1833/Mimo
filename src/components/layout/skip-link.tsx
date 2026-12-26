/** The first stop for the keyboard: past the navigation, to what the page is about. */
export function SkipLink() {
  return (
    <a
      href="#main"
      className="fixed top-3 left-3 z-[70] -translate-y-20 rounded-control bg-ink px-4 py-2 text-sm font-medium text-canvas transition-transform focus-visible:translate-y-0"
    >
      Skip to content
    </a>
  );
}
