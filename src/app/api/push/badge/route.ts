import { NextResponse } from "next/server";

// Badge Android: raio branco em fundo transparente (monocromatico).
const BADGE_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAABXklEQVR42u3dgY3CQAxE0U367zk0AFKkAGt73q8AzR/buQPEWgAAAAAAPOW6rksKwr/FSRkB0avnFD4BVpD2E2ACtJ+AyD+4rCACcttvAgjIbn9LAdP+02kFEZDbfhNAQHb72wiY/BajFURAbvtNAAHZ7S8tIOWzPVYQAbntLykg7WOFVhABue03AQRkt3+ttQ7hfwjmOI6oCUgMv4SA9G+zmICN7d8uoFr7/x3+VgHCt4Jyb4D2m4AS4W8RUKn9u8M3ARVK0OnFfnN6KrQ/dgKqhG8FEZDd/jgB1cJvJeDpAa4YvhtAQO7qiRFQOXwriIDfHuDq7R89AR3CHyugS/huAAHZ7R8noFv4LQTcfQLqGL4bQEDu6hkjoHP4VhABzw5w9/a3noAJ4bcVMCV8N4CA7PaXFvDuAE8L3woiIHf1tBIwNfwWAiaH7wbg8xOQnyMs9ghqBQEAAAAAMIEXB4SMgyf8sPMAAAAASUVORK5CYII=";

export const dynamic = "force-static";

export function GET() {
  return new NextResponse(Buffer.from(BADGE_PNG_BASE64, "base64"), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=86400, immutable",
    },
  });
}
