export function AuthHeading({ title, text }: { title: string; text: string }) {
  return (
    <div className="mb-10">
      <h1 className="text-4xl">{title}</h1>
      <p className="mt-4 text-muted">{text}</p>
    </div>
  );
}
