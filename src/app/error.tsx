"use client";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-[#faf7f2] space-y-4">
      <h2 className="text-lg font-extrabold text-indigo-950">Something went wrong</h2>
      <p className="text-xs text-stone-600 max-w-xs">
        Karigan hit an unexpected error. Your saved orders and tasks are safe.
      </p>
      <button
        type="button"
        onClick={reset}
        className="px-5 py-2.5 rounded-xl bg-indigo-900 hover:bg-indigo-800 text-white text-xs font-bold"
      >
        Try Again
      </button>
    </div>
  );
}
