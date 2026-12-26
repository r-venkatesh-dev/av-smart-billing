import { PublicRouteLoading } from "@/components/route-loading";
import { PublicSite } from "@/components/public-site";

export default function Loading() {
  return (
    <PublicSite>
      <PublicRouteLoading label="Loading plans & offers…" variant="cards" />
    </PublicSite>
  );
}
