/**
 * Sila, an original flat drawing made for this app. She isn't based on a real person
 * or an existing character. She blinks, and her mouth only moves while she speaks.
 * With reduced motion nothing moves (the animations are in globals.css).
 */
export function SilaCharacter({ className = "size-16", isSpeaking = false }: { className?: string; isSpeaking?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" data-speaking={isSpeaking} className={`shrink-0 ${className}`}>
      <circle cx="32" cy="32" r="32" fill="#EFE3D8" />
      {/* Hair behind her: a bob with one side longer, and a knot on top. */}
      <circle cx="38" cy="9.500" r="6" fill="#141312" />
      <path d="M14 33C12 19 20 11 32 11s20 8 19 22c0 8 1 12 3 15-8 3-14 2-17 0H25c-4 3-9 3-13 0 2-4 3-8 2-15z" fill="#141312" />
      {/* Neck and a top with a scarf in our own color. */}
      <path d="M27 40h10v11H27z" fill="#D29A75" />
      <path d="M9 60c2-8 9-11 18-12l5 5 5-5c9 1 16 4 18 12a32 32 0 0 1-46 0z" fill="#B5532A" />
      <path d="M25 47.500c4 4 10 4 14 0l3 3.500c-6 6-14 6-20 0z" fill="#FAF9F7" />
      {/* Face, ears and small gold-brown earrings. */}
      <circle cx="19.500" cy="33.500" r="2.600" fill="#E3AE89" />
      <circle cx="44.500" cy="33.500" r="2.600" fill="#E3AE89" />
      <path d="M20 28c0-8 5-12 12-12s12 4 12 12v5c0 8-6 13-12 13s-12-5-12-13z" fill="#E3AE89" />
      <circle cx="19" cy="38" r="1.500" fill="#B5532A" />
      <circle cx="45" cy="38" r="1.500" fill="#B5532A" />
      {/* Hair in front, combed to one side. */}
      <path d="M19 31c-1-10 5-17 14-17 8 0 13 6 12 17-1-5-4-8-8-10-4 4-11 5-15 5-1 1-2 3-3 5z" fill="#141312" />
      <g fill="none" stroke="#141312" strokeWidth="1.300" strokeLinecap="round">
        <path d="M24.500 28.300c1.200-.9 2.800-.9 4-.1" />
        <path d="M35.500 28.200c1.200-.8 2.800-.8 4 .1" />
      </g>
      <g className="sila-eyes" fill="#141312">
        <circle cx="26.700" cy="32.200" r="1.800" />
        <circle cx="37.300" cy="32.200" r="1.800" />
      </g>
      <path d="M32 33.500v3h-1.300" fill="none" stroke="#B97A55" strokeWidth="1.100" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M28.300 40c2 1.900 5.400 1.900 7.400 0" fill="none" stroke="#97431F" strokeWidth="1.500" strokeLinecap="round" className="sila-smile" />
      <ellipse cx="32" cy="40.500" rx="3.200" ry="2.200" fill="#97431F" className="sila-mouth" />
    </svg>
  );
}
