import { House } from "lucide-react";
import { ButtonLink } from "./Button";

export function StatusPage({ title, message }: { title: string; message: string }) {
  return (
    <section className="py-12">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-3 max-w-prose text-muted">{message}</p>
      <ButtonLink to="/" variant="secondary" className="mt-6">
        <House aria-hidden="true" />
        Go to the home page
      </ButtonLink>
    </section>
  );
}
