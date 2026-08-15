"use client";

/**
 * Quantization Explorer — a single reading surface, all computation client-side.
 *
 * Structure follows the editorial reference: a masthead rule, a sticky contents
 * rail on wide screens, and a single measured column of content.
 */

import { useEffect, useMemo, useState } from "react";
import { FormatCards } from "@/components/FormatCards";
import { Walkthrough } from "@/components/Walkthrough";
import {
  QuantizationPanel,
  QuantizationChart,
} from "@/components/QuantizationPanel";
import { Callout, ChipButton, Explain, SectionHeader } from "@/components/ui";
import { INT_FORMATS, formatNumber } from "@/lib/formats";
import {
  parseVector,
  quantizeVector,
  randomVector,
  PRESETS,
} from "@/lib/quantize";
import { useDebounced } from "@/hooks/useDebounced";

const EXAMPLE_NUMBERS = [
  { label: "6.75", hint: "terminates exactly in binary" },
  { label: "0.1", hint: "never terminates — the classic float surprise" },
  { label: "-3.14159", hint: "negative and non-terminating" },
  { label: "65520", hint: "near the FP16 ceiling" },
  { label: "100000", hint: "overflows FP16 to Infinity" },
  { label: "0.00001", hint: "small enough that the integers flatten it" },
];

const CONTENTS = [
  { id: "converter", label: "The converter" },
  { id: "walkthrough", label: "The working" },
  { id: "vectors", label: "Whole vectors" },
  { id: "errors", label: "Two kinds of error" },
];

export default function Page() {
  /* ---------------- Section 1 state ---------------- */
  const [rawInput, setRawInput] = useState("6.75");
  const debouncedInput = useDebounced(rawInput, 200);

  const parsed = useMemo(() => {
    const trimmed = debouncedInput.trim();
    if (trimmed === "" || trimmed === "-" || trimmed === ".") {
      return { value: null as number | null, error: "Enter a number" };
    }
    const n = Number(trimmed);
    if (Number.isNaN(n)) {
      return { value: null as number | null, error: "Not a valid number" };
    }
    return { value: n, error: null as string | null };
  }, [debouncedInput]);

  /* ---------------- Section 2 state ---------------- */
  const [vectorInput, setVectorInput] = useState(PRESETS[0].value);
  const debouncedVector = useDebounced(vectorInput, 250);

  const vector = useMemo(() => parseVector(debouncedVector), [debouncedVector]);

  const results = useMemo(
    () =>
      vector.values.length > 0
        ? INT_FORMATS.map((spec) => quantizeVector(vector.values, spec))
        : [],
    [vector.values],
  );

  /* ---------------- Reading progress ---------------- */
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const onScroll = () => {
      const max = document.body.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, window.scrollY / max) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <div className="mx-auto grid max-w-[1440px] grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)]">
      <a
        href="#converter"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-ink focus:px-3 focus:py-2 focus:text-paper"
      >
        Skip to content
      </a>

      {/* ======================= CONTENTS RAIL ======================= */}
      <aside className="hidden border-r-hair border-rule px-6 py-8 lg:block">
        <div className="sticky top-8 flex flex-col gap-[18px]">
          <div>
            <div className="font-accent text-[22px] italic leading-none tracking-[-0.01em] text-accent">
              Quantization Explorer
            </div>
            <div className="eyebrow mt-2">A reader on numeric storage</div>
          </div>

          {/* Reading progress — the reference's thin rule with a filled span. */}
          <div className="mt-1 flex flex-col gap-1.5">
            <div className="relative h-[2px] w-full bg-rule">
              <div
                className="absolute inset-y-0 left-0 bg-accent transition-[width] duration-150"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
            <div className="eyebrow tracking-normal">
              {Math.round(progress * 100)}% read
            </div>
          </div>

          <nav aria-label="Contents" className="mt-4">
            <h2 className="eyebrow mb-1">In this issue</h2>
            <ul className="m-0 list-none p-0">
              {CONTENTS.map((c) => (
                <li key={c.id} className="rule-top">
                  <a
                    href={`#${c.id}`}
                    className="block py-1.5 font-display text-[15px] text-ink-2 transition-colors hover:text-accent"
                  >
                    {c.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

        </div>
      </aside>

      {/* ======================= MAIN COLUMN ======================= */}
      <main className="min-w-0 px-4 py-8 sm:px-8 lg:px-14 lg:py-10">
        {/* Masthead */}
        <div className="mb-9 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-b-hair border-rule pb-6">
          <span className="eyebrow">Quantization Explorer · No. 01</span>
          <span className="eyebrow">John Paul Curada</span>
        </div>

        {/* Header */}
        <header className="mb-12 max-w-column">
          <p className="font-accent text-[16px] italic text-accent">
            An interactive essay
          </p>
          <h1 className="mt-3 font-display text-[42px] font-medium leading-[1.05] tracking-[-0.015em] text-ink sm:text-[52px]">
            What a number costs
            <br />
            to remember
          </h1>
          {/* The lead runs at 18px, so it earns a slightly wider measure than
              the 15px body copy while staying inside ~70 characters. */}
          <p className="prose-column mt-5 max-w-[660px] text-[18px]">
            <span className="float-left mr-2 mt-1 font-display text-[52px] leading-[0.78] text-accent">
              Q
            </span>
            uantization means storing numbers with fewer bits. Fewer bits means
            less memory and faster arithmetic — a model held in INT8 is a quarter
            the size of the same model in FP32, and it computes faster because
            more values fit in cache and in every vector instruction. The cost is
            accuracy: with fewer bits most numbers can no longer be written
            exactly, so each one snaps to the nearest value that can be. What
            follows shows exactly which bits are involved, exactly what is lost,
            and where the loss comes from.
          </p>

          <dl className="mt-7 grid gap-px border-hair border-rule bg-rule sm:grid-cols-3">
            <div className="bg-leaf p-3.5">
              <dt className="eyebrow text-sign-fg">Sign · one bit</dt>
              <dd className="prose-column mt-1.5 text-[14px]">
                Positive or negative. Nothing more.
              </dd>
            </div>
            <div className="bg-leaf p-3.5">
              <dt className="eyebrow text-expo-fg">Exponent · range</dt>
              <dd className="prose-column mt-1.5 text-[14px]">
                How large or small a value may grow before it overflows.
              </dd>
            </div>
            <div className="bg-leaf p-3.5">
              <dt className="eyebrow text-mant-fg">Mantissa · precision</dt>
              <dd className="prose-column mt-1.5 text-[14px]">
                How finely spaced the representable values are.
              </dd>
            </div>
          </dl>
        </header>

        {/* ======================= SECTION 1 ======================= */}
        <section id="converter" className="mb-14 scroll-mt-8">
          <SectionHeader eyebrow="Section one · The converter" title="One number, seven formats">
            Type any decimal number and watch it land in seven different formats
            at once — the same value, the same bits, seven different amounts of
            storage, and seven different answers.
          </SectionHeader>

          {/* Input */}
          <div className="mb-8 max-w-column">
            <label htmlFor="number-input" className="eyebrow mb-2 block">
              Your number
            </label>
            <input
              id="number-input"
              type="text"
              inputMode="decimal"
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              placeholder="6.75"
              aria-invalid={parsed.error !== null}
              aria-describedby={parsed.error ? "number-error" : undefined}
              className={`w-full border-hair bg-transparent px-0 py-2 font-display text-[38px] text-ink placeholder:text-rule focus:outline-none ${
                parsed.error
                  ? "border-b-2 border-b-lossy"
                  : "border-b-2 border-b-ink focus:border-b-accent"
              }`}
            />
            {parsed.error && (
              <p id="number-error" role="alert" className="mt-2 font-sans text-[13px] text-lossy">
                {parsed.error}
              </p>
            )}

            <div className="mt-4">
              <div className="eyebrow mb-2">Try these</div>
              <div className="flex flex-wrap gap-1.5">
                {EXAMPLE_NUMBERS.map((ex) => (
                  <ChipButton
                    key={ex.label}
                    mono
                    active={rawInput === ex.label}
                    onClick={() => setRawInput(ex.label)}
                    title={ex.hint}
                  >
                    {ex.label}
                  </ChipButton>
                ))}
              </div>
            </div>
          </div>

          {parsed.value !== null ? (
            <>
              <FormatCards input={parsed.value} />

              {/* ================= SECTION 1B ================= */}
              <div id="walkthrough" className="mt-14 scroll-mt-8">
                <SectionHeader
                  eyebrow="Section one · b · The working"
                  title="Every step, shown"
                >
                  The specimens above give the answer. This gives the working —
                  every multiplication, every shift, every bit — regenerated live
                  for whatever number you type.
                </SectionHeader>
                <Walkthrough input={parsed.value} />
              </div>
            </>
          ) : (
            <div className="max-w-column">
              <Callout>Enter a valid number above to see the conversions.</Callout>
            </div>
          )}
        </section>

        {/* ======================= SECTION 2 ======================= */}
        <section id="vectors" className="mb-14 scroll-mt-8">
          <SectionHeader
            eyebrow="Section two · Whole vectors"
            title="Quantizing more than one number"
          >
            Real quantization never works one number at a time. It works on whole
            tensors, and must choose a single scale factor to serve every value
            at once. What follows uses the absmax, or symmetric, method — the
            standard starting point.
          </SectionHeader>

          {/* Vector input */}
          <div className="mb-8 max-w-column">
            <label htmlFor="vector-input" className="eyebrow mb-2 block">
              Your vector · comma separated, read as FP32
            </label>
            <textarea
              id="vector-input"
              value={vectorInput}
              onChange={(e) => setVectorInput(e.target.value)}
              rows={2}
              placeholder="5.2, -3.1, 0.8, 10.4, -7.6, 0.05"
              className="w-full resize-y border-hair border-rule bg-leaf px-3 py-2.5 font-mono text-[13px] text-ink focus:border-accent focus:outline-none"
            />

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setVectorInput(randomVector(8))}
                className="border-hair border-accent bg-accent px-2.5 py-1.5 font-sans text-xs text-paper transition-opacity hover:opacity-90"
              >
                Randomize
              </button>
              <span className="eyebrow mx-1">or</span>
              {PRESETS.map((p) => (
                <ChipButton
                  key={p.label}
                  active={vectorInput === p.value}
                  onClick={() => setVectorInput(p.value)}
                  title={p.description}
                >
                  {p.label}
                </ChipButton>
              ))}
            </div>

            {vector.invalidTokens.length > 0 && (
              <p role="status" className="mt-2 font-sans text-[12px] text-expo-fg">
                Ignored {vector.invalidTokens.length} unreadable token
                {vector.invalidTokens.length === 1 ? "" : "s"}:{" "}
                <span className="font-mono">
                  {vector.invalidTokens.slice(0, 5).join(", ")}
                </span>
              </p>
            )}
            {vector.values.length > 0 && (
              <p className="eyebrow mt-2.5">
                {vector.values.length} values · {vector.values.length * 4} bytes
                as FP32
              </p>
            )}
          </div>

          {vector.values.length === 0 ? (
            <div className="max-w-column">
              <Callout>Enter at least one number to quantize.</Callout>
            </div>
          ) : (
            <div className="space-y-8">
              <QuantizationChart values={vector.values} results={results} />
              {INT_FORMATS.map((spec) => (
                <QuantizationPanel
                  key={spec.id}
                  values={vector.values}
                  spec={spec}
                />
              ))}
            </div>
          )}
        </section>

        {/* ======================= CLOSING ======================= */}
        <section id="errors" className="mb-14 scroll-mt-8">
          <SectionHeader
            eyebrow="In closing"
            title="Two kinds of error, often confused"
          />

          <div className="grid max-w-column gap-8 sm:grid-cols-2">
            <div>
              <h3 className="font-display text-[19px] font-medium text-ink">
                Representation error
              </h3>
              <p className="prose-column mt-2 text-[15px]">
                Seen in section one. It arises because a decimal fraction may
                have no finite binary form — 0.1 stored as FP32 is really
                0.100000001490116…, however careful you are. It appears the
                instant the number is stored and has nothing to do with
                quantization. It is the price of base-two storage itself.
              </p>
            </div>
            <div>
              <h3 className="font-display text-[19px] font-medium text-ink">
                Quantization error
              </h3>
              <p className="prose-column mt-2 text-[15px]">
                Seen in section two. It arises from deliberately mapping a
                continuous range onto a handful of integer levels. It is a design
                decision, and its size follows directly from how many levels you
                keep — which is why INT2, holding four, fares so much worse than
                INT8, holding two hundred and fifty-six.
              </p>
            </div>
          </div>

          <p className="prose-column mt-7 max-w-column border-t-hair border-rule pt-4 text-[15px] text-muted">
            <em className="text-ink-2">
              Why fewer bits always means more error:
            </em>{" "}
            n bits encode at most 2ⁿ distinct values, and the real numbers are
            infinite. Cutting from eight bits to four does not shrink the range
            that must be covered; it removes levels within that range, so each
            surviving level stands in for a wider band of real values. Halve the
            level count and you roughly double the average error.
          </p>
        </section>

        <footer className="border-t-hair border-rule pt-5">
          <p className="font-sans text-[11px] leading-relaxed text-muted">
            John Paul Curada 
          </p>
        </footer>
      </main>
    </div>
  );
}
