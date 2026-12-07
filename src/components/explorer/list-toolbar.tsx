"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ArrowRight16Regular,
  ArrowSortDownLines16Regular,
  Bookmark16Filled,
  Bookmark16Regular,
  Dismiss16Regular,
  type FluentIcon,
  History16Regular,
  MoreHorizontal16Regular,
  Options16Regular,
  Search16Regular,
} from "@fluentui/react-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { PERSONAL_STORAGE_ERROR } from "@/lib/investigations";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { useInvestigations } from "@/hooks/use-investigations";
import { cn } from "@/lib/utils";

/**
 * One layout for every list:
 *
 * - A tab row sits above everything its tabs switch and below everything they
 *   don't (summary figures that never change stay above it).
 * - The row holds the tabs (or a section title) on the left and a
 *   `ListToolbar` on the right, always in this order: search, period or scope,
 *   filters, then the ⋯ page menu. Its controls share the 32px height of the
 *   tab triggers. Search is always the inline `ListSearch` field.
 * - Cards hold data. A table card opens with a `StatusBar` (counts, basis and
 *   coverage on the left; sort, columns, refresh and export on the right, 28px).
 * - `ExportRows` downloads the rows a list has loaded as CSV. It sits with the
 *   rows it exports: `compact` in the `StatusBar`, or as a 32px icon in the tab
 *   row of a page whose list has no status bar. The status beside it says how
 *   many rows are loaded and whether the list goes on.
 */
export type ListChange = (changes: Record<string, string | null>) => void;

/**
 * Right-hand group of a tab row. When it holds a search field it takes its own
 * full-width line on phones and wraps, so the search keeps a usable width and
 * the other controls move to the next line.
 */
export function ListToolbar({ children }: { children: ReactNode }) {
  return (
    <div
      data-slot="list-toolbar"
      className="ml-auto flex min-w-0 shrink-0 items-center gap-(--explorer-control-gap) has-data-[slot=input-group]:w-full has-data-[slot=input-group]:shrink has-data-[slot=input-group]:flex-wrap sm:has-data-[slot=input-group]:w-auto"
    >
      {children}
    </div>
  );
}

/**
 * First row inside a table card: counts, ranking basis and coverage on the
 * left; arrangement controls (sort, columns, refresh) on the right.
 */
export function StatusBar({
  children,
  actions,
}: {
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div
      data-slot="list-status"
      className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-2 text-xs text-muted-foreground"
    >
      {/* Keeps 18rem for the status before the actions wrap to their own line. */}
      <div className="flex min-w-[min(100%,18rem)] flex-1 flex-wrap items-center gap-x-3 gap-y-1">
        {children}
      </div>
      {/* Right of the status on wide screens; on a phone they wrap to their own line, which they start rather than strand at its end. */}
      {actions && (
        <div className="flex shrink-0 items-center gap-1 sm:ml-auto">{actions}</div>
      )}
    </div>
  );
}

/**
 * The one search field, always inline in the tab row. The input is
 * uncontrolled so a URL round trip can never drop keystrokes; it follows
 * `value` whenever it is not being edited.
 */
export function ListSearch({
  label,
  value,
  onChange,
  placeholder,
  pending = false,
  className,
}: {
  /** Accessible name, for example "Search assets". */
  label: string;
  /** The applied search text (usually a URL parameter). */
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Shows a spinner while a debounced request catches up with the text. */
  pending?: boolean;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const field = input.current;
    if (field && document.activeElement !== field && field.value !== value)
      field.value = value;
  }, [value]);
  const clear = () => {
    if (input.current) {
      input.current.value = "";
      input.current.focus();
    }
    onChange("");
  };
  return (
    <InputGroup
      className={cn("min-w-40 flex-1 sm:w-64 sm:flex-none", className)}
    >
      <InputGroupInput
        ref={input}
        type="search"
        aria-label={label}
        placeholder={placeholder ?? label + "…"}
        defaultValue={value}
        maxLength={120}
        autoComplete="off"
        spellCheck={false}
        className="[&::-webkit-search-cancel-button]:hidden"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !event.currentTarget.value) return;
          event.preventDefault();
          clear();
        }}
      />
      <InputGroupAddon>
        <Search16Regular />
      </InputGroupAddon>
      {(pending || value) && (
        <InputGroupAddon align="inline-end">
          {pending && <Spinner aria-label="Updating results" />}
          {value && (
            <InputGroupButton
              size="icon-xs"
              aria-label="Clear search text"
              title="Clear search text"
              onClick={clear}
            >
              <Dismiss16Regular />
            </InputGroupButton>
          )}
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}

/** URL-backed `ListSearch` for a tab row: `param` holds the search text. */
export function TabSearch({
  param,
  noun,
  value,
  change,
  placeholder,
}: {
  param: string;
  noun: string;
  value: string;
  change: ListChange;
  placeholder?: string;
}) {
  return (
    <ListSearch
      label={"Search " + noun}
      placeholder={placeholder}
      value={value}
      onChange={(next) => change({ [param]: next || null })}
    />
  );
}

export function TabFilters({
  noun,
  title,
  active,
  onReset,
  note,
  children,
}: {
  noun: string;
  /** Accessible name of the filter panel, e.g. "Transaction filters". */
  title?: string;
  active: number;
  onReset: () => void;
  note?: string;
  children: ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant={active > 0 ? "secondary" : "ghost"}
          size="icon"
          aria-label={"Filter " + noun + (active > 0 ? ` · ${active} active` : "")}
          title="Filter"
          className="relative"
        >
          <Options16Regular />
          {active > 0 && (
            <Badge className="absolute -top-1.5 -right-1.5 h-4 min-w-4 px-1 tabular-nums">
              {active}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72" aria-label={title}>
        <FieldGroup>
          {children}
          <Button variant="outline" size="sm" onClick={onReset}>
            Reset filters
          </Button>
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
        </FieldGroup>
      </PopoverContent>
    </Popover>
  );
}

/** A related destination listed in the ⋯ page menu. */
export interface PageLink {
  href: string;
  label: string;
  icon?: FluentIcon;
}

/**
 * The ⋯ menu that ends every tab row: related links, an optional history
 * link, then saving the current URL. The save item reports whether this exact
 * view is already saved.
 */
export function ViewMenu({
  saveTitle,
  historyHref,
  links = [],
  label = "Page actions",
}: {
  saveTitle: string;
  historyHref?: string;
  links?: readonly PageLink[];
  label?: string;
}) {
  const personal = useInvestigations(),
    pathname = usePathname(),
    params = useSearchParams();
  const [saving, setSaving] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const url = pathname + (params.size ? "?" + params : "");
  const saved = personal.views.some((view) => view.url === url);
  const navigation = links.length > 0 || !!historyHref;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button ref={trigger} variant="ghost" size="icon" aria-label={label} title={label}>
            <MoreHorizontal16Regular />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          {navigation && (
            <>
              <DropdownMenuGroup>
                {links.map((link) => {
                  const Icon = link.icon ?? ArrowRight16Regular;
                  return (
                    <DropdownMenuItem key={link.href} asChild>
                      <Link href={link.href} prefetch={false}>
                        <Icon />
                        {link.label}
                      </Link>
                    </DropdownMenuItem>
                  );
                })}
                {historyHref && (
                  <DropdownMenuItem asChild>
                    <Link href={historyHref} prefetch={false}>
                      <History16Regular />
                      Browse history
                    </Link>
                  </DropdownMenuItem>
                )}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuGroup>
            <DropdownMenuItem onSelect={() => setSaving(true)}>
              {saved ? <Bookmark16Filled /> : <Bookmark16Regular />}
              {saved ? "View saved" : "Save this view"}
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={saving} onOpenChange={setSaving}>
        <DialogContent onCloseAutoFocus={(event) => {
          const action = trigger.current;
          if (!action?.isConnected) return;
          event.preventDefault();
          action.focus({ preventScroll: true });
        }}>
          <DialogHeader>
            <DialogTitle>Save this investigation</DialogTitle>
            <DialogDescription>
              Keep this view and its filters in your browser’s Watchlist.
            </DialogDescription>
          </DialogHeader>
          <SaveViewForm
            defaultName={saveTitle}
            url={url}
            onSaved={() => setSaving(false)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Mounted with the dialog content, so every opening starts from the default name. */
function SaveViewForm({
  defaultName,
  url,
  onSaved,
}: {
  defaultName: string;
  url: string;
  onSaved: () => void;
}) {
  const personal = useInvestigations(),
    id = useId();
  const [name, setName] = useState(defaultName),
    [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim()) {
          setError("Enter a view name.");
          return;
        }
        if (!personal.saveView(name, url)) {
          setError(PERSONAL_STORAGE_ERROR);
          return;
        }
        setError(null);
        onSaved();
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={id}>View name</FieldLabel>
          <Input
            id={id}
            value={name}
            maxLength={80}
            required
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        {error && <FieldError>{error}</FieldError>}
      </FieldGroup>
      <DialogFooter>
        <Button type="submit">Save view</Button>
      </DialogFooter>
    </form>
  );
}

/** Ranking control for table status bars, which use the compact 28px role. */
export function SortSelect({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly (readonly [string, string])[];
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        size="sm"
        aria-label={label}
        className={cn("w-44", className)}
      >
        <ArrowSortDownLines16Regular aria-hidden="true" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="end">
        <SelectGroup>
          {options.map(([option, text]) => (
            <SelectItem key={option} value={option}>
              {text}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

export function SelectField({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: [string, string][];
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map(([v, text]) => (
              <SelectItem key={v} value={v}>
                {text}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}

export function ResultField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <SelectField
      id={id}
      label="Execution result"
      value={value}
      onChange={onChange}
      options={[
        ["all", "All results"],
        ["success", "Successful"],
        ["failed", "Failed"],
      ]}
    />
  );
}

export function DateField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

export function SwitchField({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Field orientation="horizontal" className="justify-between">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </Field>
  );
}

export { useAccountQuery as useListQuery } from "./account-query";
export { ExportRows } from "./export-rows";
