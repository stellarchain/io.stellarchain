"use client";

import { Line, LineChart, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { directoryPrice, type MarketRow } from "./asset-market-model";

/** A row's daily reference price as a small line; missing dates are gaps. Loaded on demand by the asset table. */
export function AssetTrendChart({ row, color }: { row: MarketRow; color: string }) {
  return (
    <ChartContainer
      className="h-9 w-28 aspect-auto"
      config={{ value: { label: row.code, color } }}
      role="img"
      aria-label={
        row.code + " daily reference price trend; missing dates are gaps"
      }
    >
      <LineChart
        data={row.series}
        margin={{ left: 2, right: 2, top: 4, bottom: 4 }}
        accessibilityLayer
      >
        <YAxis hide domain={["dataMin", "dataMax"]} />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) =>
                payload[0]?.payload.date + " · UTC"
              }
              formatter={(value) => (
                <span className="font-mono">
                  {directoryPrice(Number(value))} USDC
                </span>
              )}
            />
          }
        />
        <Line
          dataKey="value"
          type="monotone"
          stroke={color}
          strokeWidth={1.6}
          dot={false}
          connectNulls={false}
          isAnimationActive={false}
        />
      </LineChart>
    </ChartContainer>
  );
}
