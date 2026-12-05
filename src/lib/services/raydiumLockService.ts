import {
  ComputeBudgetProgram,
  LAMPORTS_PER_SOL,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, getAssociatedTokenAddress } from "@solana/spl-token";
import {
  CREATE_CPMM_POOL_PROGRAM,
  CpmmPoolInfoLayout,
  DEVNET_PROGRAM_ID,
  LOCK_CPMM_AUTH,
  LOCK_CPMM_PROGRAM,
  TxVersion,
} from "@raydium-io/raydium-sdk-v2";
import BN from "bn.js";
import {
  SERVICE_FEE_BURN_AND_EARN_LAMPORTS,
  SERVICE_FEE_BURN_AND_EARN_SOL,
  SolanaCluster,
} from "@/lib/constants";
import { isValidPublicKey, toRawTokenAmount } from "@/lib/security";
import {
  buildDynamicComputeBudgetInstructions,
  buildServiceFeeInstructions,
  getSolanaConnection,
} from "./solanaHelpers";
import {
  discoverUserLiquidityPositions,
  extractExtraSigners,
  extractParsedTokenInfo,
  initRaydiumSdkServerSide,
  mapFriendlyRaydiumError,
} from "./liquidityPoolService";

export interface LockCpmmLpInput {
  lpMint: string;
  poolId?: string;
  amount: number | string;
  wallet: string;
  affiliate?: string | null;
  network?: SolanaCluster;
}

export interface LockCpmmLpOutput {
  transaction: string;
  serviceFeeSol: number;
  poolId: string;
  lpMint: string;
  nftMint: string | null;
  lockPda: string | null;
  blockhash: string;
  lastValidBlockHeight: number;
  network: SolanaCluster;
  mode: "burn-and-earn";
}

/**
 * Builds a real Raydium CPMM LP Lock ("Burn & Earn") transaction that permanently locks
 * the user's LP tokens into Raydium's Lock CPMM program and mints a Fee-Harvest NFT
 * to the user's wallet. Never burns LP tokens.
 */
export async function lockCpmmLpPositionTransaction(
  input: LockCpmmLpInput
): Promise<LockCpmmLpOutput> {
  const {
    lpMint,
    poolId,
    amount,
    wallet,
    affiliate,
    network = "mainnet-beta",
  } = input;

  const isDevnet = network === "devnet";
  const connection = getSolanaConnection(network);
  const userPublicKey = new PublicKey(wallet);
  const cpmmProgramId = isDevnet
    ? DEVNET_PROGRAM_ID.CREATE_CPMM_POOL_PROGRAM
    : CREATE_CPMM_POOL_PROGRAM;
  const lockProgramId = isDevnet
    ? DEVNET_PROGRAM_ID.LOCK_CPMM_PROGRAM
    : LOCK_CPMM_PROGRAM;
  const lockAuthProgram = isDevnet
    ? DEVNET_PROGRAM_ID.LOCK_CPMM_AUTH
    : LOCK_CPMM_AUTH;

  const { raydium, userSolLamports } = await initRaydiumSdkServerSide({
    userPublicKey,
    connection,
    network,
  });

  // Service fee + NFT mint & lock PDA rent (~0.025 SOL buffer)
  const minRequiredLamports = SERVICE_FEE_BURN_AND_EARN_LAMPORTS + 25_000_000;
  if (userSolLamports < minRequiredLamports) {
    const haveSol = (userSolLamports / LAMPORTS_PER_SOL).toFixed(4);
    const needSol = (minRequiredLamports / LAMPORTS_PER_SOL).toFixed(4);
    throw new Error(
      `Saldo de SOL insuficiente na rede ${network}: sua carteira possui ${haveSol} SOL, mas Burn & Earn requer ~${needSol} SOL (${SERVICE_FEE_BURN_AND_EARN_SOL.toFixed(
        2
      )} SOL taxa + rent do NFT/Lock PDA).`
    );
  }

  // 1. Resolve Raydium CPMM poolId for this LP Mint
  let resolvedPoolId = "";
  if (poolId && isValidPublicKey(poolId)) {
    const directPoolAcc = await connection.getAccountInfo(new PublicKey(poolId), "confirmed");
    if (directPoolAcc && directPoolAcc.owner.equals(cpmmProgramId)) {
      resolvedPoolId = poolId;
    }
  }

  if (!resolvedPoolId) {
    const positions = await discoverUserLiquidityPositions(wallet, network);
    const matched = positions.find((p) => p.lpMintAddress === lpMint);
    if (matched) {
      resolvedPoolId = matched.poolId;
    }
  }

  if (!resolvedPoolId) {
    const lpMintOffset =
      typeof CpmmPoolInfoLayout.offsetOf === "function"
        ? (CpmmPoolInfoLayout.offsetOf("mintLp") ?? 136)
        : 136;
    try {
      const matchedAccounts = await connection.getProgramAccounts(cpmmProgramId, {
        commitment: "confirmed",
        filters: [
          {
            memcmp: {
              offset: lpMintOffset,
              bytes: lpMint,
            },
          },
        ],
      });
      if (matchedAccounts.length > 0) {
        resolvedPoolId = matchedAccounts[0].pubkey.toBase58();
      }
    } catch {
      // Handled below if resolvedPoolId remains empty
    }
  }

  if (!resolvedPoolId) {
    throw new Error(
      `Burn & Earn aplica-se exclusivamente a LP Tokens de pools Raydium CPMM ativas na ${network}. O mint (${lpMint.slice(
        0,
        8
      )}...) não é um LP Token Raydium CPMM; para destruir tokens comuns, selecione "Queima Padrão".`
    );
  }

  // 2. Fetch Pool Info & Keys from RPC
  let poolRpcData: Awaited<ReturnType<typeof raydium.cpmm.getPoolInfoFromRpc>>;
  try {
    poolRpcData = await raydium.cpmm.getPoolInfoFromRpc(resolvedPoolId);
  } catch (rpcErr) {
    throw mapFriendlyRaydiumError(rpcErr, network);
  }

  const { poolInfo, poolKeys } = poolRpcData;
  if (poolInfo.lpMint.address !== lpMint) {
    throw new Error(
      `O LP Mint da pool (${poolInfo.lpMint.address}) não corresponde ao token selecionado (${lpMint}).`
    );
  }

  // 3. Validate user's LP token balance and compute exact raw amount
  const lpDecimals = poolInfo.lpMint.decimals ?? 9;
  const userLpAta = await getAssociatedTokenAddress(
    new PublicKey(lpMint),
    userPublicKey,
    false,
    TOKEN_PROGRAM_ID
  );
  const userLpParsed = await connection.getParsedAccountInfo(userLpAta, "confirmed");
  const parsedLpInfo = extractParsedTokenInfo(userLpParsed.value?.data);
  const userRawBalance = BigInt(parsedLpInfo?.tokenAmount?.amount || "0");

  if (userRawBalance <= BigInt(0)) {
    throw new Error(
      `Sua carteira não possui saldo de LP Tokens (${lpMint.slice(0, 8)}...) na rede ${network}.`
    );
  }

  const normalizedAmountStr = String(amount).replace(/,/g, "").trim();
  const [intPart, fracPart = ""] = normalizedAmountStr.split(".");
  const safeAmountStr =
    lpDecimals > 0 && fracPart.length > lpDecimals
      ? `${intPart}.${fracPart.slice(0, lpDecimals)}`
      : lpDecimals === 0
      ? intPart
      : normalizedAmountStr;

  let rawLockAmount = toRawTokenAmount(safeAmountStr, lpDecimals);
  if (rawLockAmount > userRawBalance) {
    const diff = rawLockAmount - userRawBalance;
    if (diff * BigInt(100) <= userRawBalance || diff <= BigInt(10_000)) {
      rawLockAmount = userRawBalance;
    } else {
      throw new Error(
        `Saldo de LP Tokens insuficiente: informado ${amount}, disponível ${parsedLpInfo?.tokenAmount?.uiAmountString || "0"}.`
      );
    }
  }

  // 4. Build Raydium Lock CPMM instruction (mints fee-harvest NFT to userPublicKey)
  let lockResult: Awaited<ReturnType<typeof raydium.cpmm.lockLp>>;
  try {
    lockResult = await raydium.cpmm.lockLp({
      poolInfo,
      poolKeys,
      lpAmount: new BN(rawLockAmount.toString()),
      programId: lockProgramId,
      authProgram: lockAuthProgram,
      feePayer: userPublicKey,
      feeNftOwner: userPublicKey,
      withMetadata: true,
      txVersion: TxVersion.V0,
    });
  } catch (sdkErr) {
    throw mapFriendlyRaydiumError(sdkErr, network);
  }

  const { builder, signers, extInfo } = lockResult;
  const sdkInstructions = (builder.allInstructions || []).filter(
    (ix) => !ix.programId.equals(ComputeBudgetProgram.programId)
  );
  if (sdkInstructions.length === 0) {
    throw new Error("Raydium Lock CPMM SDK returned no lock instructions.");
  }

  const coreInstructions: TransactionInstruction[] = [
    ...buildServiceFeeInstructions(
      userPublicKey,
      SERVICE_FEE_BURN_AND_EARN_LAMPORTS,
      affiliate
    ),
    ...sdkInstructions,
  ];

  const computeBudgetIxs = await buildDynamicComputeBudgetInstructions({
    connection,
    payerKey: userPublicKey,
    instructions: coreInstructions,
    defaultUnits: 500_000,
    defaultMicroLamports: 35_000,
  });

  const instructions: TransactionInstruction[] = [...computeBudgetIxs, ...coreInstructions];

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const messageV0 = new TransactionMessage({
    payerKey: userPublicKey,
    recentBlockhash: blockhash,
    instructions,
  }).compileToV0Message();

  const transaction = new VersionedTransaction(messageV0);
  const extraSigners = extractExtraSigners(
    userPublicKey,
    signers,
    builder.AllTxData?.signers
  );
  if (extraSigners.length > 0) {
    transaction.sign(extraSigners);
  }

  return {
    transaction: Buffer.from(transaction.serialize()).toString("base64"),
    serviceFeeSol: SERVICE_FEE_BURN_AND_EARN_SOL,
    poolId: resolvedPoolId,
    lpMint,
    nftMint: extInfo?.nftMint ? extInfo.nftMint.toBase58() : null,
    lockPda: extInfo?.lockPda ? extInfo.lockPda.toBase58() : null,
    blockhash,
    lastValidBlockHeight,
    network,
    mode: "burn-and-earn",
  };
}
