import { NextRequest, NextResponse } from "next/server";
import { sanitizeHttpsUrl, sanitizeSocialUrl } from "@/lib/security";

export const dynamic = "force-dynamic";

function inferImageMimeType(url: string): string {
  const lower = url.split("?")[0].toLowerCase();
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".gif")) return "image/gif";
  return "image/png";
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const name = searchParams.get("name")?.trim().slice(0, 32);
    const symbol = searchParams.get("symbol")?.trim().slice(0, 10);
    const imageUrl = sanitizeHttpsUrl(searchParams.get("imageUrl"));
    const description = searchParams.get("description")?.trim().slice(0, 500);
    const website = sanitizeHttpsUrl(searchParams.get("website"));
    const twitter = searchParams.get("twitter")?.trim().slice(0, 100);
    const instagram = searchParams.get("instagram")?.trim().slice(0, 100);

    if (!name || !symbol || !imageUrl) {
      return NextResponse.json(
        {
          error:
            "Missing or invalid required metadata parameters: name, symbol, and imageUrl (HTTPS).",
        },
        { status: 400 }
      );
    }

    const attributes: Array<{ trait_type: string; value: string }> = [];
    if (website) {
      attributes.push({ trait_type: "Website", value: website });
    }
    const twitterUrl = sanitizeSocialUrl(twitter, "twitter");
    if (twitterUrl) {
      attributes.push({ trait_type: "Twitter", value: twitterUrl });
    }
    const instagramUrl = sanitizeSocialUrl(instagram, "instagram");
    if (instagramUrl) {
      attributes.push({ trait_type: "Instagram", value: instagramUrl });
    }

    const imageType = inferImageMimeType(imageUrl);
    const metadata = {
      name,
      symbol,
      image: imageUrl,
      description: description || `Token ${name} - Symbol ${symbol}`,
      attributes,
      properties: {
        files: [{ uri: imageUrl, type: imageType }],
        category: "image",
      },
      ...(website && { external_url: website }),
    };

    return NextResponse.json(metadata, {
      headers: {
        "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
      },
    });
  } catch (error) {
    console.error("Error generating metadata:", error);
    return NextResponse.json({ error: "Failed to generate metadata." }, { status: 500 });
  }
}
