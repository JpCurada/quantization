import type { Config } from "tailwindcss";

/**
 * Design tokens adapted from the "essay reader" editorial reference:
 * sage-paper ground, deep green accent, hairline rules, no radii, no shadows.
 *
 * The sign / exponent / mantissa color language is defined once here and used
 * everywhere (bit strings, walkthrough steps, legends) so a reader can rely on
 * "ochre = exponent" across the entire page. These three hues are deliberately
 * desaturated to sit inside the editorial palette rather than fight it, while
 * staying distinguishable from each other and from the body ink.
 */
const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        // --- Editorial ground & ink ---
        paper: "#EAEEEB", // page background
        leaf: "#F3F6F3", // raised surface (cards)
        ink: "#0C1816", // primary text
        "ink-2": "#1A2A26", // secondary text
        muted: "#5A6A64", // meta / eyebrow text
        accent: "#0E4A3A", // deep green accent
        "accent-soft": "#E2EAE4", // accent wash
        rule: "#C8D2CC", // strong hairline
        "rule-light": "#CFD8D2", // light hairline

        // --- Field color language (bit fields) ---
        sign: {
          DEFAULT: "#8C2F39", // muted oxblood
          bg: "#F2E4E4",
          fg: "#6E252D",
        },
        expo: {
          DEFAULT: "#8A5A1A", // muted ochre
          bg: "#F4EADA",
          fg: "#6B4614",
        },
        mant: {
          DEFAULT: "#1F4E6B", // muted slate blue
          bg: "#E0EAF0",
          fg: "#173B52",
        },
        magn: {
          DEFAULT: "#4A3A6B", // muted plum (integer magnitude)
          bg: "#E8E4F0",
          fg: "#392C52",
        },

        // --- Semantic ---
        exact: "#1F5A43", // "stored exactly"
        lossy: "#8C2F39", // error present
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "serif"],
        accent: ["var(--font-accent)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "Consolas", "monospace"],
      },
      letterSpacing: {
        eyebrow: "0.22em",
        label: "0.2em",
      },
      borderWidth: {
        hair: "0.8px",
      },
      maxWidth: {
        /* The reference sets 608px of text inside a 720px frame. At 17-18px
           serif that lands around 66 characters per line — the comfortable
           long-form measure. Wider columns were measurably harder to read. */
        column: "624px",
      },
    },
  },
  plugins: [],
};

export default config;
