import { ButtonLink } from "@/components/button";

/** Inside the app the menu stays, so this has no header of its own. */
export default function NotFound() {
  return (
    <div className="flex flex-col items-start gap-6">
      <h1 className="text-4xl sm:text-5xl">We can&apos;t find that page.</h1>
      <p className="max-w-lg text-lg text-muted">
        The link may be old or mistyped. Let&apos;s get you back on track.
      </p>
      <ButtonLink href="/home">Go to the start page</ButtonLink>
    </div>
  );
}
