"use client";

import { useRef, useState } from "react";
import { Copy16Regular, ShareAndroid16Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { trackExplorerAction } from "@/lib/google-events";
import { isShareablePage, pageShareUrl } from "@/lib/page-sharing";
import { HEADER_CONTROL } from "@/lib/ui-classes";

const destinations = [
  ["X", "https://twitter.com/intent/tweet"],
  ["LinkedIn", "https://www.linkedin.com/sharing/share-offsite/"],
  ["Telegram", "https://t.me/share/url"],
] as const;

export function SharePageMenu({ path }: { path: string }) {
  const [link, setLink] = useState<{ url: string; native: boolean } | null>(null);
  const [status, setStatus] = useState("");
  const input = useRef<HTMLInputElement>(null);
  if (!isShareablePage(path)) return null;

  const changeOpen = (open: boolean) => {
    setStatus("");
    const url = open ? pageShareUrl(new URL(window.location.href))?.href : undefined;
    const native = !!url && typeof navigator.share === "function" && (navigator.canShare?.({ url }) ?? true);
    setLink(url ? { url, native } : null);
  };
  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("Link copied.");
      trackExplorerAction("share");
    } catch {
      setStatus("Select and copy the link manually.");
      input.current?.focus();
      input.current?.select();
    }
  };
  const share = async (url: string) => {
    try {
      await navigator.share({ url });
      trackExplorerAction("share");
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== "AbortError") {
        setStatus("Device sharing is unavailable. Copy the link or choose a service.");
      }
    }
  };

  return (
    <Popover open={link !== null} onOpenChange={changeOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Share page" title="Share page" className={`${HEADER_CONTROL} w-8 justify-center px-0`}>
          <ShareAndroid16Regular aria-hidden="true" className="size-4" />
        </button>
      </PopoverTrigger>
      {link && (
        <PopoverContent aria-label="Share page" align="end" className="w-80 max-w-[calc(100vw-1.5rem)]">
          <div className="flex items-center gap-2">
            <Input ref={input} aria-label="Share link" value={link.url} readOnly className="min-w-0 text-xs" />
            <Button type="button" size="sm" variant="outline" onClick={() => void copy(link.url)}>
              <Copy16Regular data-icon="inline-start" /> Copy link
            </Button>
          </div>
          {link.native && (
            <Button type="button" size="sm" variant="outline" onClick={() => void share(link.url)}>
              <ShareAndroid16Regular data-icon="inline-start" /> Share via device
            </Button>
          )}
          <div className="flex flex-wrap gap-1.5">
            {destinations.map(([label, endpoint]) => (
              <Button key={label} size="sm" variant="ghost" asChild>
                <a href={`${endpoint}?${new URLSearchParams({ url: link.url })}`} target="_blank" rel="noopener noreferrer" aria-label={`Share on ${label}`}>
                  {label}
                </a>
              </Button>
            ))}
          </div>
          <p role="status" className={status ? "text-xs text-secondary" : "sr-only"}>{status}</p>
        </PopoverContent>
      )}
    </Popover>
  );
}
