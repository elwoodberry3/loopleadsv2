"use client";

import {
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";
import { inputClass } from "@/components/ui/field";

export type CategoryOption = { slug: string; label: string };

export type CategoryPickerCopy = {
  choose: string;
  searchPlaceholder: string;
  listLabel: string;
  noMatch: string;
};

const subscribe = () => () => {};

/** Case- and accent-insensitive match key, so "plomeria" finds "Plomería". */
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}
/** False during server render and hydration, true once JavaScript runs. */
function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

type Props = {
  id: string;
  name: string;
  options: readonly CategoryOption[];
  defaultValue?: string;
  describedBy?: string;
  invalid?: boolean;
  copy: CategoryPickerCopy;
};

/**
 * Category picker. Without JavaScript it is a native <select>; with JavaScript it becomes
 * a searchable ARIA 1.2 combobox that posts the same field through a hidden input.
 */
export function CategoryPicker(props: Props) {
  const hydrated = useHydrated();
  if (!hydrated) {
    return (
      <select
        id={props.id}
        name={props.name}
        defaultValue={props.defaultValue ?? ""}
        aria-describedby={props.describedBy}
        aria-invalid={props.invalid || undefined}
        className={inputClass}
      >
        <option value="">{props.copy.choose}</option>
        {props.options.map((o) => (
          <option key={o.slug} value={o.slug}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }
  return <Combobox {...props} />;
}

function Combobox({
  id,
  name,
  options,
  defaultValue,
  describedBy,
  invalid,
  copy,
}: Props) {
  const listId = useId();
  const initial = options.find((o) => o.slug === defaultValue) ?? null;
  const [selected, setSelected] = useState<CategoryOption | null>(initial);
  const [query, setQuery] = useState(initial?.label ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = fold(query.trim());
    if (!q || q === fold(selected?.label ?? "")) return options;
    return options.filter((o) => fold(o.label).includes(q));
  }, [options, query, selected]);

  const optionId = (i: number) => `${listId}-opt-${i}`;

  function choose(option: CategoryOption | null) {
    setSelected(option);
    setQuery(option?.label ?? "");
    setOpen(false);
    setActive(-1);
  }

  function commitTyped() {
    const q = fold(query.trim());
    if (!q) return choose(null);
    const exact = options.find((o) => fold(o.label) === q);
    choose(exact ?? selected);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    switch (e.key) {
      case "ArrowDown": {
        e.preventDefault();
        if (!open) setOpen(true);
        setActive((i) =>
          filtered.length ? Math.min(i + 1, filtered.length - 1) : -1,
        );
        break;
      }
      case "ArrowUp": {
        e.preventDefault();
        if (!open) setOpen(true);
        setActive((i) => (filtered.length ? Math.max(i - 1, 0) : -1));
        break;
      }
      case "Home":
      case "End": {
        if (!open || !filtered.length) break;
        e.preventDefault();
        setActive(e.key === "Home" ? 0 : filtered.length - 1);
        break;
      }
      case "Enter": {
        if (open && active >= 0 && filtered[active]) {
          e.preventDefault();
          choose(filtered[active]);
        }
        break;
      }
      case "Escape": {
        if (open) {
          e.preventDefault();
          setOpen(false);
          setActive(-1);
          setQuery(selected?.label ?? "");
        } else if (query) {
          e.preventDefault();
          choose(null);
        }
        break;
      }
      case "Tab": {
        if (open && active >= 0 && filtered[active]) choose(filtered[active]);
        else commitTyped();
        break;
      }
    }
  }

  const expanded = open && filtered.length > 0;
  return (
    <div className="relative">
      <input type="hidden" name={name} value={selected?.slug ?? ""} />
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={
          expanded && active >= 0 ? optionId(active) : undefined
        }
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        autoComplete="off"
        placeholder={copy.searchPlaceholder}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onClick={() => setOpen(true)}
        onBlur={() => commitTyped()}
        onKeyDown={onKeyDown}
        className={inputClass}
      />
      <ul
        id={listId}
        role="listbox"
        aria-label={copy.listLabel}
        hidden={!expanded}
        className="absolute z-20 mt-2 max-h-64 w-full overflow-auto rounded-xl border border-neutral-200 bg-neutral-0 py-1 shadow-lift"
      >
        {filtered.map((o, i) => (
          <li
            key={o.slug}
            id={optionId(i)}
            role="option"
            aria-selected={selected?.slug === o.slug}
            // mousedown fires before the input's blur, so the click wins.
            onMouseDown={(e) => {
              e.preventDefault();
              choose(o);
              inputRef.current?.focus();
            }}
            className={`cursor-pointer px-4 py-2.5 text-base text-navy-900 ${
              i === active ? "bg-orange-100" : ""
            } ${selected?.slug === o.slug ? "font-semibold" : ""}`}
          >
            {o.label}
          </li>
        ))}
      </ul>
      {open && query && filtered.length === 0 ? (
        <p role="status" className="mt-2 text-sm text-slate-500">
          {copy.noMatch}
        </p>
      ) : null}
    </div>
  );
}
