"use client";

import { Server20Filled } from "@fluentui/react-icons";
import { useNetworkRoot } from "@/hooks/use-network-root";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder, StatusPill, UNIT } from "./_parts";
import { FactRow } from "./_records-parts";

/**
 * Stellar · medium. The software behind the data: the core version Orion's
 * node runs as the figure, then the highest protocol that build supports, the
 * API version and the build. A pill appears when the build supports a protocol
 * newer than the one in force.
 */
export function NetworkSoftwareWidget({ index }: { index?: number }) {
  const { root, loading, error } = useNetworkRoot();
  const core = root?.core ?? null;
  const ahead = root?.protocol != null && root.supportedProtocol != null && root.supportedProtocol > root.protocol;
  const missing = loading ? "…" : "—";
  return (
    <Widget size="medium" index={index} label="Node software">
      <WidgetHeader
        icon={<Server20Filled />}
        tint="var(--ios-indigo)"
        title="Node software"
        subtitle="Reported by Orion's node"
        extra={ahead ? <StatusPill tone="blue">Ready for {root!.supportedProtocol}</StatusPill> : undefined}
      />
      {/* Side by side; stacked on the narrowest phones, where the rows need the full width. */}
      <div className="mt-2.5 flex min-h-0 flex-1 gap-5 @max-[319px]:flex-col @max-[319px]:gap-0">
        <div className="flex min-w-0 shrink-0 flex-col">
          <div className="flex items-baseline gap-1">
            {core ? <span className={`${HERO} tabular`}>{core.version}</span> : loading ? <Placeholder className="h-7 w-20" /> : <span className={HERO}>—</span>}
            <span className={UNIT}>core</span>
          </div>
          <p className={`${META} @max-[319px]:hidden`}>{core ? "stellar-core" : loading ? "Reading the node" : (error ?? "Not reported")}</p>
        </div>
        <dl className="flex min-w-0 flex-1 flex-col justify-end">
          <FactRow label="Supports protocol">{root?.supportedProtocol != null ? `up to ${root.supportedProtocol}` : missing}</FactRow>
          <FactRow label="API version">{root?.api?.version ?? missing}</FactRow>
          <FactRow label="Core build">{core?.build ? <span className="font-mono" title={core.build}>{core.build.slice(0, 10)}</span> : missing}</FactRow>
        </dl>
      </div>
    </Widget>
  );
}
