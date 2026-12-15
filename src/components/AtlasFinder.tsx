import { useMemo, useRef, useState } from "react";
import { BicepsFlexed, Bone, ChevronDown, ChevronRight, Search, X } from "lucide-react";
import type { AtlasPart } from "../lib/atlas";
import { anatomyLabel } from "../lib/anatomyLabels";
import { emptyFilters, filters, indexPart, matches } from "./atlasSearch";
import "./AtlasFinder.css";

type Props = {
  catalog: AtlasPart[];
  onChoose: (entry: AtlasPart) => void;
  onOpen: () => void;
};

const popular = [
  "Gluteus maximus muscle",
  "Long head of biceps femoris",
  "Patella",
  "Anterior cruciate ligament",
  "Rectus abdominis muscle",
  "Latissimus dorsi muscle",
  "Acromial part of deltoid muscle"
];

function quickPicks(catalog: AtlasPart[]) {
  return popular.flatMap((label) => {
    const pick =
      catalog.find(({ name }) => name === label + " · Right") ??
      catalog.find(({ name }) => name.split(" · ")[0] === label);
    return pick ? [pick] : [];
  });
}

const pageSize = 30;

export function AtlasFinder({ catalog, onChoose, onOpen }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [limit, setLimit] = useState(pageSize);
  const [browse, setBrowse] = useState(false);
  const picks = useMemo(() => quickPicks(catalog), [catalog]);
  const [selected, setSelected] = useState(emptyFilters);
  const isOpen = query !== null;
  const index = useMemo(() => (isOpen ? catalog.map(indexPart) : []), [catalog, isOpen]);
  const filtered = !!query?.trim() || Object.values(selected).some(Boolean);
  const suggested = !browse && !filtered && picks.length > 0;
  const results = !isOpen ? [] : suggested ? picks : matches(index, query, selected);

  function resetPage() {
    setLimit(pageSize);
    if (list.current) list.current.scrollTop = 0;
  }

  function reset() {
    setQuery("");
    setSelected(emptyFilters);
    resetPage();
  }

  function choose(part: AtlasPart) {
    dialog.current?.close();
    onChoose(part);
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        disabled={!catalog.length}
        className="atlas-trigger"
        aria-label="Find structure"
        onClick={() => {
          onOpen();
          reset();
          setBrowse(false);
          dialog.current?.showModal();
          input.current?.focus();
        }}
      >
        <Search size={16} aria-hidden="true" /> Find structure
      </button>
      <dialog
        className="atlas-finder"
        aria-label="Find structure"
        ref={dialog}
        onClose={() => setQuery(null)}
      >
        <header>
          <h2>Find structure</h2>
          <button type="button" aria-label="Close structure search" onClick={() => dialog.current?.close()}>
            <X aria-hidden="true" size={18} />
          </button>
        </header>
        <div className="atlas-search">
          <Search aria-hidden="true" size={18} />
          <input
            ref={input}
            type="text"
            role="searchbox"
            aria-label="Search by name or side"
            placeholder="Try left hamstring"
            inputMode="search"
            spellCheck={false}
            autoComplete="off"
            value={query ?? ""}
            onChange={(event) => {
              setQuery(event.target.value);
              resetPage();
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Enter" && results.length) {
                event.preventDefault();
                choose(results[0]);
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                list.current?.querySelector("button")?.focus();
              }
            }}
          />
        </div>
        <div className="atlas-filters">
          {(Object.keys(filters) as (keyof typeof filters)[]).map((key) => {
            const { label, options } = filters[key];
            return (
              <label key={key} data-active={!!selected[key]}>
                <select
                  aria-label={"Filter by " + key}
                  value={selected[key]}
                  onChange={(event) => {
                    setSelected({ ...selected, [key]: event.target.value });
                    resetPage();
                  }}
                >
                  <option value="">{label}</option>
                  {options.map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </select>
                <ChevronDown size={14} aria-hidden="true" />
              </label>
            );
          })}
        </div>
        <div className="atlas-summary">
          <span role="status">
            {suggested ? "Quick picks" : results.length + (results.length === 1 ? " match" : " matches")}
          </span>
          {filtered && (
            <button
              type="button"
              onClick={() => {
                reset();
                input.current?.focus();
              }}
            >
              Clear all
            </button>
          )}
          {suggested && (
            <button
              type="button"
              onClick={() => {
                setBrowse(true);
                input.current?.focus();
              }}
            >
              Browse all {catalog.length}
            </button>
          )}
        </div>
        <ul
          ref={list}
          className="atlas-results"
          onKeyDown={(event) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            const row = (event.target as HTMLElement).closest("li");
            const next = event.key === "ArrowUp" ? row?.previousElementSibling : row?.nextElementSibling;
            if (next) next.querySelector("button")?.focus();
            else if (event.key === "ArrowUp") input.current?.focus();
          }}
        >
          {results.slice(0, limit).map((part) => {
            const Icon = part.kind === "bones" ? Bone : BicepsFlexed;
            const label = anatomyLabel(part.name);
            const [name, side] = label.split(" · ");
            return (
              <li key={part.kind + part.name}>
                <button type="button" aria-label={label} onClick={() => choose(part)}>
                  <Icon className={part.kind} aria-hidden="true" size={18} />
                  <span>{name}</span>
                  {side && <small>{side}</small>}
                  <ChevronRight aria-hidden="true" size={15} />
                </button>
              </li>
            );
          })}
          {limit < results.length && (
            <li>
              <button type="button" className="atlas-more" onClick={() => setLimit(limit + pageSize)}>
                Show more structures
              </button>
            </li>
          )}
          {!results.length && <li className="atlas-empty">Try a shorter name or clear a filter.</li>}
        </ul>
      </dialog>
    </>
  );
}
