import { cn } from "cn";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
interface LeaderboardItem {
  name: string;
  value: number | null;
  formatted?: string;
  detail?: string;
}

interface Leaderboard1Props {
  title?: string;
  description?: string;
  items: LeaderboardItem[];
  maxValue?: number;
  valuePrefix?: string;
  className?: string;
}

const Leaderboard1 = ({
  title = "Balance concentration",
  description = "Share of total XLM supply",
  items,
  maxValue = 100,
  valuePrefix = "",
  className,
}: Leaderboard1Props) => {
  return (
    <Card size="sm" className={cn("min-w-0", className)}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="grid grid-cols-3 gap-4">
        {items.map((item, index) => (
          <div key={index} className="flex flex-col gap-1.5">
            <div className="flex flex-col gap-1 text-sm">
              <span className="font-medium">{item.name}</span>
              <span className="font-mono tabular-nums" title={item.detail}>
                {valuePrefix}
                {item.formatted ?? item.value?.toLocaleString() ?? "—"}
              </span>
            </div>
            {item.value !== null && (
              <Progress
                value={(item.value / maxValue) * 100}
                aria-label={item.name + ", " + (item.formatted ?? item.value)}
              />
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
};

export { Leaderboard1 };
