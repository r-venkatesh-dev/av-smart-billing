import { PublicRouteLoading } from "@/components/route-loading";

export default function Loading() {
  return (
    <div className="min-h-screen bg-[#f7f8f7]">
      <PublicRouteLoading label="Loading page…" variant="cards" />
    </div>
  );
}
