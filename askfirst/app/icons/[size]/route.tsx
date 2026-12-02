import { ImageResponse } from "next/og";

export const runtime = "nodejs";

function icon(size: number) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#1f5f52",
          color: "#ffffff",
          fontSize: size * 0.62,
          fontWeight: 800,
        }}
      >
        ?
      </div>
    ),
    { width: size, height: size },
  );
}

export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size } = await params;
  const n = Number(size);
  return icon([180, 192, 512].includes(n) ? n : 192);
}
