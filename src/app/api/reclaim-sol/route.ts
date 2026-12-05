import { NextRequest, NextResponse } from "next/server";
import {
  LAMPORTS_PER_SOL,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  AccountLayout,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createCloseAccountInstruction,
} from "@solana/spl-token";
import {
  MAX_CLOSE_ACCOUNTS_PER_TX,
  RECLAIM_SOL_SERVICE_FEE_RATE,
  SolanaCluster,
} from "@/lib/constants";
import {
  checkRateLimitAsync,
  getClientIp,
  reclaimSolRequestSchema,
  sanitizeErrorMessage,
} from "@/lib/security";
import {
  buildDynamicComputeBudgetInstructions,
  buildServiceFeeInstructions,
  getSolanaConnection,
} from "@/lib/services/solanaHelpers";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);
    const rateLimit = await checkRateLimitAsync(`reclaim-sol:${clientIp}`, 20, 60_000);

    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: `Rate limit exceeded. Please wait ${rateLimit.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const rawBody = await request.json();
    const parsed = reclaimSolRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid reclaim SOL parameters." },
        { status: 400 }
      );
    }

    const { wallet, accounts, affiliate, network = "mainnet-beta" } = parsed.data;
    const batchAccounts = accounts.slice(0, MAX_CLOSE_ACCOUNTS_PER_TX);
    const targetNetwork: SolanaCluster = network === "devnet" ? "devnet" : "mainnet-beta";
    const connection = getSolanaConnection(targetNetwork);
    const userPublicKey = new PublicKey(wallet);

    // Fetch real on-chain account states instead of trusting client-reported lamports/ownership/balance
    const candidatePubkeys = batchAccounts.map((acc) => new PublicKey(acc.pubkey));
    const onChainInfos = await connection.getMultipleAccountsInfo(candidatePubkeys, "confirmed");

    const closeInstructions: TransactionInstruction[] = [];
    let totalReclaimedLamports = 0;
    let closableCount = 0;

    onChainInfos.forEach((info, idx) => {
      if (!info) return;
      const isSpl = info.owner.equals(TOKEN_PROGRAM_ID);
      const isToken2022 = info.owner.equals(TOKEN_2022_PROGRAM_ID);
      if (!isSpl && !isToken2022) return;
      if (info.data.length < AccountLayout.span) return;

      const decoded = AccountLayout.decode(info.data.subarray(0, AccountLayout.span));
      if (!decoded.owner.equals(userPublicKey)) return;
      if (decoded.amount !== BigInt(0)) return;
      // State: 2 === Frozen
      if (decoded.state === 2) return;

      totalReclaimedLamports += info.lamports;
      closableCount++;
      closeInstructions.push(
        createCloseAccountInstruction(
          candidatePubkeys[idx],
          userPublicKey,
          userPublicKey,
          [],
          isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID
        )
      );
    });

    if (closableCount === 0 || totalReclaimedLamports <= 0) {
      return NextResponse.json(
        { error: "No closable zero-balance token accounts owned by this wallet were found on-chain." },
        { status: 400 }
      );
    }

    // Deduct 8% platform fee (92% net to user) from verified on-chain reclaimed rent
    const serviceFeeLamports = Math.max(
      1_000,
      Math.round(totalReclaimedLamports * RECLAIM_SOL_SERVICE_FEE_RATE)
    );

    const coreInstructions: TransactionInstruction[] = [
      ...closeInstructions,
      ...buildServiceFeeInstructions(userPublicKey, serviceFeeLamports, affiliate),
    ];

    const computeBudgetIxs = await buildDynamicComputeBudgetInstructions({
      connection,
      payerKey: userPublicKey,
      instructions: coreInstructions,
      defaultUnits: Math.min(400_000, 80_000 + closableCount * 12_000),
      defaultMicroLamports: 15_000,
    });

    const instructions: TransactionInstruction[] = [...computeBudgetIxs, ...coreInstructions];

    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");

    const messageV0 = new TransactionMessage({
      payerKey: userPublicKey,
      recentBlockhash: blockhash,
      instructions,
    }).compileToV0Message();

    const transaction = new VersionedTransaction(messageV0);
    const base64Transaction = Buffer.from(transaction.serialize()).toString("base64");

    const grossSol = totalReclaimedLamports / LAMPORTS_PER_SOL;
    const feeSol = serviceFeeLamports / LAMPORTS_PER_SOL;
    const netUserSol = Math.max(0, grossSol - feeSol);

    return NextResponse.json({
      transaction: base64Transaction,
      closedCount: closableCount,
      grossReclaimedSol: Number(grossSol.toFixed(6)),
      serviceFeeSol: Number(feeSol.toFixed(6)),
      netUserSol: Number(netUserSol.toFixed(6)),
      platformFeeRate: RECLAIM_SOL_SERVICE_FEE_RATE,
      netUserRate: Number((1 - RECLAIM_SOL_SERVICE_FEE_RATE).toFixed(2)),
      blockhash,
      lastValidBlockHeight,
      network: targetNetwork,
    });
  } catch (error) {
    console.error("Error in /api/reclaim-sol:", error);
    return NextResponse.json(
      { error: sanitizeErrorMessage(error, "Failed to build Reclaim SOL transaction.") },
      { status: 500 }
    );
  }
}
