import { Link } from "react-router";

export function NotFoundPage() {
  return (
    <section className="gate">
      <h1>There's no page here.</h1>
      <p className="lede">
        To check a certificate, go to <Link to="/">Verify</Link>.
      </p>
    </section>
  );
}
