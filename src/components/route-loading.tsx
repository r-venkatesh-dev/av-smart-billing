import { LoaderCircle } from "lucide-react";

export function RouteLoading() {
  return (
    <div
      className="relative min-h-[65vh]"
      role="status"
      aria-live="polite"
      aria-label="Loading page content"
    >
      <div className="screen-only fixed inset-x-0 top-0 z-[99] h-1 overflow-hidden bg-[#d7e5e2]">
        <div className="route-progress h-full bg-[#057c73]" />
      </div>
      <div className="mb-7 flex items-center gap-3">
        <LoaderCircle size={20} className="animate-spin text-[#057c73]" />
        <div>
          <p className="text-sm font-semibold">Loading page…</p>
          <p className="mt-0.5 text-xs text-[#8a908d]">
            Fetching the latest updates…
          </p>
        </div>
      </div>
      <div className="animate-pulse space-y-6" aria-hidden="true">
        <div className="space-y-3">
          <div className="h-3 w-28 bg-[#dfe3e1]" />
          <div className="h-9 w-64 max-w-full bg-[#e8ebe9]" />
          <div className="h-4 w-[430px] max-w-full bg-[#eef0ef]" />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="surface h-28 bg-white" />
          <div className="surface h-28 bg-white" />
          <div className="surface h-28 bg-white" />
        </div>
        <div className="surface overflow-hidden bg-white">
          <div className="h-12 border-b border-[#dfe3e1] bg-[#f1f3f2]" />
          <div className="space-y-4 p-6">
            <div className="h-5 w-full bg-[#eef0ef]" />
            <div className="h-5 w-11/12 bg-[#eef0ef]" />
            <div className="h-5 w-4/5 bg-[#eef0ef]" />
            <div className="h-5 w-3/4 bg-[#eef0ef]" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function PublicRouteLoading({
  label = "Loading page…",
  variant = "cards",
}: {
  label?: string;
  variant?: "cards" | "form";
}) {
  return (
    <section
      className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <div className="screen-only fixed inset-x-0 top-0 z-[99] h-1 overflow-hidden bg-[#d7e5e2]">
        <div className="route-progress h-full bg-[#057c73]" />
      </div>
      <div className="mb-6 flex items-center gap-2.5 text-xs font-semibold text-[#475467]">
        <LoaderCircle size={16} className="animate-spin text-[#057c73]" />
        <span>{label}</span>
      </div>
      <div className="animate-pulse space-y-6" aria-hidden="true">
        <div className="space-y-2.5">
          <div className="h-3 w-28 bg-[#dfe3e1]" />
          <div className="h-9 w-80 max-w-full bg-[#e5e9e7]" />
          <div className="h-4 w-[520px] max-w-full bg-[#eef0ef]" />
        </div>
        {variant === "cards" ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((item) => (
              <div
                key={item}
                className="border border-[#dfe3e1] bg-white p-6 space-y-4"
              >
                <div className="h-6 w-36 bg-[#e5e9e7]" />
                <div className="h-8 w-28 bg-[#dfe3e1]" />
                <div className="h-px bg-[#eef0ef]" />
                <div className="space-y-2.5">
                  <div className="h-3.5 w-full bg-[#eef0ef]" />
                  <div className="h-3.5 w-5/6 bg-[#eef0ef]" />
                  <div className="h-3.5 w-4/5 bg-[#eef0ef]" />
                </div>
                <div className="h-11 w-full bg-[#d7e5e2]" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1.1fr_.9fr]">
            <div className="border border-[#dfe3e1] bg-white p-6 space-y-4">
              <div className="h-5 w-40 bg-[#e5e9e7]" />
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="h-11 bg-[#f1f3f2]" />
                <div className="h-11 bg-[#f1f3f2]" />
                <div className="h-11 bg-[#f1f3f2]" />
                <div className="h-11 bg-[#f1f3f2]" />
              </div>
              <div className="h-24 bg-[#f1f3f2]" />
            </div>
            <div className="border border-[#dfe3e1] bg-white p-6 space-y-4">
              <div className="h-5 w-36 bg-[#e5e9e7]" />
              <div className="h-12 bg-[#eef0ef]" />
              <div className="h-11 w-full bg-[#d7e5e2]" />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
