import { parseHex, rgb, toHex } from "./color";

export type PaintArg =
  | { type: "solid"; color: string; opacity?: number }
  | {
      type: "gradient";
      kind?: "linear" | "radial" | "angular" | "diamond";
      angle?: number;
      stops: { color: string; position: number }[];
      opacity?: number;
    };

const GRADIENT_TYPES = {
  linear: "GRADIENT_LINEAR",
  radial: "GRADIENT_RADIAL",
  angular: "GRADIENT_ANGULAR",
  diamond: "GRADIENT_DIAMOND",
} as const;

/**
 * Figma gradients live in a unit square; the transform maps node space into
 * gradient space, whose x axis is the gradient direction. A rotation about the
 * square's centre (0.5, 0.5) points that axis along (cos t, sin t) with y down.
 * Angles use the CSS convention (90° = left→right, 180° = top→bottom,
 * 135° = top-left→bottom-right), so t = cssAngle − 90°. Verified in Figma.
 */
function gradientTransform(cssAngle: number): Transform {
  const t = ((cssAngle - 90) * Math.PI) / 180;
  const c = Math.cos(t);
  const s = Math.sin(t);
  return [
    [c, s, 0.5 - 0.5 * c - 0.5 * s],
    [-s, c, 0.5 + 0.5 * s - 0.5 * c],
  ];
}

export function toFigmaPaint(p: PaintArg): Paint {
  if (p.type === "solid") {
    const c = parseHex(p.color);
    return { type: "SOLID", color: rgb(c), opacity: c.a * (p.opacity ?? 1) };
  }
  return {
    type: GRADIENT_TYPES[p.kind ?? "linear"],
    gradientTransform: gradientTransform(p.angle ?? 180),
    gradientStops: p.stops.map((s) => ({ color: parseHex(s.color), position: s.position })),
    opacity: p.opacity ?? 1,
  };
}

export const toFigmaPaints = (list: PaintArg[]): Paint[] => list.map(toFigmaPaint);

const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

/** Compact, human-readable form of a paint for reading back. */
export function describePaint(p: Paint): unknown {
  const opacity = p.opacity ?? 1;
  switch (p.type) {
    case "SOLID":
      return toHex(p.color, opacity);
    case "GRADIENT_LINEAR":
    case "GRADIENT_RADIAL":
    case "GRADIENT_ANGULAR":
    case "GRADIENT_DIAMOND": {
      const [[a, b]] = p.gradientTransform;
      return {
        gradient: p.type.slice("GRADIENT_".length).toLowerCase(),
        angle: round((((Math.atan2(b, a) * 180) / Math.PI + 90) % 360 + 360) % 360, 1),
        stops: p.gradientStops.map((s) => `${toHex(s.color)} ${round(s.position * 100, 1)}%`),
        ...(opacity < 1 ? { opacity: round(opacity) } : {}),
      };
    }
    case "IMAGE":
      return { image: p.imageHash, scale: p.scaleMode };
    case "VIDEO":
      return { video: p.videoHash };
    default:
      return { type: p.type };
  }
}

export function describePaints(paints: readonly Paint[] | PluginAPI["mixed"]): unknown {
  if (typeof paints === "symbol") return "mixed";
  return paints.filter((p) => p.visible !== false).map(describePaint);
}
