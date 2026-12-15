import React, { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { TokenXRay } from "@/components/xray/token-xray";

export default function XRayPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading Token X-Ray...
        </div>
      }
    >
      <TokenXRay />
    </Suspense>
  );
}
