import { EyeOff, Globe } from "lucide-react";
import { Badge } from "@/components/ui/badge";

/** Whether anyone else can see it. `over` a picture it's darker, to stay readable. */
export function StatusBadge({ live, over = false }: { live: boolean; over?: boolean }) {
  return (
    <Badge tone={over ? "overlay" : live ? "sage" : "neutral"}>
      {live ? <Globe aria-hidden /> : <EyeOff aria-hidden />}
      {live ? "Public" : "Not published"}
    </Badge>
  );
}
