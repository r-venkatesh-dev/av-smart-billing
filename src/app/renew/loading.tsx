import { PublicRouteLoading } from "@/components/route-loading";
import { PublicSite } from "@/components/public-site";

export default function Loading() {
  return (
    <PublicSite>
      <PublicRouteLoading label="Loading license renewal…" variant="form" />
    </PublicSite>
  );
}
