import {
  PublicKey,
  SYSVAR_RENT_PUBKEY,
  SystemProgram,
  TransactionInstruction,
} from "@solana/web3.js";
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import {
  SPL_MEMO_PROGRAM_ID,
  SolanaCluster,
  getClusterDexConfig,
} from "@/lib/constants";

/**
 * Official Anchor discriminators for Raydium CPMM (CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C / Devnet DRaycpLY18LhpbydsBWbVJtxpNv9oXPgjRSfpF2bWpYb)
 */
export const RAYDIUM_CPMM_INITIALIZE_DISCRIMINATOR = Buffer.from([
  175, 175, 109, 31, 13, 152, 155, 237,
]);

export const RAYDIUM_CPMM_SWAP_BASE_INPUT_DISCRIMINATOR = Buffer.from([
  143, 190, 90, 218, 196, 30, 51, 222,
]);

export const RAYDIUM_CPMM_WITHDRAW_DISCRIMINATOR = Buffer.from([
  183, 18, 70, 156, 148, 109, 161, 34,
]);

export function sortTokenMintsLexicographically(
  mintA: PublicKey,
  mintB: PublicKey
): { token0Mint: PublicKey; token1Mint: PublicKey; isBaseToken0: boolean } {
  const comparison = Buffer.compare(
    new Uint8Array(mintA.toBuffer()),
    new Uint8Array(mintB.toBuffer())
  );
  if (comparison < 0) {
    return { token0Mint: mintA, token1Mint: mintB, isBaseToken0: true };
  }
  return { token0Mint: mintB, token1Mint: mintA, isBaseToken0: false };
}

export interface RaydiumCpmmAccountsPda {
  raydiumProgramId: PublicKey;
  ammConfigPubkey: PublicKey;
  createPoolFeeReceiver: PublicKey;
  token0Mint: PublicKey;
  token1Mint: PublicKey;
  isBaseToken0: boolean;
  authPda: PublicKey;
  poolStatePda: PublicKey;
  lpMintPda: PublicKey;
  token0VaultPda: PublicKey;
  token1VaultPda: PublicKey;
  observationStatePda: PublicKey;
}

/**
 * Derives all canonical Raydium CPMM PDAs for a given pair of token mints.
 */
export function deriveRaydiumCpmmPdas(
  baseMint: PublicKey,
  quoteMint: PublicKey,
  network: SolanaCluster = "mainnet-beta",
  ammConfigOverride?: PublicKey
): RaydiumCpmmAccountsPda {
  const dexConfig = getClusterDexConfig(network);
  const raydiumProgramId = dexConfig.raydiumProgramId;
  const ammConfigPubkey = ammConfigOverride || dexConfig.raydiumAmmConfig;
  const createPoolFeeReceiver = dexConfig.raydiumFeeReceiver;

  const { token0Mint, token1Mint, isBaseToken0 } = sortTokenMintsLexicographically(
    baseMint,
    quoteMint
  );

  const [authPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault_and_lp_mint_auth_seed")],
    raydiumProgramId
  );

  const [poolStatePda] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("pool"),
      ammConfigPubkey.toBuffer(),
      token0Mint.toBuffer(),
      token1Mint.toBuffer(),
    ],
    raydiumProgramId
  );

  const [lpMintPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("pool_lp_mint"), poolStatePda.toBuffer()],
    raydiumProgramId
  );

  const [token0VaultPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("pool_vault"), poolStatePda.toBuffer(), token0Mint.toBuffer()],
    raydiumProgramId
  );

  const [token1VaultPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("pool_vault"), poolStatePda.toBuffer(), token1Mint.toBuffer()],
    raydiumProgramId
  );

  const [observationStatePda] = PublicKey.findProgramAddressSync(
    [Buffer.from("observation"), poolStatePda.toBuffer()],
    raydiumProgramId
  );

  return {
    raydiumProgramId,
    ammConfigPubkey,
    createPoolFeeReceiver,
    token0Mint,
    token1Mint,
    isBaseToken0,
    authPda,
    poolStatePda,
    lpMintPda,
    token0VaultPda,
    token1VaultPda,
    observationStatePda,
  };
}

export function encodeU64LE(value: bigint): Buffer {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64LE(value < BigInt(0) ? BigInt(0) : value, 0);
  return buf;
}

export function buildRaydiumCpmmInitializeInstruction(params: {
  creator: PublicKey;
  ammConfig: PublicKey;
  authority: PublicKey;
  poolState: PublicKey;
  token0Mint: PublicKey;
  token1Mint: PublicKey;
  lpMint: PublicKey;
  creatorToken0: PublicKey;
  creatorToken1: PublicKey;
  creatorLpToken: PublicKey;
  token0Vault: PublicKey;
  token1Vault: PublicKey;
  createPoolFee: PublicKey;
  observationState: PublicKey;
  token0Program: PublicKey;
  token1Program: PublicKey;
  raydiumProgramId: PublicKey;
  initAmount0: bigint;
  initAmount1: bigint;
  openTime: bigint;
}): TransactionInstruction {
  const data = Buffer.concat([
    RAYDIUM_CPMM_INITIALIZE_DISCRIMINATOR,
    encodeU64LE(params.initAmount0),
    encodeU64LE(params.initAmount1),
    encodeU64LE(params.openTime),
  ]);

  return new TransactionInstruction({
    programId: params.raydiumProgramId,
    keys: [
      { pubkey: params.creator, isSigner: true, isWritable: true },
      { pubkey: params.ammConfig, isSigner: false, isWritable: false },
      { pubkey: params.authority, isSigner: false, isWritable: false },
      { pubkey: params.poolState, isSigner: false, isWritable: true },
      { pubkey: params.token0Mint, isSigner: false, isWritable: false },
      { pubkey: params.token1Mint, isSigner: false, isWritable: false },
      { pubkey: params.lpMint, isSigner: false, isWritable: true },
      { pubkey: params.creatorToken0, isSigner: false, isWritable: true },
      { pubkey: params.creatorToken1, isSigner: false, isWritable: true },
      { pubkey: params.creatorLpToken, isSigner: false, isWritable: true },
      { pubkey: params.token0Vault, isSigner: false, isWritable: true },
      { pubkey: params.token1Vault, isSigner: false, isWritable: true },
      { pubkey: params.createPoolFee, isSigner: false, isWritable: true },
      { pubkey: params.observationState, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: params.token0Program, isSigner: false, isWritable: false },
      { pubkey: params.token1Program, isSigner: false, isWritable: false },
      { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data,
  });
}

export function buildRaydiumCpmmSwapBaseInputInstruction(params: {
  payer: PublicKey;
  authority: PublicKey;
  ammConfig: PublicKey;
  poolState: PublicKey;
  inputTokenAccount: PublicKey;
  outputTokenAccount: PublicKey;
  inputVault: PublicKey;
  outputVault: PublicKey;
  inputTokenProgram: PublicKey;
  outputTokenProgram: PublicKey;
  inputTokenMint: PublicKey;
  outputTokenMint: PublicKey;
  observationState: PublicKey;
  raydiumProgramId: PublicKey;
  amountIn: bigint;
  minimumAmountOut: bigint;
}): TransactionInstruction {
  const data = Buffer.concat([
    RAYDIUM_CPMM_SWAP_BASE_INPUT_DISCRIMINATOR,
    encodeU64LE(params.amountIn),
    encodeU64LE(params.minimumAmountOut),
  ]);

  return new TransactionInstruction({
    programId: params.raydiumProgramId,
    keys: [
      { pubkey: params.payer, isSigner: true, isWritable: false },
      { pubkey: params.authority, isSigner: false, isWritable: false },
      { pubkey: params.ammConfig, isSigner: false, isWritable: false },
      { pubkey: params.poolState, isSigner: false, isWritable: true },
      { pubkey: params.inputTokenAccount, isSigner: false, isWritable: true },
      { pubkey: params.outputTokenAccount, isSigner: false, isWritable: true },
      { pubkey: params.inputVault, isSigner: false, isWritable: true },
      { pubkey: params.outputVault, isSigner: false, isWritable: true },
      { pubkey: params.inputTokenProgram, isSigner: false, isWritable: false },
      { pubkey: params.outputTokenProgram, isSigner: false, isWritable: false },
      { pubkey: params.inputTokenMint, isSigner: false, isWritable: false },
      { pubkey: params.outputTokenMint, isSigner: false, isWritable: false },
      { pubkey: params.observationState, isSigner: false, isWritable: true },
    ],
    data,
  });
}

export function buildRaydiumCpmmWithdrawInstruction(params: {
  owner: PublicKey;
  authority: PublicKey;
  poolState: PublicKey;
  ownerLpToken: PublicKey;
  token0Account: PublicKey;
  token1Account: PublicKey;
  token0Vault: PublicKey;
  token1Vault: PublicKey;
  token0Mint: PublicKey;
  token1Mint: PublicKey;
  lpMint: PublicKey;
  token0Program: PublicKey;
  token1Program: PublicKey;
  raydiumProgramId: PublicKey;
  lpTokenAmount: bigint;
  minimumToken0Amount: bigint;
  minimumToken1Amount: bigint;
}): TransactionInstruction {
  const data = Buffer.concat([
    RAYDIUM_CPMM_WITHDRAW_DISCRIMINATOR,
    encodeU64LE(params.lpTokenAmount),
    encodeU64LE(params.minimumToken0Amount),
    encodeU64LE(params.minimumToken1Amount),
  ]);

  return new TransactionInstruction({
    programId: params.raydiumProgramId,
    keys: [
      { pubkey: params.owner, isSigner: true, isWritable: false },
      { pubkey: params.authority, isSigner: false, isWritable: false },
      { pubkey: params.poolState, isSigner: false, isWritable: true },
      { pubkey: params.ownerLpToken, isSigner: false, isWritable: true },
      { pubkey: params.token0Account, isSigner: false, isWritable: true },
      { pubkey: params.token1Account, isSigner: false, isWritable: true },
      { pubkey: params.token0Vault, isSigner: false, isWritable: true },
      { pubkey: params.token1Vault, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: params.token0Program, isSigner: false, isWritable: false },
      { pubkey: params.token1Program, isSigner: false, isWritable: false },
      { pubkey: params.token0Mint, isSigner: false, isWritable: false },
      { pubkey: params.token1Mint, isSigner: false, isWritable: false },
      { pubkey: params.lpMint, isSigner: false, isWritable: true },
      { pubkey: SPL_MEMO_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data,
  });
}
