import { ImageResponse } from "next/og"

export const ogSize = { width: 1200, height: 630 }

/** The shared social card: white, a blueprint grid, the title and one accent line. */
export function ogImage({ kicker, title }: { kicker: string; title: string }) {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 80,
        background: "#ffffff",
        backgroundImage:
          "linear-gradient(to right, #ececf0 1px, transparent 1px), linear-gradient(to bottom, #ececf0 1px, transparent 1px)",
        backgroundSize: "56px 56px",
        color: "#0c0c10",
        fontFamily: "sans-serif",
      }}
    >
      <div
        style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 32, fontWeight: 600 }}
      >
        <div style={{ width: 44, height: 44, borderRadius: 11, background: "#0c0c10" }} />
        use-stellar
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div style={{ fontSize: 28, color: "#2a46e0" }}>{kicker}</div>
        <div
          style={{
            fontSize: 76,
            fontWeight: 600,
            letterSpacing: -3,
            lineHeight: 1.05,
            maxWidth: 980,
          }}
        >
          {title}
        </div>
      </div>
    </div>,
    ogSize
  )
}
