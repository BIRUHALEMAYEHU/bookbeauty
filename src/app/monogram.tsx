/** The first letters of up to two words of a name: "Hiwot Beauty" gives "HB". */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0]?.toUpperCase() ?? "")
    .join("");
}

const SIZES = {
  sm: "size-9 text-[0.8125rem]",
  md: "size-10 text-sm",
  lg: "size-14 text-lg",
  xl: "size-[5.25rem] text-[1.875rem]",
} as const;

/**
 * A rounded square with a name's initials, standing in for a logo or photo,
 * or the logo itself when `src` is given.
 * Black for a business or the signed-in person; `soft` (grey) for people in lists.
 */
export function Monogram({
  name,
  size = "md",
  soft = false,
  src = null,
  className = "",
}: {
  name: string;
  size?: keyof typeof SIZES;
  soft?: boolean;
  /** A logo to show instead of the initials. */
  src?: string | null;
  className?: string;
}) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- files come from our own storage, already sized
      <img src={src} alt="" className={`monogram object-cover ${SIZES[size]} ${className}`} />
    );
  }
  return (
    <span aria-hidden="true" className={`monogram ${soft ? "monogram-soft" : ""} ${SIZES[size]} ${className}`}>
      {initials(name)}
    </span>
  );
}
