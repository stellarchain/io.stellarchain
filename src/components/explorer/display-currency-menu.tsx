"use client";

import { ChevronDown16Regular } from "@fluentui/react-icons";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { setDisplayCurrency, useDisplayCurrency } from "@/hooks/use-display-currency";
import { FIAT_CURRENCIES } from "@/lib/fiat-currency";
import { HEADER_CONTROL } from "@/lib/ui-classes";

const names = { USD: "US Dollar", EUR: "Euro", GBP: "British Pound" } as const;

/** The header's currency choice for fiat estimates, drawn like the network menu beside it. */
export function DisplayCurrencyMenu() {
  const currency = useDisplayCurrency();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={`Display currency · ${currency}`} className={HEADER_CONTROL}>
          {currency}
          <ChevronDown16Regular aria-hidden className="size-3" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" collisionPadding={8} className="w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Display currency</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={currency} onValueChange={setDisplayCurrency}>
            {FIAT_CURRENCIES.map(code => (
              <DropdownMenuRadioItem key={code} value={code}>
                <span className="font-medium">{code}</span> <span className="text-tertiary">{names[code]}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
