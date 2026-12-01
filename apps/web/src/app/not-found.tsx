import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#faf9f5] px-6 text-center text-[#141413]">
      <p className="font-mono text-xs uppercase tracking-[1.5px] text-[#cc785c]">404</p>
      <h1 className="mt-2 font-serif text-4xl font-normal">Watershed Route Not Found</h1>
      <Link
        href="/"
        className="mt-6 rounded-full bg-[#cc785c] px-5 py-2 text-xs font-medium text-white hover:bg-[#a9583e]"
      >
        Return to Dashboard
      </Link>
    </main>
  );
}
