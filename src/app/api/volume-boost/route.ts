import { NextRequest, NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { SolanaCluster } from "@/lib/constants";
import {
  checkRateLimitAsync,
  getClientIp,
  sanitizeErrorMessage,
  volumeBotRequestSchema,
} from "@/lib/security";
import { getSolanaConnection } from "@/lib/services/solanaHelpers";
import {
  VOLUME_BOT_PACKAGES,
  buildVolumeBotActivationTransaction,
} from "@/lib/services/volumeBotService";
import { computeSplit } from "@/config/pricing";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    {
      packages: Object.values(VOLUME_BOT_PACKAGES).map((pkg) => ({
        ...pkg,
        ...computeSplit(pkg.serviceFeeSol),
      })),
    },
    { status: 200 }
  );
}

export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);
    const rateLimit = await checkRateLimitAsync(`volume-boost:${clientIp}`, 15, 60_000);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: `Rate limit exceeded. Try again in ${rateLimit.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const rawBody = await request.json();
    const parsed = volumeBotRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid Volume Booster parameters." },
        { status: 400 }
      );
    }

    const {
      wallet,
      tierId,
      workingCapitalSol,
      subWallets,
      affiliate,
      network = "mainnet-beta",
    } = parsed.data;

    const validSubPubkeys = subWallets.map((addr) => new PublicKey(addr));
    const targetCluster: SolanaCluster = network === "devnet" ? "devnet" : "mainnet-beta";
    const connection = getSolanaConnection(targetCluster);
    const userPublicKey = new PublicKey(wallet);

    const built = await buildVolumeBotActivationTransaction({
      connection,
      userPublicKey,
      tierId,
      workingCapitalSol,
      subWalletPubkeys: validSubPubkeys,
      affiliate,
    });

    const base64Transaction = Buffer.from(built.transaction.serialize()).toString("base64");
    const split = computeSplit(built.serviceFeeSol);

    return NextResponse.json({
      transaction: base64Transaction,
      blockhash: built.blockhash,
      lastValidBlockHeight: built.lastValidBlockHeight,
      serviceFeeSol: built.serviceFeeSol,
      affiliateSol: split.affiliateSol,
      devWalletSol: split.devWalletSol,
      perWalletSol: built.perWalletSol,
      subWalletCount: validSubPubkeys.length,
      network: targetCluster,
    });
  } catch (error) {
    console.error("Error in /api/volume-boost:", error);
    return NextResponse.json(
      { error: sanitizeErrorMessage(error, "Failed to build Volume Booster activation transaction.") },
      { status: 500 }
    );
  }
}
