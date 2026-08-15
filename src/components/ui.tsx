"use client";

/**
 * Shared UI primitives, styled to the editorial reference:
 * hairline rules, no radii, no shadows, serif display + sans meta.
 *
 * The most important piece is BitString: every place the app shows bits goes
 * through it, so the sign/exponent/mantissa colors can never drift apart.
 */

import { ReactNode, useEffect, useId, useRef, useState } from "react";
import { groupBits } from "@/lib/formats";

/* ------------------------------------------------------------------ */
/* Color language                                                      */
/* ------------------------------------------------------------------ */

export const FIELD_STYLES = {
  sign: {
    text: "text-sign-fg",
    bg: "bg-sign-bg",
    dot: "bg-sign",
    label: "Sign",
  },
  exponent: {
    text: "text-expo-fg",
    bg: "bg-expo-bg",
    dot: "bg-expo",
    label: "Exponent",
  },
  mantissa: {
    text: "text-mant-fg",
    bg: "bg-mant-bg",
    dot: "bg-mant",
    label: "Mantissa",
  },
  magnitude: {
    text: "text-magn-fg",
    bg: "bg-magn-bg",
    dot: "bg-magn",
    label: "Magnitude",
  },
} as const;

export type FieldKind = keyof typeof FIELD_STYLES;

export function FieldLegend({
  fields = ["sign", "exponent", "mantissa"],
  className = "",
}: {
  fields?: FieldKind[];
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 ${className}`}>
      {fields.map((f) => (
        <span key={f} className="eyebrow flex items-center gap-1.5">
          <span className={`h-2 w-2 ${FIELD_STYLES[f].dot}`} aria-hidden />
          {FIELD_STYLES[f].label}
        </span>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Bit rendering                                                       */
/* ------------------------------------------------------------------ */

export interface BitSegment {
  bits: string;
  kind: FieldKind;
}

/**
 * Render a bit string with per-field coloring.
 * Bits are grouped in 4s *within* each field, so field boundaries stay visible
 * even when a field's width is not a multiple of 4 (e.g. FP32's 23 mantissa
 * bits).
 *
 * Colour is never the sole carrier of meaning: each field is also separated
 * spatially and labelled via `title`, and the legend names every colour.
 */
export function BitString({
  segments,
  size = "md",
  showGrouping = true,
}: {
  segments: BitSegment[];
  size?: "sm" | "md" | "lg";
  showGrouping?: boolean;
}) {
  const sizeClass =
    size === "lg"
      ? "text-[15px] sm:text-base"
      : size === "sm"
        ? "text-[11px]"
        : "text-xs sm:text-[13px]";

  return (
    <div
      className={`bitstring flex flex-wrap items-center gap-x-2 gap-y-1 font-mono ${sizeClass}`}
    >
      {segments.map((seg, i) => {
        const style = FIELD_STYLES[seg.kind];
        if (!seg.bits) return null;
        return (
          <span
            key={i}
            className={`px-1.5 py-0.5 ${style.bg} ${style.text} font-medium tracking-[0.08em]`}
            title={`${style.label}: ${seg.bits.length} bit${
              seg.bits.length === 1 ? "" : "s"
            }`}
          >
            {showGrouping ? groupBits(seg.bits, 4) : seg.bits}
          </span>
        );
      })}
    </div>
  );
}

export function FloatBitString({
  signBit,
  exponentBits,
  mantissaBits,
  size = "md",
}: {
  signBit: string;
  exponentBits: string;
  mantissaBits: string;
  size?: "sm" | "md" | "lg";
}) {
  return (
    <BitString
      size={size}
      segments={[
        { bits: signBit, kind: "sign" },
        { bits: exponentBits, kind: "exponent" },
        { bits: mantissaBits, kind: "mantissa" },
      ]}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Explainers                                                          */
/* ------------------------------------------------------------------ */

/**
 * A marginal gloss: an inline term with a definition, in the tradition of a
 * printed footnote. Opens on hover and on focus/click so it is reachable by
 * keyboard and touch, and closes on Escape.
 */
export function Explain({
  term,
  children,
}: {
  term: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrapRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onClickAway = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClickAway);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClickAway);
    };
  }, [open]);

  return (
    <span ref={wrapRef} className="relative inline-block">
      <button
        type="button"
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={() => setOpen((v) => !v)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        className="cursor-help border-b border-dotted border-accent font-medium text-accent"
      >
        {term}
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className="absolute bottom-full left-1/2 z-30 mb-2 w-72 -translate-x-1/2 border-hair border-ink bg-ink px-3 py-2 font-sans text-xs font-normal leading-relaxed text-paper"
        >
          {children}
        </span>
      )}
    </span>
  );
}

/** A boxed aside, set like a pull-quote panel rather than an alert. */
export function Callout({
  tone = "info",
  title,
  children,
}: {
  tone?: "info" | "warn" | "insight";
  title?: string;
  children: ReactNode;
}) {
  // Tone is carried by a left rule + label, not by a saturated fill.
  const tones = {
    info: "border-l-rule",
    warn: "border-l-expo",
    insight: "border-l-accent",
  };
  const labels = { info: "Note", warn: "Careful", insight: "Why it matters" };

  return (
    <aside
      className={`border-l-2 bg-leaf/60 py-2.5 pl-3.5 pr-3 ${tones[tone]}`}
    >
      <div className="eyebrow mb-1">{title ?? labels[tone]}</div>
      <div className="font-display text-[15px] leading-[1.6] text-ink-2">
        {children}
      </div>
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

/** Section opener: rule, eyebrow, serif display heading, standfirst. */
export function SectionHeader({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="mb-7 border-t-hair border-rule pt-5">
      <div className="eyebrow mb-2.5">{eyebrow}</div>
      <h2 className="font-display text-[32px] font-medium leading-[1.1] tracking-[-0.015em] text-ink sm:text-[38px]">
        {title}
      </h2>
      {children && (
        <p className="prose-column mt-3 max-w-column text-muted">{children}</p>
      )}
    </header>
  );
}

/** Numbered step header, set as a printed numeral + serif title. */
export function StepHeader({
  number,
  title,
  accent: accentKind = "none",
}: {
  number: number;
  title: string;
  accent?: "none" | "sign" | "exponent" | "mantissa";
}) {
  const accents = {
    none: "text-muted",
    sign: "text-sign",
    exponent: "text-expo",
    mantissa: "text-mant",
  };
  return (
    <div className="mb-2.5 flex items-baseline gap-3">
      <span
        className={`font-mono text-[11px] font-semibold tabular-nums ${accents[accentKind]}`}
        aria-hidden
      >
        {String(number).padStart(2, "0")}
      </span>
      <h4 className="font-display text-[19px] font-medium leading-snug text-ink">
        {title}
      </h4>
    </div>
  );
}

/** Switch control, squared off to match the editorial vocabulary. */
export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="group flex items-center gap-2.5 font-sans text-[13px] text-ink-2"
    >
      <span
        className={`relative h-[18px] w-8 border transition-colors ${
          checked ? "border-accent bg-accent" : "border-muted bg-paper"
        }`}
      >
        <span
          className={`absolute top-[2px] h-[12px] w-[12px] transition-transform ${
            checked
              ? "translate-x-[16px] bg-paper"
              : "translate-x-[2px] bg-muted"
          }`}
        />
      </span>
      {label}
    </button>
  );
}

/** Text button used for presets and examples: rule box, no radius. */
export function ChipButton({
  active,
  onClick,
  title,
  children,
  mono = false,
}: {
  active?: boolean;
  onClick: () => void;
  title?: string;
  children: ReactNode;
  mono?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={`border-hair px-2.5 py-1.5 text-xs transition-colors ${
        mono ? "font-mono" : "font-sans"
      } ${
        active
          ? "border-accent bg-accent text-paper"
          : "border-rule bg-transparent text-ink-2 hover:border-muted hover:bg-leaf"
      }`}
    >
      {children}
    </button>
  );
}
