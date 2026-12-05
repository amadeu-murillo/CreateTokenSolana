import { NextResponse } from "next/server";
import {
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  createSetAuthorityInstruction,
  AuthorityType,
  getMint,
} from "@solana/spl-token";
import { SERVICE_FEE_MANAGE_AUTHORITY_LAMPORTS } from "@/lib/constants";
import {
  checkRateLimitAsync,
  getClientIp,
  manageAuthorityRequestSchema,
  sanitizeErrorMessage,
} from "@/lib/security";
import {
  buildDynamicComputeBudgetInstructions,
  buildServiceFeeInstructions,
  getSolanaConnection,
} from "@/lib/services/solanaHelpers";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const rateLimit = await checkRateLimitAsync(`manage-authority:${clientIp}`, 15, 60_000);

    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: `Too many requests. Please wait ${rateLimit.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const rawBody = await request.json();
    const parsed = manageAuthorityRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid authority management parameters." },
        { status: 400 }
      );
    }

    const {
      mint,
      authorityType,
      wallet,
      programId,
      affiliate,
      network = "mainnet-beta",
    } = parsed.data;

    const connection = getSolanaConnection(network);
    const userPublicKey = new PublicKey(wallet);
    const mintPublicKey = new PublicKey(mint);
    const tokenProgramId = new PublicKey(programId);

    const mintInfo = await getMint(connection, mintPublicKey, "confirmed", tokenProgramId);
    const currentAuthority =
      authorityType === "mint" ? mintInfo.mintAuthority : mintInfo.freezeAuthority;

    if (!currentAuthority) {
      return NextResponse.json(
        { error: `The ${authorityType} authority for this token is already revoked.` },
        { status: 400 }
      );
    }

    if (!currentAuthority.equals(userPublicKey)) {
      return NextResponse.json(
        {
          error: `Connected wallet is not the active ${authorityType} authority for this token.`,
        },
        { status: 403 }
      );
    }

    const type =
      authorityType === "mint" ? AuthorityType.MintTokens : AuthorityType.FreezeAccount;

    const coreInstructions = [
      ...buildServiceFeeInstructions(
        userPublicKey,
        SERVICE_FEE_MANAGE_AUTHORITY_LAMPORTS,
        affiliate
      ),
      createSetAuthorityInstruction(
        mintPublicKey,
        userPublicKey,
        type,
        null,
        [],
        tokenProgramId
      ),
    ];

    const computeBudgetIxs = await buildDynamicComputeBudgetInstructions({
      connection,
      payerKey: userPublicKey,
      instructions: coreInstructions,
      defaultUnits: 200_000,
      defaultMicroLamports: 15_000,
    });

    const instructions = [...computeBudgetIxs, ...coreInstructions];

    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");

    const messageV0 = new TransactionMessage({
      payerKey: userPublicKey,
      recentBlockhash: blockhash,
      instructions,
    }).compileToV0Message();

    const transaction = new VersionedTransaction(messageV0);
    const serializedTransaction = transaction.serialize();
    const base64Transaction = Buffer.from(serializedTransaction).toString("base64");

    return NextResponse.json({
      transaction: base64Transaction,
      blockhash,
      lastValidBlockHeight,
      network,
    });
  } catch (error) {
    console.error("Error managing authority:", error);
    return NextResponse.json(
      {
        error: sanitizeErrorMessage(
          error,
          "Internal server error while revoking authority."
        ),
      },
      { status: 500 }
    );
  }
}
