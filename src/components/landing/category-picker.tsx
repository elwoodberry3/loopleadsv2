"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";
import { inputClass } from "@/components/ui/field";

/** A Google Business Profile category (LL-CR-2026-1226-001). */
export type CategoryOption = { id: string; name: string };

export type CategoryPickerCopy = {
  searchPlaceholder: string;
  listLabel: string;
  noMatch: string;
};

const subscribe = () => () => {};

/** Case- and accent-insensitive match key. */
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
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
  /** The current choice, shown again after an error or on Back. */
  defaultValue?: CategoryOption | null;
  /** What was typed when there is no choice yet (no-JavaScript error round trip). */
  defaultText?: string;
  describedBy?: string;
  invalid?: boolean;
  /** Search endpoint (API routes are not language-prefixed). */
  searchUrl?: string;
  copy: CategoryPickerCopy;
};

/**
 * Business type picker over Google's ~4,000 categories. Without JavaScript it is a text
 * box and the server matches the typed name (suggesting close names if it can't). With
 * JavaScript it is an ARIA 1.2 combobox that searches as you type, matching anywhere in a
 * name, and posts the chosen category id through a hidden input.
 */
export function CategoryPicker(props: Props) {
  const hydrated = useHydrated();
  if (!hydrated) {
    return (
      <input
        id={props.id}
        name={props.name}
        type="text"
        autoComplete="off"
        defaultValue={props.defaultValue?.name ?? props.defaultText ?? ""}
        placeholder={props.copy.searchPlaceholder}
        aria-describedby={props.describedBy}
        aria-invalid={props.invalid || undefined}
        className={inputClass}
      />
    );
  }
  return <Combobox {...props} />;
}

function Combobox({
  id,
  name,
  defaultValue,
  defaultText,
  describedBy,
  invalid,
  searchUrl = "/api/categories",
  copy,
}: Props) {
  const listId = useId();
  const [selected, setSelected] = useState<CategoryOption | null>(
    defaultValue ?? null,
  );
  const [query, setQuery] = useState(defaultValue?.name ?? defaultText ?? "");
  const [results, setResults] = useState<CategoryOption[]>([]);
  const [searched, setSearched] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  // Search as the visitor types (debounced); the newest request wins.
  useEffect(() => {
    const q = query.trim();
    if (!open || !q || (selected && fold(q) === fold(selected.name))) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`${searchUrl}?q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : { results: [] }))
        .then((body: { results?: CategoryOption[] }) => {
          setResults(Array.isArray(body.results) ? body.results : []);
          setSearched(q);
          setActive(-1);
        })
        .catch(() => undefined);
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, open, searchUrl, selected]);

  const optionId = (i: number) => `${listId}-opt-${i}`;
  const visible = open && query.trim() && searched ? results : [];

  function choose(option: CategoryOption | null) {
    setSelected(option);
    setQuery(option?.name ?? "");
    setOpen(false);
    setActive(-1);
  }

  function commitTyped() {
    const q = fold(query);
    if (!q) return choose(null);
    if (selected && fold(selected.name) === q) return setOpen(false);
    const exact = results.find((o) => fold(o.name) === q);
    if (exact) return choose(exact);
    // Keep the typed words; the server matches them or suggests close names.
    setSelected(null);
    setOpen(false);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    switch (e.key) {
      case "ArrowDown": {
        e.preventDefault();
        if (!open) setOpen(true);
        setActive((i) =>
          visible.length ? Math.min(i + 1, visible.length - 1) : -1,
        );
        break;
      }
      case "ArrowUp": {
        e.preventDefault();
        if (!open) setOpen(true);
        setActive((i) => (visible.length ? Math.max(i - 1, 0) : -1));
        break;
      }
      case "Home":
      case "End": {
        if (!open || !visible.length) break;
        e.preventDefault();
        setActive(e.key === "Home" ? 0 : visible.length - 1);
        break;
      }
      case "Enter": {
        if (open && active >= 0 && visible[active]) {
          e.preventDefault();
          choose(visible[active]);
        }
        break;
      }
      case "Escape": {
        if (open) {
          e.preventDefault();
          setOpen(false);
          setActive(-1);
        } else if (query) {
          e.preventDefault();
          choose(null);
        }
        break;
      }
      case "Tab": {
        if (open && active >= 0 && visible[active]) choose(visible[active]);
        else commitTyped();
        break;
      }
    }
  }

  const expanded = visible.length > 0;
  return (
    <div className="relative">
      <input type="hidden" name={name} value={selected?.id ?? query.trim()} />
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
          setSelected(null);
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
        {visible.map((o, i) => (
          <li
            key={o.id}
            id={optionId(i)}
            role="option"
            aria-selected={selected?.id === o.id}
            // mousedown fires before the input's blur, so the click wins.
            onMouseDown={(e) => {
              e.preventDefault();
              choose(o);
              inputRef.current?.focus();
            }}
            className={`cursor-pointer px-4 py-2.5 text-base text-navy-900 ${
              i === active ? "bg-orange-100" : ""
            } ${selected?.id === o.id ? "font-semibold" : ""}`}
          >
            {o.name}
          </li>
        ))}
      </ul>
      {open && query.trim() && searched && results.length === 0 ? (
        <p role="status" className="mt-2 text-sm text-slate-500">
          {copy.noMatch}
        </p>
      ) : null}
    </div>
  );
}
