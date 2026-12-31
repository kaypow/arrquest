import { CheckCircle2, Clock, Download, Layers } from "lucide-react";
import type { AvailabilityStatus } from "@/lib/tmdb/client";

interface AvailabilityBadgeProps {
  status: AvailabilityStatus;
  compact?: boolean;
}

export function AvailabilityBadge({
  status,
  compact = false,
}: AvailabilityBadgeProps) {
  if (status === "none") return null;

  if (status === "available") {
    return (
      <span className="badge badge-green">
        <CheckCircle2 size={12} />
        <span>{compact ? "On Plex" : "Available on Plex"}</span>
      </span>
    );
  }

  if (status === "partially_available") {
    return (
      <span className="badge badge-amber">
        <Layers size={12} />
        <span>{compact ? "Partial" : "Partially Available"}</span>
      </span>
    );
  }

  if (status === "processing") {
    return (
      <span className="badge badge-amber">
        <Download size={12} />
        <span>{compact ? "Requested" : "Approved / Processing"}</span>
      </span>
    );
  }

  return (
    <span className="badge badge-neutral">
      <Clock size={12} />
      <span>{compact ? "Pending" : "Pending Approval"}</span>
    </span>
  );
}
