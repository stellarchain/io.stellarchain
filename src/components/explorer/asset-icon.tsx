"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { assetCode } from "@/lib/explorer-discovery";
import {
  createAssetIconLoader,
  NATIVE_ASSET_ICON,
  type AssetIconCollection,
} from "@/lib/asset-icons";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";

const loadIcon = createAssetIconLoader((path) =>
  cachedRead<AssetIconCollection>(path),
);

export function AssetIcon({
  asset,
  className,
}: {
  asset: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  // Radix shows the fallback while an image is still loading; only a missing or
  // failed image should fall back to letters.
  const [failed, setFailed] = useState(false);
  const native = asset === "native" || asset === "XLM";
  useEffect(() => {
    const element = ref.current;
    if (!element || native) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "160px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [asset, native]);
  const loader = useCallback(() => loadIcon(asset), [asset]);
  const image = useExplorerQuery(
    visible && !native ? "asset-icon:" + asset : null,
    loader,
    { refreshInterval: 0 },
  );
  return (
    <Avatar
      ref={ref}
      className={cn("size-8", className)}
      data-asset-icon={asset}
    >
      <AvatarImage
        src={native ? NATIVE_ASSET_ICON : (image.data ?? undefined)}
        alt={`${assetCode(asset)} logo`}
        onLoadingStatusChange={(status) => setFailed(status === "error")}
      />
      <AvatarFallback>
        {(native || image.data ? !failed : !visible || image.loading) ? (
          <Skeleton className="size-full rounded-full" />
        ) : (
          assetCode(asset).slice(0, 2)
        )}
      </AvatarFallback>
    </Avatar>
  );
}
