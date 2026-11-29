"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { assetCode, assetKey } from "@/lib/explorer-discovery";
import {
  createAssetIconLoader,
  NATIVE_ASSET_ICON,
} from "@/lib/asset-icons";
import { cachedRead } from "@/hooks/use-explorer-query";
import { usePageVisible } from "@/hooks/use-page-visible";

const loadIcon = createAssetIconLoader((path, decode) => cachedRead(path, false, decode));

export function AssetIcon({
  asset,
  className,
  logo,
}: {
  asset: string;
  className?: string;
  /** A parent-owned lookup. An undefined URL means the lookup is pending. */
  logo?: { url: string | null | undefined };
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const pageVisible = usePageVisible();
  const [image, setImage] = useState<{ asset: string; url: string | null }>();
  // Radix shows the fallback while an image is still loading; only a missing or
  // failed image should fall back to letters.
  const [failed, setFailed] = useState(false);
  const native = assetKey(asset) === "native";
  const readMetadata = logo === undefined;
  useEffect(() => {
    const element = ref.current;
    if (!element || native || visible) return;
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
  }, [native, visible]);
  useEffect(() => {
    if (!visible || native || !pageVisible || !readMetadata) return;
    let active = true;
    const { read, release } = loadIcon(asset);
    const settle = (url: string | null) => {
      if (active) setImage({ asset, url });
    };
    void read.then(settle, () => settle(null));
    return () => {
      active = false;
      release();
    };
  }, [asset, native, pageVisible, readMetadata, visible]);
  const rememberedLogo = image?.asset === asset ? image.url : undefined;
  const suppliedLogo = logo?.url;
  if (suppliedLogo !== undefined && suppliedLogo !== rememberedLogo) {
    setImage({ asset, url: suppliedLogo });
  }
  const resolved = suppliedLogo === undefined ? rememberedLogo : suppliedLogo;
  const src = native ? NATIVE_ASSET_ICON : visible ? (resolved ?? undefined) : undefined;
  return (
    <Avatar
      ref={ref}
      className={cn("size-8", className)}
      data-asset-icon={asset}
    >
      <AvatarImage
        src={src}
        alt={`${assetCode(asset)} logo`}
        onLoadingStatusChange={(status) => setFailed(status === "error")}
      />
      <AvatarFallback>
        {(src ? !failed : !visible || resolved === undefined) ? (
          <Skeleton className="size-full rounded-full" />
        ) : (
          assetCode(asset).slice(0, 2)
        )}
      </AvatarFallback>
    </Avatar>
  );
}
