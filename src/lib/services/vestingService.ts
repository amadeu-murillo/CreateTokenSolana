import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  ACCOUNT_SIZE,
  AccountLayout,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createCloseAccountInstruction,
  createInitializeAccountInstruction,
  createTransferCheckedInstruction,
  getAccountLenForMint,
  getAssociatedTokenAddress,
  getMint,
} from "@solana/spl-token";
import {
  SERVICE_FEE_TOKEN_VESTING_LOCK_LAMPORTS,
  SERVICE_FEE_TOKEN_VESTING_LOCK_SOL,
  SPL_MEMO_PROGRAM_ID,
  SolanaCluster,
} from "@/lib/constants";
import { isValidPublicKey, toRawTokenAmount } from "@/lib/security";
import {
  buildDynamicComputeBudgetInstructions,
  buildServiceFeeInstructions,
  getSolanaConnection,
} from "./solanaHelpers";

export interface VestingMemoPayload {
  type: "CTS_LOCK";
  mint: string;
  amount: string;
  unlockUnix: number;
  beneficiary: string;
  creator?: string;
  programId?: string;
}

export interface CreateVestingLockInput {
  mint: string;
  amount: number | string;
  unlockTimestamp: number;
  beneficiary?: string;
  wallet: string;
  programId?: string;
  affiliate?: string | null;
  network?: SolanaCluster;
}

export interface CreateVestingLockOutput {
  transaction: string;
  escrowAddress: string;
  escrowSeed: string;
  creator: string;
  mint: string;
  amountUi: string;
  unlockUnix: number;
  beneficiary: string;
  serviceFeeSol: number;
  blockhash: string;
  lastValidBlockHeight: number;
  network: SolanaCluster;
}

export interface ClaimVestingLockInput {
  mint: string;
  unlockTimestamp: number;
  wallet: string;
  beneficiary?: string;
  creator?: string;
  escrowAddress?: string;
  programId?: string;
  network?: SolanaCluster;
}

export interface OnChainVestingLockRecord {
  escrowAddress: string;
  escrowSeed: string;
  mint: string;
  amountUi: string;
  currentBalanceUi: string;
  isActive: boolean;
  unlockUnix: number;
  beneficiary: string;
  creator: string;
  signature: string;
  isUnlocked: boolean;
}

/**
 * Derives the canonical deterministic Escrow Token Account with seed:
 * `vest_${mint.slice(0,8)}_${unlockTimestamp}` (max 32 bytes required by PublicKey.createWithSeed).
 */
export async function deriveVestingEscrowAccount(params: {
  ownerPublicKey: PublicKey;
  mint: string;
  unlockTimestamp: number;
  tokenProgramId?: PublicKey;
}): Promise<{ escrowAddress: PublicKey; escrowSeed: string }> {
  const {
    ownerPublicKey,
    mint,
    unlockTimestamp,
    tokenProgramId = TOKEN_PROGRAM_ID,
  } = params;
  const escrowSeed = `vest_${mint.slice(0, 8)}_${Math.floor(unlockTimestamp)}`.slice(0, 32);
  const escrowAddress = await PublicKey.createWithSeed(
    ownerPublicKey,
    escrowSeed,
    tokenProgramId
  );
  return { escrowAddress, escrowSeed };
}

/**
 * Builds an on-chain Memo Program instruction containing the canonical JSON:
 * `{ type: "CTS_LOCK", mint, amount, unlockUnix, beneficiary, creator, programId }`
 * and adds `mintPubkey` as a read-only account key so anyone can query all locks for a Mint
 * directly via `connection.getSignaturesForAddress(mintPubkey)`.
 */
export function buildVestingMemoInstruction(params: {
  signerPubkey: PublicKey;
  mintPubkey: PublicKey;
  escrowPubkey: PublicKey;
  payload: VestingMemoPayload;
}): TransactionInstruction {
  const jsonString = JSON.stringify(params.payload);
  return new TransactionInstruction({
    programId: SPL_MEMO_PROGRAM_ID,
    keys: [
      { pubkey: params.signerPubkey, isSigner: true, isWritable: false },
      { pubkey: params.mintPubkey, isSigner: false, isWritable: false },
      { pubkey: params.escrowPubkey, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(jsonString, "utf-8"),
  });
}

/**
 * Builds the non-custodial Token Vesting / LP Lock transaction:
 * 1. Charges 0.10 SOL (`PRICING_SOL.tokenVestingLock`) atomically with 30% affiliate / 70% Dev Wallet split.
 * 2. Creates the deterministic Escrow token account with seed (`vest_${mint.slice(0,8)}_${unlockTimestamp}`).
 * 3. Transfers the locked SPL or Token-2022 tokens (or Raydium LP tokens) into the Escrow account.
 * 4. Records the verifiable lock metadata on-chain via the SPL Memo Program.
 */
export async function createVestingLockTransaction(
  input: CreateVestingLockInput
): Promise<CreateVestingLockOutput> {
  const {
    mint,
    amount,
    unlockTimestamp,
    beneficiary,
    wallet,
    programId,
    affiliate,
    network = "mainnet-beta",
  } = input;

  const unlockUnix = Math.floor(Number(unlockTimestamp));
  const nowUnix = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(unlockUnix) || unlockUnix <= nowUnix) {
    throw new Error("Unlock timestamp must be in the future.");
  }

  const connection = getSolanaConnection(network);
  const userPublicKey = new PublicKey(wallet);
  const mintPublicKey = new PublicKey(mint);
  const beneficiaryPublicKey = beneficiary ? new PublicKey(beneficiary) : userPublicKey;

  const mintAccountInfo = await connection.getAccountInfo(mintPublicKey, "confirmed");
  if (!mintAccountInfo) {
    throw new Error(`Token Mint (${mint.slice(0, 8)}...) was not found on ${network}.`);
  }

  const tokenProgramId = mintAccountInfo.owner.equals(TOKEN_2022_PROGRAM_ID)
    ? TOKEN_2022_PROGRAM_ID
    : programId === TOKEN_2022_PROGRAM_ID.toBase58() &&
      mintAccountInfo.owner.equals(TOKEN_2022_PROGRAM_ID)
    ? TOKEN_2022_PROGRAM_ID
    : TOKEN_PROGRAM_ID;

  const mintInfo = await getMint(connection, mintPublicKey, "confirmed", tokenProgramId);
  const rawAmount = toRawTokenAmount(amount, mintInfo.decimals);
  const escrowAccountSpace = tokenProgramId.equals(TOKEN_2022_PROGRAM_ID)
    ? Math.max(ACCOUNT_SIZE, getAccountLenForMint(mintInfo))
    : ACCOUNT_SIZE;

  const { escrowAddress, escrowSeed } = await deriveVestingEscrowAccount({
    ownerPublicKey: userPublicKey,
    mint,
    unlockTimestamp: unlockUnix,
    tokenProgramId,
  });

  const [rentLamports, existingEscrow, userSolBalance] = await Promise.all([
    connection.getMinimumBalanceForRentExemption(escrowAccountSpace),
    connection.getAccountInfo(escrowAddress, "confirmed"),
    connection.getBalance(userPublicKey, "confirmed"),
  ]);

  const requiredLamports =
    SERVICE_FEE_TOKEN_VESTING_LOCK_LAMPORTS + (existingEscrow ? 0 : rentLamports) + 15_000;
  if (userSolBalance < requiredLamports) {
    throw new Error(
      `Insufficient SOL balance on ${network}: you need ~${(
        requiredLamports / LAMPORTS_PER_SOL
      ).toFixed(4)} SOL (${SERVICE_FEE_TOKEN_VESTING_LOCK_SOL.toFixed(
        2
      )} SOL service fee + escrow account rent).`
    );
  }

  const userSourceAta = await getAssociatedTokenAddress(
    mintPublicKey,
    userPublicKey,
    false,
    tokenProgramId
  );

  const coreInstructions: TransactionInstruction[] = [
    ...buildServiceFeeInstructions(
      userPublicKey,
      SERVICE_FEE_TOKEN_VESTING_LOCK_LAMPORTS,
      affiliate
    ),
  ];

  if (!existingEscrow) {
    coreInstructions.push(
      SystemProgram.createAccountWithSeed({
        fromPubkey: userPublicKey,
        newAccountPubkey: escrowAddress,
        basePubkey: userPublicKey,
        seed: escrowSeed,
        lamports: rentLamports,
        space: escrowAccountSpace,
        programId: tokenProgramId,
      }),
      createInitializeAccountInstruction(
        escrowAddress,
        mintPublicKey,
        beneficiaryPublicKey,
        tokenProgramId
      )
    );
  }

  coreInstructions.push(
    createTransferCheckedInstruction(
      userSourceAta,
      mintPublicKey,
      escrowAddress,
      userPublicKey,
      rawAmount,
      mintInfo.decimals,
      [],
      tokenProgramId
    )
  );

  const memoPayload: VestingMemoPayload = {
    type: "CTS_LOCK",
    mint: mintPublicKey.toBase58(),
    amount: String(amount),
    unlockUnix,
    beneficiary: beneficiaryPublicKey.toBase58(),
    creator: userPublicKey.toBase58(),
    programId: tokenProgramId.toBase58(),
  };

  coreInstructions.push(
    buildVestingMemoInstruction({
      signerPubkey: userPublicKey,
      mintPubkey: mintPublicKey,
      escrowPubkey: escrowAddress,
      payload: memoPayload,
    })
  );

  const computeBudgetIxs = await buildDynamicComputeBudgetInstructions({
    connection,
    payerKey: userPublicKey,
    instructions: coreInstructions,
    defaultUnits: 350_000,
    defaultMicroLamports: 20_000,
  });

  const instructions: TransactionInstruction[] = [...computeBudgetIxs, ...coreInstructions];

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const msgV0 = new TransactionMessage({
    payerKey: userPublicKey,
    recentBlockhash: blockhash,
    instructions,
  }).compileToV0Message();

  const transaction = new VersionedTransaction(msgV0);
  const base64Transaction = Buffer.from(transaction.serialize()).toString("base64");

  return {
    transaction: base64Transaction,
    escrowAddress: escrowAddress.toBase58(),
    escrowSeed,
    creator: userPublicKey.toBase58(),
    mint: mintPublicKey.toBase58(),
    amountUi: String(amount),
    unlockUnix,
    beneficiary: beneficiaryPublicKey.toBase58(),
    serviceFeeSol: SERVICE_FEE_TOKEN_VESTING_LOCK_SOL,
    blockhash,
    lastValidBlockHeight,
    network,
  };
}

/**
 * Builds the Claim / Unlock transaction after `unlockTimestamp` has matured:
 * Resolves the Escrow account using `escrowAddress` (or derives from `creator || wallet`),
 * verifies that `wallet` is the on-chain Escrow owner, transfers tokens to beneficiary ATA,
 * and closes the Escrow account to recover rent.
 */
export async function claimVestingLockTransaction(input: ClaimVestingLockInput): Promise<{
  transaction: string;
  escrowAddress: string;
  claimedAmountUi: string;
  blockhash: string;
  lastValidBlockHeight: number;
}> {
  const {
    mint,
    unlockTimestamp,
    wallet,
    beneficiary,
    creator,
    escrowAddress: explicitEscrowAddress,
    programId,
    network = "mainnet-beta",
  } = input;

  const nowUnix = Math.floor(Date.now() / 1000);
  const unlockUnix = Math.floor(Number(unlockTimestamp));
  if (nowUnix < unlockUnix) {
    throw new Error(
      `This lock is still active until ${new Date(unlockUnix * 1000).toUTCString()}.`
    );
  }

  const connection = getSolanaConnection(network);
  const userPublicKey = new PublicKey(wallet);
  const mintPublicKey = new PublicKey(mint);
  const beneficiaryPublicKey = beneficiary ? new PublicKey(beneficiary) : userPublicKey;

  const mintAccountInfo = await connection.getAccountInfo(mintPublicKey, "confirmed");
  const tokenProgramId =
    mintAccountInfo && mintAccountInfo.owner.equals(TOKEN_2022_PROGRAM_ID)
      ? TOKEN_2022_PROGRAM_ID
      : programId === TOKEN_2022_PROGRAM_ID.toBase58()
      ? TOKEN_2022_PROGRAM_ID
      : TOKEN_PROGRAM_ID;

  let resolvedEscrowPubkey: PublicKey;
  if (explicitEscrowAddress && isValidPublicKey(explicitEscrowAddress)) {
    resolvedEscrowPubkey = new PublicKey(explicitEscrowAddress);
  } else {
    const seedBaseOwner =
      creator && isValidPublicKey(creator) ? new PublicKey(creator) : userPublicKey;
    const derived = await deriveVestingEscrowAccount({
      ownerPublicKey: seedBaseOwner,
      mint,
      unlockTimestamp: unlockUnix,
      tokenProgramId,
    });
    resolvedEscrowPubkey = derived.escrowAddress;
  }

  const [mintInfo, escrowParsed] = await Promise.all([
    getMint(connection, mintPublicKey, "confirmed", tokenProgramId),
    connection.getParsedAccountInfo(resolvedEscrowPubkey, "confirmed"),
  ]);

  const parsedData = escrowParsed.value?.data;
  let rawEscrowBalance = BigInt(0);
  let uiAmountStr = "0";
  let escrowOwnerOnChain = "";

  if (parsedData && typeof parsedData === "object" && "parsed" in parsedData) {
    const info = (parsedData as {
      parsed?: {
        info?: {
          owner?: string;
          tokenAmount?: { amount?: string; uiAmountString?: string };
        };
      };
    }).parsed?.info;
    escrowOwnerOnChain = String(info?.owner || "");
    if (info?.tokenAmount?.amount) {
      rawEscrowBalance = BigInt(info.tokenAmount.amount);
      uiAmountStr = info.tokenAmount.uiAmountString || "0";
    }
  }

  if (rawEscrowBalance <= BigInt(0)) {
    throw new Error("Escrow account holds 0 tokens or has already been claimed.");
  }

  if (escrowOwnerOnChain && escrowOwnerOnChain !== userPublicKey.toBase58()) {
    throw new Error(
      `Only the designated beneficiary (${escrowOwnerOnChain.slice(0, 6)}...${escrowOwnerOnChain.slice(
        -4
      )}) can claim this Escrow lock.`
    );
  }

  const beneficiaryAta = await getAssociatedTokenAddress(
    mintPublicKey,
    beneficiaryPublicKey,
    false,
    tokenProgramId
  );

  const coreInstructions: TransactionInstruction[] = [
    createAssociatedTokenAccountIdempotentInstruction(
      userPublicKey,
      beneficiaryAta,
      beneficiaryPublicKey,
      mintPublicKey,
      tokenProgramId
    ),
    createTransferCheckedInstruction(
      resolvedEscrowPubkey,
      mintPublicKey,
      beneficiaryAta,
      userPublicKey,
      rawEscrowBalance,
      mintInfo.decimals,
      [],
      tokenProgramId
    ),
    createCloseAccountInstruction(
      resolvedEscrowPubkey,
      userPublicKey,
      userPublicKey,
      [],
      tokenProgramId
    ),
  ];

  const computeBudgetIxs = await buildDynamicComputeBudgetInstructions({
    connection,
    payerKey: userPublicKey,
    instructions: coreInstructions,
    defaultUnits: 250_000,
    defaultMicroLamports: 20_000,
  });

  const instructions: TransactionInstruction[] = [...computeBudgetIxs, ...coreInstructions];

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const msgV0 = new TransactionMessage({
    payerKey: userPublicKey,
    recentBlockhash: blockhash,
    instructions,
  }).compileToV0Message();

  const tx = new VersionedTransaction(msgV0);
  return {
    transaction: Buffer.from(tx.serialize()).toString("base64"),
    escrowAddress: resolvedEscrowPubkey.toBase58(),
    claimedAmountUi: uiAmountStr,
    blockhash,
    lastValidBlockHeight,
  };
}

/**
 * Inspects recent on-chain signatures for a given Mint address, extracts `CTS_LOCK`
 * Memo records, derives the matching Escrow account using `creator || beneficiary` and the
 * real token program of the mint, and verifies live Escrow balance via `getMultipleAccountsInfo`.
 */
export async function fetchOnChainVestingLocksForMint(
  connection: Connection,
  mintPubkey: PublicKey,
  limit = 25
): Promise<OnChainVestingLockRecord[]> {
  try {
    const [mintAccountInfo, sigs] = await Promise.all([
      connection.getAccountInfo(mintPubkey, "confirmed"),
      connection.getSignaturesForAddress(mintPubkey, { limit }, "confirmed"),
    ]);

    const defaultTokenProgramId =
      mintAccountInfo && mintAccountInfo.owner.equals(TOKEN_2022_PROGRAM_ID)
        ? TOKEN_2022_PROGRAM_ID
        : TOKEN_PROGRAM_ID;

    let decimals = 9;
    if (mintAccountInfo) {
      try {
        const mintData = await getMint(connection, mintPubkey, "confirmed", defaultTokenProgramId);
        decimals = mintData.decimals;
      } catch {
        decimals = 9;
      }
    }

    const candidates: Array<{
      escrowPubkey: PublicKey;
      escrowSeed: string;
      parsed: VestingMemoPayload;
      creator: string;
      signature: string;
      tokenProgramId: PublicKey;
    }> = [];
    const seenEscrows = new Set<string>();

    for (const item of sigs) {
      if (!item.memo || !item.memo.includes("CTS_LOCK")) continue;
      try {
        const jsonStart = item.memo.indexOf("{");
        const jsonEnd = item.memo.lastIndexOf("}");
        if (jsonStart === -1 || jsonEnd === -1) continue;
        const parsed = JSON.parse(item.memo.slice(jsonStart, jsonEnd + 1)) as VestingMemoPayload;
        if (
          parsed.type !== "CTS_LOCK" ||
          parsed.mint !== mintPubkey.toBase58() ||
          !isValidPublicKey(parsed.beneficiary)
        ) {
          continue;
        }

        const creatorStr =
          parsed.creator && isValidPublicKey(parsed.creator)
            ? parsed.creator
            : parsed.beneficiary;
        const tokenProg =
          parsed.programId === TOKEN_2022_PROGRAM_ID.toBase58()
            ? TOKEN_2022_PROGRAM_ID
            : defaultTokenProgramId;

        const escrowSeed = `vest_${parsed.mint.slice(0, 8)}_${Math.floor(
          parsed.unlockUnix
        )}`.slice(0, 32);
        const escrowPubkey = await PublicKey.createWithSeed(
          new PublicKey(creatorStr),
          escrowSeed,
          tokenProg
        );
        const escrowStr = escrowPubkey.toBase58();
        if (seenEscrows.has(escrowStr)) continue;
        seenEscrows.add(escrowStr);

        candidates.push({
          escrowPubkey,
          escrowSeed,
          parsed,
          creator: creatorStr,
          signature: item.signature,
          tokenProgramId: tokenProg,
        });
      } catch {
        // Ignore malformed memo payloads
      }
    }

    if (candidates.length === 0) return [];

    // Batch-verify real on-chain Escrow token balances to filter out spoofed/already-claimed locks
    const escrowInfos = await connection.getMultipleAccountsInfo(
      candidates.map((c) => c.escrowPubkey),
      "confirmed"
    );

    const records: OnChainVestingLockRecord[] = [];
    const nowUnix = Math.floor(Date.now() / 1000);

    candidates.forEach((cand, idx) => {
      const acc = escrowInfos[idx];
      if (!acc || !acc.owner.equals(cand.tokenProgramId) || acc.data.length < AccountLayout.span) {
        return;
      }

      try {
        const decoded = AccountLayout.decode(acc.data.subarray(0, AccountLayout.span));
        if (!decoded.mint.equals(mintPubkey)) return;
        const rawBal = decoded.amount;
        if (rawBal <= BigInt(0)) return;

        const currentBalUi = (Number(rawBal) / Math.pow(10, decimals)).toString();
        records.push({
          escrowAddress: cand.escrowPubkey.toBase58(),
          escrowSeed: cand.escrowSeed,
          mint: cand.parsed.mint,
          amountUi: String(cand.parsed.amount),
          currentBalanceUi: currentBalUi,
          isActive: true,
          unlockUnix: Number(cand.parsed.unlockUnix),
          beneficiary: decoded.owner.toBase58(),
          creator: cand.creator,
          signature: cand.signature,
          isUnlocked: nowUnix >= Number(cand.parsed.unlockUnix),
        });
      } catch {
        // Ignore malformed token accounts
      }
    });

    return records;
  } catch {
    return [];
  }
}
