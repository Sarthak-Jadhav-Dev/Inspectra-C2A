"use client";

import { LaserVariants } from "@/shaders/laser/LaserVariants";

export function AuthLaserBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden mix-blend-multiply opacity-45"
    >
      <LaserVariants
        variant="halftone-relay"
        speed={2.78}
        size={1.67}
        length={1.62}
        density={2.5}
        opacity={1.0}
        hue={180}
        saturation={1.43}
        brightness={1.36}
        className="h-full w-full"
        style={{
          background: "#000000",
          filter: "invert(1) hue-rotate(180deg) contrast(1.08)",
        }}
      />
    </div>
  );
}

export default AuthLaserBackground;
