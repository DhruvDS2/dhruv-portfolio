import Link from "next/link";
export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 text-center">
      <p className="ds-script-heading">wrong stop.</p>
      <Link href="/" className="ds-btn-hand">back home</Link>
    </main>
  );
}
