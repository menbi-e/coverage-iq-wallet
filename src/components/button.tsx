import Link from "next/link";
import type { ComponentProps } from "react";

const STYLES = {
  primary: "bg-accent text-white hover:bg-accent-dark",
  outline: "border border-ink text-ink hover:bg-ink hover:text-paper",
};

type Variant = keyof typeof STYLES;

const BASE =
  "inline-flex min-h-12 items-center justify-center px-6 py-2 text-center font-semibold transition-colors disabled:opacity-60";

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: Variant }) {
  return <button className={`${BASE} ${STYLES[variant]} ${className}`} {...props} />;
}

export function ButtonLink({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={`${BASE} ${STYLES[variant]} ${className}`} {...props} />;
}
