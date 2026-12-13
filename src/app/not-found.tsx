import Link from "next/link";

export default function NotFoundPage() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-[#faf7f2] space-y-4">
      <h2 className="text-lg font-extrabold text-indigo-950">Page Not Found</h2>
      <p className="text-xs text-stone-600">We couldn&apos;t find that page.</p>
      <Link
        href="/"
        className="px-5 py-2.5 rounded-xl bg-indigo-900 hover:bg-indigo-800 text-white text-xs font-bold"
      >
        Back to Karigan
      </Link>
    </div>
  );
}
