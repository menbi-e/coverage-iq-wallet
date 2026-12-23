/**
 * Sila, "link" in Arabic: two simple shapes that hold on to each other. Drawn for
 * this app. An abstract shape without a face, in flat colors.
 */
export function SilaCharacter({ className = "size-16" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={`shrink-0 ${className}`}>
      <path d="M8 58V34a22 22 0 0 1 22-22h4v24a22 22 0 0 1-22 22z" fill="#B5532A" />
      <path d="M56 58H36a16 16 0 0 1-16-16v-4h20a16 16 0 0 1 16 16z" fill="#141312" />
      <path d="M20 38h14v-2a22 22 0 0 1-3.300 11.600A16 16 0 0 1 20 42z" fill="#FAF9F7" />
      <circle cx="47" cy="17" r="8" fill="#141312" />
    </svg>
  );
}
