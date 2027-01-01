"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import {
  getBackDestinationLabel,
  readLastBrowseUrl,
} from "@/lib/navigation-history";

const subscribe = () => () => {};
const getServerSnapshot = () => "/";

export function MediaBackButton() {
  const backHref = useSyncExternalStore(
    subscribe,
    readLastBrowseUrl,
    getServerSnapshot
  );

  return (
    <Link href={backHref} className="btn btn-ghost" id="btn-back-discover">
      <ArrowLeft size={16} />
      <span>{getBackDestinationLabel(backHref)}</span>
    </Link>
  );
}
