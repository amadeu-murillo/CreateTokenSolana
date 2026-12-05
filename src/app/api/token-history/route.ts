import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { SolanaCluster, getRpcEndpoint } from "@/lib/constants";
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, MintLayout } from "@solana/spl-token";
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import { fetchDigitalAsset, mplTokenMetadata } from "@metaplex-foundation/mpl-token-metadata";
import { publicKey as umiPublicKey, Umi } from "@metaplex-foundation/umi";
import {
  checkRateLimitAsync,
  getClientIp,
  isValidPublicKey,
  sanitizeErrorMessage,
} from "@/lib/security";
import { getSolanaConnection } from "@/lib/services/solanaHelpers";

export const dynamic = "force-dynamic";

interface CachedTokenMeta {
  name: string;
  symbol: string;
  uri: string;
  cachedAt: number;
}

const METADATA_CACHE_MAX_SIZE = 500;
const METADATA_CACHE_TTL_MS = 10 * 60 * 1000;
const metadataCache = new Map<string, CachedTokenMeta>();

function getCachedMetadata(network: SolanaCluster, mint: string) {
  const key = `${network}:${mint}`;
  const entry = metadataCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > METADATA_CACHE_TTL_MS) {
    metadataCache.delete(key);
    return null;
  }
  return { name: entry.name, symbol: entry.symbol, uri: entry.uri };
}

function setCachedMetadata(
  network: SolanaCluster,
  mint: string,
  meta: { name: string; symbol: string; uri: string }
) {
  const key = `${network}:${mint}`;
  if (!metadataCache.has(key) && metadataCache.size >= METADATA_CACHE_MAX_SIZE) {
    const oldest = metadataCache.keys().next().value;
    if (oldest !== undefined) metadataCache.delete(oldest);
  }
  metadataCache.set(key, { ...meta, cachedAt: Date.now() });
}

async function getTokenMetadata(umi: Umi, network: SolanaCluster, mint: string) {
  const cached = getCachedMetadata(network, mint);
  if (cached) return cached;

  try {
    const asset = await fetchDigitalAsset(umi, umiPublicKey(mint));
    const metadata = {
      name: asset.metadata.name,
      symbol: asset.metadata.symbol,
      uri: asset.metadata.uri,
    };
    setCachedMetadata(network, mint, metadata);
    return metadata;
  } catch {
    // Do not poison the cache with transient RPC errors
    return {
      name: "Unknown Token",
      symbol: mint.slice(0, 6).toUpperCase(),
      uri: "",
    };
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx]);
    }
  });

  await Promise.all(runners);
  return results;
}

export async function GET(request: Request) {
  const clientIp = getClientIp(request);
  const rateLimit = await checkRateLimitAsync(`token-history:${clientIp}`, 30, 60_000);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Please wait ${rateLimit.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(request.url);
  const wallet = searchParams.get("wallet")?.trim();
  const rawNetwork = searchParams.get("network");
  const network: SolanaCluster = rawNetwork === "devnet" ? "devnet" : "mainnet-beta";

  if (!wallet || !isValidPublicKey(wallet)) {
    return NextResponse.json(
      { error: "A valid Solana wallet address is required." },
      { status: 400 }
    );
  }

  try {
    const connection = getSolanaConnection(network);
    const publicKey = new PublicKey(wallet);
    const umi = createUmi(getRpcEndpoint(network)).use(mplTokenMetadata());

    const [tokenAccounts, token2022Accounts] = await Promise.all([
      connection.getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_PROGRAM_ID }),
      connection.getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_2022_PROGRAM_ID }),
    ]);

    const uniqueMints = new Map<string, PublicKey>();
    for (const acc of tokenAccounts.value) {
      const mint = acc.account.data.parsed.info.mint as string;
      if (!uniqueMints.has(mint)) uniqueMints.set(mint, TOKEN_PROGRAM_ID);
    }
    for (const acc of token2022Accounts.value) {
      const mint = acc.account.data.parsed.info.mint as string;
      if (!uniqueMints.has(mint)) uniqueMints.set(mint, TOKEN_2022_PROGRAM_ID);
    }

    const entries = Array.from(uniqueMints.entries()).slice(0, 100);
    if (entries.length === 0) {
      return NextResponse.json({ tokens: [], network });
    }

    // Batch-fetch Mint accounts via getMultipleAccountsInfo (avoids N+1 getMint RPC calls)
    const mintInfos = await connection.getMultipleAccountsInfo(
      entries.map(([mintAddr]) => new PublicKey(mintAddr)),
      "confirmed"
    );

    const manageableEntries: Array<{
      mintAddress: string;
      programId: PublicKey;
      isMintAuthority: boolean;
      isFreezeAuthority: boolean;
    }> = [];

    entries.forEach(([mintAddress, programId], idx) => {
      const accInfo = mintInfos[idx];
      if (!accInfo || accInfo.data.length < MintLayout.span) return;
      try {
        const decoded = MintLayout.decode(accInfo.data.subarray(0, MintLayout.span));
        const isMintAuthority =
          decoded.mintAuthorityOption === 1 && decoded.mintAuthority.equals(publicKey);
        const isFreezeAuthority =
          decoded.freezeAuthorityOption === 1 && decoded.freezeAuthority.equals(publicKey);

        if (isMintAuthority || isFreezeAuthority) {
          manageableEntries.push({
            mintAddress,
            programId,
            isMintAuthority,
            isFreezeAuthority,
          });
        }
      } catch {
        // Ignore malformed mint account
      }
    });

    const managedTokens = await mapWithConcurrency(
      manageableEntries,
      5,
      async ({ mintAddress, programId, isMintAuthority, isFreezeAuthority }) => {
        const metadata = await getTokenMetadata(umi, network, mintAddress);
        return {
          mint: mintAddress,
          programId: programId.toBase58(),
          ...metadata,
          mintAuthority: isMintAuthority ? publicKey.toBase58() : null,
          freezeAuthority: isFreezeAuthority ? publicKey.toBase58() : null,
        };
      }
    );

    return NextResponse.json({ tokens: managedTokens, network });
  } catch (error) {
    console.error("Error fetching manageable tokens:", error);
    return NextResponse.json(
      {
        error: sanitizeErrorMessage(
          error,
          "Internal server error while fetching token history."
        ),
      },
      { status: 500 }
    );
  }
}
