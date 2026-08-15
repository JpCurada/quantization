/**
 * walkthrough.ts — generates the step-by-step conversion narrative.
 *
 * Everything here is derived from the user's actual input at render time. The
 * steps are produced as structured data (not strings of HTML) so the UI can
 * apply the sign/exponent/mantissa color language consistently.
 *
 * The arithmetic shown to the student is done with exact integer/BigInt math
 * where possible, so the displayed long division and repeated multiplication
 * are genuinely the operations being described — not a decorative retelling of
 * what the FPU did.
 */

import {
  FloatFormatSpec,
  FloatEncoding,
  encodeFloat,
  decodeFloatBits,
  formatNumber,
  roundHalfToEven,
  toBinary,
} from "./formats";

/** One line of the "multiply the fraction by 2" table. */
export interface FractionStep {
  /** The fraction at the start of this line. */
  input: string;
  /** input * 2, before the whole digit is stripped. */
  product: string;
  /** The bit read off (0 or 1). */
  bit: "0" | "1";
  /** Fraction carried to the next line. */
  remainder: string;
}

export interface WholePartInfo {
  value: number;
  bits: string;
  /** e.g. ["4", "2"] for 6 -> shown as 4 + 2 = 6. */
  placeValues: string[];
  /** Rendered addition, e.g. "4 + 2 = 6". */
  placeValueSum: string;
}

export interface FractionInfo {
  /** The original fractional part as a decimal string. */
  decimal: string;
  steps: FractionStep[];
  bits: string;
  /** True when the expansion hit zero and stopped naturally. */
  terminates: boolean;
  /** True when we cut the display off at the iteration limit. */
  truncated: boolean;
}

export type StepKind =
  | "sign"
  | "binary"
  | "normalize"
  | "bias"
  | "assemble";

export interface WalkthroughStep {
  kind: StepKind;
  number: number;
  title: string;
  /** Short question/prompt shown under the title. */
  prompt: string;
}

export interface ForwardWalkthrough {
  input: number;
  spec: FloatFormatSpec;
  encoding: FloatEncoding;
  /** Set for zero / Infinity / NaN, where the normal narrative does not apply. */
  specialCase: string | null;

  // Step 1
  isNegative: boolean;
  signBit: "0" | "1";

  // Step 2
  whole: WholePartInfo;
  fraction: FractionInfo | null;
  binaryCombined: string;

  // Step 3
  /** Exponent (power of two) after normalizing to 1.xxx form. */
  power: number;
  /** How far, and which way, the binary point moved. */
  shiftDescription: string;
  normalizedMantissa: string;
  normalizedDisplay: string;
  isSubnormalResult: boolean;

  // Step 4
  bias: number;
  storedExponent: number;
  storedExponentBits: string;
  exponentOverflowed: boolean;

  // Step 5
  mantissaStored: string;
  /** True when the mantissa had to be rounded to fit the field. */
  mantissaRounded: boolean;
  roundingNote: string | null;
  finalBits: string;
}

const MAX_FRACTION_STEPS = 12;

/**
 * Convert the integer part to binary and describe it as a sum of place values.
 * e.g. 6 -> bits "110", placeValueSum "4 + 2 = 6"
 */
function describeWholePart(whole: number): WholePartInfo {
  if (whole === 0) {
    return { value: 0, bits: "0", placeValues: [], placeValueSum: "0" };
  }
  const bits = whole.toString(2);
  const placeValues: string[] = [];
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] === "1") {
      // Position from the right determines the power of two.
      placeValues.push(String(2 ** (bits.length - 1 - i)));
    }
  }
  const placeValueSum =
    placeValues.length > 1
      ? `${placeValues.join(" + ")} = ${whole}`
      : `${whole}`;
  return { value: whole, bits, placeValues, placeValueSum };
}

/**
 * Repeated multiplication by 2 to expand the fractional part in binary.
 *
 * Done in exact decimal arithmetic via BigInt rather than floating point: the
 * fraction is held as numerator/denominator where the denominator is a power of
 * 10. Multiplying by 2 is then an exact integer operation, so the displayed
 * lines are exactly right even for values like 0.1 that have no finite binary
 * form. (Doing this with JS numbers would accumulate its own error and the
 * table would drift.)
 */
function describeFraction(fractionDecimal: string): FractionInfo {
  // fractionDecimal looks like "0.75" or "0.1".
  const digits = fractionDecimal.split(".")[1] ?? "";
  let numerator = digits.length ? BigInt(digits) : 0n;
  const denominator = 10n ** BigInt(digits.length || 1);

  const steps: FractionStep[] = [];
  let bits = "";
  let terminates = false;

  const asDecimal = (num: bigint): string => {
    if (num === 0n) return "0.0";
    const s = num.toString().padStart(digits.length || 1, "0");
    const intPart = s.slice(0, s.length - (digits.length || 1)) || "0";
    const fracPart = s.slice(s.length - (digits.length || 1));
    // Trim trailing zeros but keep at least one digit.
    const trimmed = fracPart.replace(/0+$/, "") || "0";
    return `${intPart}.${trimmed}`;
  };

  for (let i = 0; i < MAX_FRACTION_STEPS; i++) {
    if (numerator === 0n) {
      terminates = true;
      break;
    }
    const inputStr = asDecimal(numerator);
    const doubled = numerator * 2n;
    const productStr = asDecimal(doubled);
    // The whole digit of the product is the next bit.
    const bit = doubled >= denominator ? "1" : "0";
    const remainder = doubled >= denominator ? doubled - denominator : doubled;

    steps.push({
      input: inputStr,
      product: productStr,
      bit,
      remainder: asDecimal(remainder),
    });
    bits += bit;
    numerator = remainder;
  }

  if (numerator === 0n) terminates = true;

  return {
    decimal: fractionDecimal,
    steps,
    bits,
    terminates,
    truncated: !terminates,
  };
}

/**
 * Produce the exact binary expansion of |value| with enough fractional bits to
 * determine the stored mantissa. Uses the *encoded* result to stay consistent
 * with what the hardware actually stored.
 */
function normalizedFromEncoding(
  encoding: FloatEncoding,
  spec: FloatFormatSpec,
): { power: number; mantissaBits: string; subnormal: boolean } {
  const subnormal = encoding.exponentField === 0 && !encoding.isZero;
  if (subnormal) {
    // Subnormal values are 0.mantissa x 2^(1-bias) — there is no leading 1 to
    // normalize against, so report the fixed exponent.
    return {
      power: 1 - spec.bias,
      mantissaBits: encoding.mantissaBits,
      subnormal: true,
    };
  }
  return {
    power: encoding.exponentField - spec.bias,
    mantissaBits: encoding.mantissaBits,
    subnormal: false,
  };
}

/**
 * Build the full forward walkthrough for `value` in `spec`.
 */
export function buildForwardWalkthrough(
  value: number,
  spec: FloatFormatSpec,
): ForwardWalkthrough {
  const encoding = encodeFloat(value, spec);
  const isNegative = value < 0 || Object.is(value, -0);
  const signBit: "0" | "1" = isNegative ? "1" : "0";

  const base = {
    input: value,
    spec,
    encoding,
    isNegative,
    signBit,
    bias: spec.bias,
  };

  // ---- Special cases get their own short narrative -------------------
  if (Number.isNaN(value)) {
    return {
      ...base,
      specialCase:
        "NaN (Not a Number) is encoded with every exponent bit set to 1 and a non-zero mantissa. There is no sign/exponent/mantissa arithmetic to walk through.",
      whole: describeWholePart(0),
      fraction: null,
      binaryCombined: "—",
      power: 0,
      shiftDescription: "—",
      normalizedMantissa: encoding.mantissaBits,
      normalizedDisplay: "—",
      isSubnormalResult: false,
      storedExponent: encoding.exponentField,
      storedExponentBits: encoding.exponentBits,
      exponentOverflowed: false,
      mantissaStored: encoding.mantissaBits,
      mantissaRounded: false,
      roundingNote: null,
      finalBits: encoding.bits,
    };
  }

  if (!Number.isFinite(value)) {
    return {
      ...base,
      specialCase: `Infinity is encoded with every exponent bit set to 1 and a mantissa of all zeros. The sign bit still records the direction (${signBit === "1" ? "negative" : "positive"}).`,
      whole: describeWholePart(0),
      fraction: null,
      binaryCombined: "—",
      power: 0,
      shiftDescription: "—",
      normalizedMantissa: encoding.mantissaBits,
      normalizedDisplay: "—",
      isSubnormalResult: false,
      storedExponent: encoding.exponentField,
      storedExponentBits: encoding.exponentBits,
      exponentOverflowed: false,
      mantissaStored: encoding.mantissaBits,
      mantissaRounded: false,
      roundingNote: null,
      finalBits: encoding.bits,
    };
  }

  if (value === 0) {
    return {
      ...base,
      specialCase:
        "Zero is a special pattern: every exponent bit and every mantissa bit is 0. (The sign bit can still be 1, which gives negative zero.)",
      whole: describeWholePart(0),
      fraction: null,
      binaryCombined: "0",
      power: 0,
      shiftDescription: "Zero cannot be normalized — there is no leading 1 to shift to.",
      normalizedMantissa: encoding.mantissaBits,
      normalizedDisplay: "0",
      isSubnormalResult: false,
      storedExponent: 0,
      storedExponentBits: encoding.exponentBits,
      exponentOverflowed: false,
      mantissaStored: encoding.mantissaBits,
      mantissaRounded: false,
      roundingNote: null,
      finalBits: encoding.bits,
    };
  }

  // ---- Step 2: decimal -> binary -------------------------------------
  const magnitude = Math.abs(value);
  const wholeNumber = Math.floor(magnitude);
  const whole = describeWholePart(wholeNumber);

  // Get the fractional part as an exact decimal string. Using the value's own
  // decimal representation keeps the displayed arithmetic matching what the
  // user typed.
  const magnitudeStr = decimalString(magnitude);
  const fractionPart = magnitudeStr.includes(".")
    ? "0." + magnitudeStr.split(".")[1]
    : null;
  const fraction = fractionPart ? describeFraction(fractionPart) : null;

  const binaryCombined =
    whole.bits + (fraction && fraction.bits ? "." + fraction.bits : "");

  // ---- Step 3: normalize ---------------------------------------------
  const { power, mantissaBits, subnormal } = normalizedFromEncoding(
    encoding,
    spec,
  );

  let shiftDescription: string;
  if (subnormal) {
    shiftDescription = `This value is smaller than the smallest normal number for ${spec.label} (${formatNumber(spec.minNormal)}). It is stored as a subnormal: the exponent field is all zeros and the leading digit is 0 instead of 1, so precision is gradually lost rather than the value snapping straight to zero.`;
  } else if (power > 0) {
    shiftDescription = `Move the binary point ${power} place${power === 1 ? "" : "s"} to the left → exponent = 2^${power}.`;
  } else if (power < 0) {
    shiftDescription = `Move the binary point ${-power} place${power === -1 ? "" : "s"} to the right → exponent = 2^${power}.`;
  } else {
    shiftDescription = `The binary point is already in the right place (the value is between 1 and 2) → exponent = 2^0.`;
  }

  const normalizedDisplay = subnormal
    ? `0.${mantissaBits} × 2^${power}`
    : `1.${mantissaBits} × 2^${power}`;

  // ---- Step 4: bias ---------------------------------------------------
  const storedExponent = encoding.exponentField;
  const storedExponentBits = encoding.exponentBits;

  // ---- Step 5: rounding note ------------------------------------------
  // The mantissa was rounded if the exact expansion did not fit the field.
  const exactMantissa = exactMantissaBits(magnitude, spec, power, subnormal);
  const mantissaRounded =
    exactMantissa !== null && exactMantissa.slice(0, spec.mantissaBits) !== mantissaBits
      ? true
      : exactMantissa !== null && exactMantissa.length > spec.mantissaBits;

  let roundingNote: string | null = null;
  if (encoding.error !== 0 && Number.isFinite(encoding.error)) {
    roundingNote = `The exact binary expansion does not fit in ${spec.mantissaBits} mantissa bits, so it was rounded to the nearest representable value (ties go to the even mantissa). This is where the ${formatNumber(Math.abs(encoding.error))} of representation error comes from.`;
  }

  return {
    ...base,
    specialCase: null,
    whole,
    fraction,
    binaryCombined,
    power,
    shiftDescription,
    normalizedMantissa: mantissaBits,
    normalizedDisplay,
    isSubnormalResult: subnormal,
    storedExponent,
    storedExponentBits,
    exponentOverflowed: encoding.overflowed,
    mantissaStored: mantissaBits,
    mantissaRounded,
    roundingNote,
    finalBits: encoding.bits,
  };
}

/**
 * The exact binary expansion of the mantissa (before truncation), used only to
 * decide whether rounding occurred. Returns null when the expansion is longer
 * than we care to compute.
 */
function exactMantissaBits(
  magnitude: number,
  spec: FloatFormatSpec,
  power: number,
  subnormal: boolean,
): string | null {
  // Scale so the mantissa becomes an integer part we can read bit by bit.
  const scaleExp = subnormal ? 1 - spec.bias : power;
  let m = magnitude / 2 ** scaleExp; // in [1,2) for normals
  if (!subnormal) m -= 1; // strip implicit leading 1
  let bits = "";
  for (let i = 0; i < spec.mantissaBits + 4; i++) {
    m *= 2;
    if (m >= 1) {
      bits += "1";
      m -= 1;
    } else {
      bits += "0";
    }
    if (m === 0) break;
  }
  return bits;
}

/**
 * Render a number as a plain decimal string without exponent notation, so the
 * fraction expansion can read its digits. Falls back to toFixed for very small
 * magnitudes where toString() switches to scientific notation.
 */
function decimalString(value: number): string {
  const s = String(value);
  if (!s.includes("e") && !s.includes("E")) return s;
  // Expand scientific notation to positional form.
  const fixed = value.toFixed(20).replace(/0+$/, "");
  return fixed.endsWith(".") ? fixed.slice(0, -1) : fixed;
}

/* ------------------------------------------------------------------ */
/* Reverse walkthrough                                                 */
/* ------------------------------------------------------------------ */

export interface ReverseStep {
  number: number;
  title: string;
  detail: string;
  /** Optional monospace block. */
  code?: string;
}

export interface ReverseWalkthrough {
  spec: FloatFormatSpec;
  bits: string;
  signBit: string;
  exponentBits: string;
  mantissaBits: string;
  signValue: number;
  exponentField: number;
  unbiased: number;
  mantissaFraction: number;
  mantissaSum: string[];
  reconstructed: number;
  finalValue: number;
  isSubnormal: boolean;
  isSpecial: boolean;
  steps: ReverseStep[];
}

/**
 * Decode the assembled bits back to a decimal value, narrating each stage.
 * Mirrors the forward walkthrough so students see both directions.
 */
export function buildReverseWalkthrough(
  bits: string,
  spec: FloatFormatSpec,
): ReverseWalkthrough {
  const signBit = bits[0];
  const exponentBits = bits.slice(1, 1 + spec.exponentBits);
  const mantissaBits = bits.slice(1 + spec.exponentBits);
  const exponentField = parseInt(exponentBits, 2);
  const expAllOnes = (1 << spec.exponentBits) - 1;
  const signValue = signBit === "1" ? -1 : 1;

  const mantissaInt = BigInt("0b" + mantissaBits);
  const mantissaFraction = Number(mantissaInt) / 2 ** spec.mantissaBits;
  const isSubnormal = exponentField === 0 && mantissaInt !== 0n;
  const isSpecial = exponentField === expAllOnes;

  // Show the mantissa as a sum of negative powers of two, e.g. 2^-1 + 2^-2.
  const mantissaSum: string[] = [];
  for (let i = 0; i < mantissaBits.length; i++) {
    if (mantissaBits[i] === "1") mantissaSum.push(`2^-${i + 1}`);
  }

  const unbiased = isSubnormal ? 1 - spec.bias : exponentField - spec.bias;
  const leading = isSubnormal ? 0 : 1;
  const reconstructed = leading + mantissaFraction;
  const finalValue = decodeFloatBits(bits, spec);

  const steps: ReverseStep[] = [];

  steps.push({
    number: 1,
    title: "Split the bit string into its three fields",
    detail: `The layout is fixed: 1 sign bit, then ${spec.exponentBits} exponent bits, then ${spec.mantissaBits} mantissa bits.`,
    code: `sign     = ${signBit}\nexponent = ${exponentBits}\nmantissa = ${mantissaBits}`,
  });

  if (isSpecial) {
    steps.push({
      number: 2,
      title: "Recognize the special pattern",
      detail:
        mantissaInt === 0n
          ? `An all-ones exponent with a zero mantissa means ${signValue < 0 ? "−" : "+"}Infinity.`
          : "An all-ones exponent with a non-zero mantissa means NaN.",
    });
    return {
      spec, bits, signBit, exponentBits, mantissaBits, signValue,
      exponentField, unbiased, mantissaFraction, mantissaSum,
      reconstructed: NaN, finalValue, isSubnormal: false, isSpecial: true, steps,
    };
  }

  steps.push({
    number: 2,
    title: "Undo the exponent bias",
    detail: isSubnormal
      ? `The exponent field is all zeros, which flags a subnormal number. For subnormals the exponent is fixed at 1 − bias, and the implicit leading digit is 0 instead of 1.`
      : `Read the exponent field as a plain unsigned integer, then subtract the bias to recover the real power of two.`,
    code: isSubnormal
      ? `exponent field = 0 (subnormal)\npower = 1 − ${spec.bias} = ${unbiased}`
      : `${exponentBits} = ${exponentField}\npower = ${exponentField} − ${spec.bias} = ${unbiased}`,
  });

  steps.push({
    number: 3,
    title: `Rebuild the significand as ${leading}.mantissa`,
    detail: isSubnormal
      ? `Prepend the implicit 0. Each mantissa bit contributes a negative power of two.`
      : `Prepend the implicit leading 1 — it was never stored, because a normalized binary number always starts with 1. Each mantissa bit contributes a negative power of two.`,
    code:
      mantissaSum.length > 0
        ? `${leading}.${mantissaBits}\n= ${leading} + ${mantissaSum.join(" + ")}\n= ${formatNumber(reconstructed)}`
        : `${leading}.${mantissaBits} = ${formatNumber(reconstructed)}`,
  });

  steps.push({
    number: 4,
    title: "Multiply by the power of two",
    detail: `Scale the significand by 2 raised to the unbiased exponent.`,
    code: `${formatNumber(reconstructed)} × 2^${unbiased} = ${formatNumber(Math.abs(finalValue))}`,
  });

  steps.push({
    number: 5,
    title: "Apply the sign",
    detail: `A sign bit of ${signBit} means the value is ${signValue < 0 ? "negative" : "positive"}.`,
    code: `${signValue < 0 ? "−" : "+"}${formatNumber(Math.abs(finalValue))} = ${formatNumber(finalValue)}`,
  });

  return {
    spec, bits, signBit, exponentBits, mantissaBits, signValue,
    exponentField, unbiased, mantissaFraction, mantissaSum,
    reconstructed, finalValue, isSubnormal, isSpecial: false, steps,
  };
}

/** Exported for the UI's exponent arithmetic line. */
export function biasArithmetic(power: number, bias: number, spec: FloatFormatSpec) {
  const stored = power + bias;
  return {
    stored,
    expression: `${power} + ${bias} = ${stored}`,
    bits: toBinary(Math.max(0, stored), spec.exponentBits),
  };
}

export { roundHalfToEven };
