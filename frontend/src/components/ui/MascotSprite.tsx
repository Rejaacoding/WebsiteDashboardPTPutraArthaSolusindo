export type MascotFrame = "m0" | "m1" | "m2" | "m3" | "m4" | "m24";

const FRAME_POSITIONS: Record<MascotFrame, string> = {
  m0: "0% 0",
  m1: "16.667% 0",
  m2: "33.333% 0",
  m3: "50% 0",
  m4: "66.667% 0",
  m24: "100% 0",
};

const SIZE_CLASSES: Record<"sm" | "md" | "lg" | "xl", string> = {
  sm: "h-14 w-14",
  md: "h-20 w-20",
  lg: "h-[104px] w-[104px]",
  xl: "h-[170px] w-[170px]",
};

export function MascotSprite({
  frame,
  size = "lg",
  animate = true,
  className = "",
}: {
  frame: MascotFrame;
  size?: "sm" | "md" | "lg" | "xl";
  animate?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 bg-no-repeat ${animate ? "pas-bob" : ""} ${SIZE_CLASSES[size]} ${className}`.trim()}
      style={{
        backgroundImage: "url('/brand/mascot-sprite-v4.webp')",
        backgroundSize: "700% 100%",
        backgroundPosition: FRAME_POSITIONS[frame],
      }}
    />
  );
}
