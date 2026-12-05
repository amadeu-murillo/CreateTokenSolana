import { NextRequest, NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { SolanaCluster } from "@/lib/constants";
import {
  checkRateLimitAsync,
  getClientIp,
  isValidPublicKey,
  sanitizeErrorMessage,
  vestingRequestSchema,
} from "@/lib/security";
import { getSolanaConnection } from "@/lib/services/solanaHelpers";
import {
  claimVestingLockTransaction,
  createVestingLockTransaction,
  fetchOnChainVestingLocksForMint,
} from "@/lib/services/vestingService";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);
    const rateLimit = await checkRateLimitAsync(`vesting-get:${clientIp}`, 40, 60_000);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: `Rate limit exceeded. Try again in ${rateLimit.retryAfterSeconds}s.`, locks: [] },
        { status: 429 }
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const mint = (searchParams.get("mint") || "").trim();
    const network: SolanaCluster =
      searchParams.get("network") === "devnet" ? "devnet" : "mainnet-beta";

    if (!mint || !isValidPublicKey(mint)) {
      return NextResponse.json({ locks: [] }, { status: 200 });
    }

    const connection = getSolanaConnection(network);
    const locks = await fetchOnChainVestingLocksForMint(connection, new PublicKey(mint));
    return NextResponse.json({ mint, network, locks }, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      { error: sanitizeErrorMessage(error, "Failed to query on-chain vesting locks."), locks: [] },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);
    const rateLimit = await checkRateLimitAsync(`vesting:${clientIp}`, 15, 60_000);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: `Rate limit exceeded. Try again in ${rateLimit.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const rawBody = await request.json();
    const parsed = vestingRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid vesting parameters." },
        { status: 400 }
      );
    }

    const {
      action,
      mint,
      amount,
      unlockTimestamp,
      beneficiary,
      creator,
      escrowAddress,
      wallet,
      programId,
      affiliate,
      network = "mainnet-beta",
    } = parsed.data;

    const targetCluster: SolanaCluster = network === "devnet" ? "devnet" : "mainnet-beta";

    if (action === "claim") {
      const claimRes = await claimVestingLockTransaction({
        mint,
        unlockTimestamp,
        wallet,
        beneficiary,
        creator,
        escrowAddress,
        programId,
        network: targetCluster,
      });
      return NextResponse.json(claimRes, { status: 200 });
    }

    if (amount === undefined || amount === null || String(amount).trim() === "") {
      return NextResponse.json(
        { error: "A positive token amount is required to create a lock." },
        { status: 400 }
      );
    }

    const lockRes = await createVestingLockTransaction({
      mint,
      amount,
      unlockTimestamp,
      beneficiary,
      wallet,
      programId,
      affiliate,
      network: targetCluster,
    });

    return NextResponse.json(lockRes, { status: 200 });
  } catch (error) {
    console.error("Error in /api/vesting:", error);
    return NextResponse.json(
      { error: sanitizeErrorMessage(error, "Failed to build Token Vesting / Lock transaction.") },
      { status: 500 }
    );
  }
}
