"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { goToSection, plainClick } from "@/lib/sections";
import { focusRing } from "./ui";

export interface NavSection {
  id: string;
  label: string;
  /** A small count after the label, e.g. the number of tasks. */
  count?: number;
}

/**
 * "On this page" for a long document: a sticky list of its sections on wide
 * screens, the one being read marked. Hidden on a phone, where the sections
 * simply follow each other. A click opens the section if it is folded, brings
 * it into view and marks it, so it does something even when the page is too
 * short to scroll.
 */
export function SectionNav({ sections, label = "On this page" }: { sections: NavSection[]; label?: string }) {
  const [active, setActive] = useState(sections[0]?.id ?? "");
  // The section a person picked stays marked until they scroll themselves: a
  // short page never scrolls it to the top, where it would count as being read.
  const picked = useRef(false);
  const arrived = useRef(false);
  const ids = sections.map((s) => s.id).join(",");

  useEffect(() => {
    const els = ids
      .split(",")
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => !!el);
    if (els.length === 0 || typeof IntersectionObserver === "undefined") return;
    const seen = new Map<string, boolean>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting);
        // The first section on screen, top to bottom, is the one being read.
        if (picked.current) return;
        const first = els.find((el) => seen.get(el.id));
        if (first) setActive(first.id);
      },
      { rootMargin: "0px 0px -60% 0px" },
    );
    els.forEach((el) => observer.observe(el));
    const release = () => {
      picked.current = false;
    };
    const moves = ["wheel", "touchmove", "keydown"] as const;
    moves.forEach((m) => window.addEventListener(m, release, { passive: true }));
    return () => {
      observer.disconnect();
      moves.forEach((m) => window.removeEventListener(m, release));
    };
  }, [ids]);

  // A link to one section (#spec): the page loads after the browser looked for it.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (arrived.current || !ids.split(",").includes(id)) return;
    arrived.current = true;
    picked.current = true;
    setActive(id);
    goToSection(id);
  }, [ids]);

  const go = (e: MouseEvent, id: string) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    picked.current = true;
    setActive(id);
    goToSection(id);
  };

  if (sections.length < 2) return null;
  return (
    <nav aria-label={label} className="hidden lg:block">
      <div className="sticky top-8">
        <p className="mb-2 text-xs font-semibold text-fg-muted">{label}</p>
        <ul className="space-y-0.5 border-l border-line">
          {sections.map((s) => {
            const on = s.id === active;
            return (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  aria-current={on ? "location" : undefined}
                  onClick={(e) => go(e, s.id)}
                  className={`-ml-px flex items-center justify-between gap-2 border-l py-1 pl-3 pr-1 text-sm transition-colors motion-reduce:transition-none ${focusRing} ${
                    on ? "border-fg text-fg" : "border-transparent text-fg-subtle hover:text-fg-secondary"
                  }`}
                >
                  <span className="truncate">{s.label}</span>
                  {s.count !== undefined && <span className="text-xs tabular-nums text-fg-muted">{s.count}</span>}
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
