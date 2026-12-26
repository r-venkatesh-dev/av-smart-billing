import { LoaderCircle } from "lucide-react";

export default function Loading() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-teal-50/35 to-slate-100 px-4 py-6">
      <div className="screen-only fixed inset-x-0 top-0 z-[99] h-1 overflow-hidden bg-[#d7e5e2]">
        <div className="route-progress h-full bg-[#057c73]" />
      </div>
      <div
        className="w-full max-w-[410px] space-y-4"
        role="status"
        aria-live="polite"
        aria-label="Loading sign in"
      >
        <div className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-600">
          <LoaderCircle size={16} className="animate-spin text-[#057c73]" />
          <span>Loading Store Sign-In…</span>
        </div>
        <div className="animate-pulse rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xl shadow-slate-900/5 space-y-4">
          <div className="mx-auto h-5 w-32 rounded bg-slate-200" />
          <div className="mx-auto h-4 w-52 rounded bg-slate-100" />
          <div className="h-11 w-full rounded-xl bg-teal-100/70" />
          <div className="h-9 w-full rounded-xl bg-slate-100" />
        </div>
      </div>
    </main>
  );
}
