export type InvoiceChannel = "DIRECT" | "SWIGGY" | "ZOMATO";

export function ChannelBadge({
  source,
  showDirect = false,
}: {
  source?: string | null;
  showDirect?: boolean;
}) {
  const normalized = (source ?? "DIRECT").toUpperCase();
  if (normalized === "SWIGGY") {
    return (
      <span className="inline-flex items-center rounded-full bg-orange-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-orange-700 ring-1 ring-inset ring-orange-600/20">
        Swiggy
      </span>
    );
  }
  if (normalized === "ZOMATO") {
    return (
      <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-700 ring-1 ring-inset ring-rose-600/20">
        Zomato
      </span>
    );
  }
  if (!showDirect) return null;
  return (
    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 ring-1 ring-inset ring-slate-500/15">
      Direct
    </span>
  );
}
