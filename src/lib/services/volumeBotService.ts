import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  AccountLayout,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createCloseAccountInstruction,
  createSyncNativeInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddress,
  getMint,
} from "@solana/spl-token";
import bs58 from "bs58";
import { PRICING_SOL, computeSplit, formatSolAmount } from "@/config/pricing";
import { SolanaCluster, WSOL_MINT } from "@/lib/constants";
import { buildServiceFeeInstructions } from "./solanaHelpers";
import {
  buildRaydiumCpmmSwapBaseInputInstruction,
  deriveRaydiumCpmmPdas,
} from "./liquidityPoolService";

export type VolumeBotTierId = "starter100" | "growth300" | "trending750";

export interface VolumeBotPackageConfig {
  id: VolumeBotTierId;
  makersCount: number;
  subWalletCount: number;
  serviceFeeSol: number;
  recommendedWorkingCapitalSol: number;
  labelPt: string;
  labelEn: string;
  badge: string;
}

export const VOLUME_BOT_PACKAGES: Record<VolumeBotTierId, VolumeBotPackageConfig> = {
  starter100: {
    id: "starter100",
    makersCount: 100,
    subWalletCount: 5,
    serviceFeeSol: PRICING_SOL.volumeBotStarter100,
    recommendedWorkingCapitalSol: 0.25,
    labelPt: "Starter — 100 Makers Únicos",
    labelEn: "Starter — 100 Unique Makers",
    badge: `${formatSolAmount(PRICING_SOL.volumeBotStarter100)} SOL Fee`,
  },
  growth300: {
    id: "growth300",
    makersCount: 300,
    subWalletCount: 8,
    serviceFeeSol: PRICING_SOL.volumeBotGrowth300,
    recommendedWorkingCapitalSol: 0.5,
    labelPt: "Growth — 300 Makers Únicos",
    labelEn: "Growth — 300 Unique Makers",
    badge: `${formatSolAmount(PRICING_SOL.volumeBotGrowth300)} SOL Fee`,
  },
  trending750: {
    id: "trending750",
    makersCount: 750,
    subWalletCount: 12,
    serviceFeeSol: PRICING_SOL.volumeBotTrending750,
    recommendedWorkingCapitalSol: 1.0,
    labelPt: "Trending — 750 Makers (DexScreener Boost)",
    labelEn: "Trending — 750 Makers (DexScreener Boost)",
    badge: `${formatSolAmount(PRICING_SOL.volumeBotTrending750)} SOL Fee`,
  },
};

export interface EphemeralVolumeWallet {
  index: number;
  publicKey: string;
  secretKeyBase58: string;
  secretKeyArray: number[];
}

export function generateVolumeBotSubWallets(count: number): EphemeralVolumeWallet[] {
  const clamped = Math.min(Math.max(Math.round(count) || 5, 1), 20);
  const wallets: EphemeralVolumeWallet[] = [];

  for (let i = 0; i < clamped; i++) {
    const kp = Keypair.generate();
    wallets.push({
      index: i + 1,
      publicKey: kp.publicKey.toBase58(),
      secretKeyBase58: bs58.encode(kp.secretKey),
      secretKeyArray: Array.from(kp.secretKey),
    });
  }

  return wallets;
}

export function downloadVolumeKeysBackupJson(params: {
  tierId: VolumeBotTierId;
  tokenMint: string;
  network: SolanaCluster;
  wallets: EphemeralVolumeWallet[];
}): string {
  const timestamp = Date.now();
  const filename = `createtokensol-volume-keys-${timestamp}.json`;
  const pkg = VOLUME_BOT_PACKAGES[params.tierId];
  const split = computeSplit(pkg.serviceFeeSol);

  const backupPayload = {
    platform: "CreateTokenSolana (https://www.createtokensol.store)",
    module: "Non-Custodial Volume & Maker Booster Bot",
    packageId: params.tierId,
    targetMakers: pkg.makersCount,
    serviceFeeSol: pkg.serviceFeeSol,
    affiliateSplitSol: split.affiliateSol,
    devWalletSplitSol: split.devWalletSol,
    tokenMint: params.tokenMint,
    network: params.network,
    createdAt: new Date(timestamp).toISOString(),
    recoveryInstructions:
      "Import any secretKeyBase58 into Phantom/Solflare or use the 'Recover & Sweep All SOL to Main Wallet' button on https://www.createtokensol.store/volume-bot to sweep all remaining SOL back to your main wallet.",
    wallets: params.wallets,
  };

  if (typeof window !== "undefined") {
    const blob = new Blob([JSON.stringify(backupPayload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  return filename;
}

export async function buildVolumeBotActivationTransaction(params: {
  connection: Connection;
  userPublicKey: PublicKey;
  tierId: VolumeBotTierId;
  workingCapitalSol: number;
  subWalletPubkeys: PublicKey[];
  affiliate?: string | null;
}): Promise<{
  transaction: VersionedTransaction;
  blockhash: string;
  lastValidBlockHeight: number;
  serviceFeeSol: number;
  perWalletSol: number;
}> {
  const {
    connection,
    userPublicKey,
    tierId,
    workingCapitalSol,
    subWalletPubkeys,
    affiliate,
  } = params;

  const pkg = VOLUME_BOT_PACKAGES[tierId] || VOLUME_BOT_PACKAGES.starter100;
  const feeLamports = Math.round(pkg.serviceFeeSol * LAMPORTS_PER_SOL);
  const totalCapitalLamports = Math.max(
    subWalletPubkeys.length * 5_000_000,
    Math.round(workingCapitalSol * LAMPORTS_PER_SOL)
  );
  const perWalletLamports = Math.floor(
    totalCapitalLamports / Math.max(1, subWalletPubkeys.length)
  );

  const instructions: TransactionInstruction[] = [
    ComputeBudgetProgram.setComputeUnitLimit({
      units: Math.min(400_000, 100_000 + subWalletPubkeys.length * 15_000),
    }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 20_000 }),
    ...buildServiceFeeInstructions(userPublicKey, feeLamports, affiliate),
  ];

  for (const subPubkey of subWalletPubkeys) {
    instructions.push(
      SystemProgram.transfer({
        fromPubkey: userPublicKey,
        toPubkey: subPubkey,
        lamports: perWalletLamports,
      })
    );
  }

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const msgV0 = new TransactionMessage({
    payerKey: userPublicKey,
    recentBlockhash: blockhash,
    instructions,
  }).compileToV0Message();

  const transaction = new VersionedTransaction(msgV0);

  return {
    transaction,
    blockhash,
    lastValidBlockHeight,
    serviceFeeSol: pkg.serviceFeeSol,
    perWalletSol: Number((perWalletLamports / LAMPORTS_PER_SOL).toFixed(5)),
  };
}

async function sendAndConfirmSignedV0Tx(
  connection: Connection,
  vTx: VersionedTransaction,
  signer: Keypair
): Promise<string> {
  vTx.sign([signer]);
  const sig = await connection.sendRawTransaction(vTx.serialize(), {
    skipPreflight: false,
    maxRetries: 2,
  });
  const bh = await connection.getLatestBlockhash("confirmed");
  await connection.confirmTransaction(
    {
      signature: sig,
      blockhash: bh.blockhash,
      lastValidBlockHeight: bh.lastValidBlockHeight,
    },
    "confirmed"
  );
  return sig;
}

async function computeCpmmMinimumOut(params: {
  connection: Connection;
  inputVault: PublicKey;
  outputVault: PublicKey;
  amountIn: bigint;
  slippageBps: number;
}): Promise<bigint> {
  try {
    const [inAcc, outAcc] = await params.connection.getMultipleAccountsInfo(
      [params.inputVault, params.outputVault],
      "confirmed"
    );
    if (
      inAcc &&
      outAcc &&
      inAcc.data.length >= AccountLayout.span &&
      outAcc.data.length >= AccountLayout.span
    ) {
      const reserveIn = AccountLayout.decode(inAcc.data.subarray(0, AccountLayout.span)).amount;
      const reserveOut = AccountLayout.decode(outAcc.data.subarray(0, AccountLayout.span)).amount;
      if (reserveIn > BigInt(0) && reserveOut > BigInt(0)) {
        const expectedOut = (params.amountIn * reserveOut) / (reserveIn + params.amountIn);
        const keepBps = BigInt(Math.max(100, 10_000 - params.slippageBps));
        const minOut = (expectedOut * keepBps) / BigInt(10_000);
        if (minOut > BigInt(1)) return minOut;
      }
    }
  } catch {
    // Fallback below if vault read fails
  }
  return BigInt(1);
}

/**
 * Executes a round-trip Maker cycle (micro-buy WSOL -> Token followed by micro-sell Token -> WSOL)
 * from an ephemeral sub-wallet via Jupiter API v6 on Mainnet-Beta or direct Raydium CPMM swapBaseInput,
 * recycling working capital back to native SOL.
 */
export async function executeSubWalletMakerCycle(params: {
  connection: Connection;
  cluster: SolanaCluster;
  subWalletKeypair: Keypair;
  tokenMint: PublicKey;
  tokenProgramId: PublicKey;
  tradeAmountLamports: number;
  slippageBps?: number;
}): Promise<{
  signature: string;
  sellSignature?: string;
  routeUsed: "jupiter-v6" | "raydium-cpmm";
}> {
  const {
    connection,
    cluster,
    subWalletKeypair,
    tokenMint,
    tokenProgramId,
    tradeAmountLamports,
    slippageBps = 300,
  } = params;

  const safeLamports = Math.max(100_000, Math.round(tradeAmountLamports));
  const subPubkey = subWalletKeypair.publicKey;
  const subTokenAta = await getAssociatedTokenAddress(
    tokenMint,
    subPubkey,
    false,
    tokenProgramId
  );

  // 1. Try Jupiter v6 round-trip (buy + sell) on Mainnet-Beta
  if (cluster === "mainnet-beta") {
    try {
      const buyQuoteUrl = `https://quote-api.jup.ag/v6/quote?inputMint=${WSOL_MINT.toBase58()}&outputMint=${tokenMint.toBase58()}&amount=${safeLamports}&slippageBps=${slippageBps}`;
      const buyQuoteRes = await fetch(buyQuoteUrl, { signal: AbortSignal.timeout(8000) });
      if (buyQuoteRes.ok) {
        const buyQuote = await buyQuoteRes.json();
        const buySwapRes = await fetch("https://quote-api.jup.ag/v6/swap", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            quoteResponse: buyQuote,
            userPublicKey: subPubkey.toBase58(),
            wrapAndUnwrapSol: true,
            dynamicComputeUnitLimit: true,
          }),
        });

        if (buySwapRes.ok) {
          const buySwapJson = await buySwapRes.json();
          if (buySwapJson?.swapTransaction) {
            const buyTxBuf = Buffer.from(buySwapJson.swapTransaction, "base64");
            const buyTx = VersionedTransaction.deserialize(new Uint8Array(buyTxBuf));
            const buySig = await sendAndConfirmSignedV0Tx(connection, buyTx, subWalletKeypair);

            let sellSignature: string | undefined;
            try {
              const tokenAccInfo = await connection.getAccountInfo(subTokenAta, "confirmed");
              if (tokenAccInfo && tokenAccInfo.data.length >= AccountLayout.span) {
                const rawTokenBal = AccountLayout.decode(
                  tokenAccInfo.data.subarray(0, AccountLayout.span)
                ).amount;
                if (rawTokenBal > BigInt(0)) {
                  const sellQuoteUrl = `https://quote-api.jup.ag/v6/quote?inputMint=${tokenMint.toBase58()}&outputMint=${WSOL_MINT.toBase58()}&amount=${rawTokenBal.toString()}&slippageBps=${slippageBps}`;
                  const sellQuoteRes = await fetch(sellQuoteUrl, {
                    signal: AbortSignal.timeout(8000),
                  });
                  if (sellQuoteRes.ok) {
                    const sellQuote = await sellQuoteRes.json();
                    const sellSwapRes = await fetch("https://quote-api.jup.ag/v6/swap", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      signal: AbortSignal.timeout(8000),
                      body: JSON.stringify({
                        quoteResponse: sellQuote,
                        userPublicKey: subPubkey.toBase58(),
                        wrapAndUnwrapSol: true,
                        dynamicComputeUnitLimit: true,
                      }),
                    });
                    if (sellSwapRes.ok) {
                      const sellSwapJson = await sellSwapRes.json();
                      if (sellSwapJson?.swapTransaction) {
                        const sellTxBuf = Buffer.from(sellSwapJson.swapTransaction, "base64");
                        const sellTx = VersionedTransaction.deserialize(new Uint8Array(sellTxBuf));
                        sellSignature = await sendAndConfirmSignedV0Tx(
                          connection,
                          sellTx,
                          subWalletKeypair
                        );
                      }
                    }
                  }
                }
              }
            } catch {
              // Keep buySig recorded even if sell leg faces transient RPC/quote delay; sweep recovers remaining tokens
            }

            return { signature: buySig, sellSignature, routeUsed: "jupiter-v6" };
          }
        }
      }
    } catch {
      // Fall through to direct Raydium CPMM swapBaseInput
    }
  }

  // 2. Direct Raydium CPMM micro-buy followed by micro-sell + WSOL unwrap
  const pdas = deriveRaydiumCpmmPdas(tokenMint, WSOL_MINT, cluster);
  const subWsolAta = await getAssociatedTokenAddress(
    WSOL_MINT,
    subPubkey,
    false,
    TOKEN_PROGRAM_ID
  );

  const wsolVault = pdas.isBaseToken0 ? pdas.token1VaultPda : pdas.token0VaultPda;
  const baseVault = pdas.isBaseToken0 ? pdas.token0VaultPda : pdas.token1VaultPda;

  const minBuyOut = await computeCpmmMinimumOut({
    connection,
    inputVault: wsolVault,
    outputVault: baseVault,
    amountIn: BigInt(safeLamports),
    slippageBps,
  });

  const buyInstructions: TransactionInstruction[] = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 380_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 20_000 }),
    createAssociatedTokenAccountIdempotentInstruction(
      subPubkey,
      subWsolAta,
      subPubkey,
      WSOL_MINT,
      TOKEN_PROGRAM_ID
    ),
    createAssociatedTokenAccountIdempotentInstruction(
      subPubkey,
      subTokenAta,
      subPubkey,
      tokenMint,
      tokenProgramId
    ),
    SystemProgram.transfer({
      fromPubkey: subPubkey,
      toPubkey: subWsolAta,
      lamports: safeLamports,
    }),
    createSyncNativeInstruction(subWsolAta, TOKEN_PROGRAM_ID),
    buildRaydiumCpmmSwapBaseInputInstruction({
      payer: subPubkey,
      authority: pdas.authPda,
      ammConfig: pdas.ammConfigPubkey,
      poolState: pdas.poolStatePda,
      inputTokenAccount: subWsolAta,
      outputTokenAccount: subTokenAta,
      inputVault: wsolVault,
      outputVault: baseVault,
      inputTokenProgram: TOKEN_PROGRAM_ID,
      outputTokenProgram: tokenProgramId,
      inputTokenMint: WSOL_MINT,
      outputTokenMint: tokenMint,
      observationState: pdas.observationStatePda,
      raydiumProgramId: pdas.raydiumProgramId,
      amountIn: BigInt(safeLamports),
      minimumAmountOut: minBuyOut,
    }),
  ];

  const buyBh = await connection.getLatestBlockhash("confirmed");
  const buyTx = new VersionedTransaction(
    new TransactionMessage({
      payerKey: subPubkey,
      recentBlockhash: buyBh.blockhash,
      instructions: buyInstructions,
    }).compileToV0Message()
  );
  const signature = await sendAndConfirmSignedV0Tx(connection, buyTx, subWalletKeypair);

  // Sell leg (Token -> WSOL + close WSOL ATA back to SOL)
  let sellSignature: string | undefined;
  try {
    const tokenAccInfo = await connection.getAccountInfo(subTokenAta, "confirmed");
    if (tokenAccInfo && tokenAccInfo.data.length >= AccountLayout.span) {
      const rawTokenBal = AccountLayout.decode(
        tokenAccInfo.data.subarray(0, AccountLayout.span)
      ).amount;
      if (rawTokenBal > BigInt(0)) {
        const minSellOut = await computeCpmmMinimumOut({
          connection,
          inputVault: baseVault,
          outputVault: wsolVault,
          amountIn: rawTokenBal,
          slippageBps,
        });

        const sellInstructions: TransactionInstruction[] = [
          ComputeBudgetProgram.setComputeUnitLimit({ units: 380_000 }),
          ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 20_000 }),
          buildRaydiumCpmmSwapBaseInputInstruction({
            payer: subPubkey,
            authority: pdas.authPda,
            ammConfig: pdas.ammConfigPubkey,
            poolState: pdas.poolStatePda,
            inputTokenAccount: subTokenAta,
            outputTokenAccount: subWsolAta,
            inputVault: baseVault,
            outputVault: wsolVault,
            inputTokenProgram: tokenProgramId,
            outputTokenProgram: TOKEN_PROGRAM_ID,
            inputTokenMint: tokenMint,
            outputTokenMint: WSOL_MINT,
            observationState: pdas.observationStatePda,
            raydiumProgramId: pdas.raydiumProgramId,
            amountIn: rawTokenBal,
            minimumAmountOut: minSellOut,
          }),
          createCloseAccountInstruction(
            subWsolAta,
            subPubkey,
            subPubkey,
            [],
            TOKEN_PROGRAM_ID
          ),
        ];

        const sellBh = await connection.getLatestBlockhash("confirmed");
        const sellTx = new VersionedTransaction(
          new TransactionMessage({
            payerKey: subPubkey,
            recentBlockhash: sellBh.blockhash,
            instructions: sellInstructions,
          }).compileToV0Message()
        );
        sellSignature = await sendAndConfirmSignedV0Tx(connection, sellTx, subWalletKeypair);
      }
    }
  } catch {
    // Non-fatal; sweepAllSubWalletsToMainWallet recovers remaining tokens and rent
  }

  return { signature, sellSignature, routeUsed: "raydium-cpmm" };
}

/**
 * Sweeps all SOL, transfers any remaining non-zero token balances back to `mainWalletPubkey`,
 * and closes temporary ATAs (recovering ~0.00204 SOL rent per ATA) with post-confirmation accounting.
 */
export async function sweepAllSubWalletsToMainWallet(params: {
  connection: Connection;
  mainWalletPubkey: PublicKey;
  subWallets: EphemeralVolumeWallet[];
  onProgress?: (msg: string) => void;
}): Promise<{
  sweptCount: number;
  totalRecoveredSol: number;
  signatures: string[];
  errors: string[];
}> {
  const { connection, mainWalletPubkey, subWallets, onProgress } = params;
  const signatures: string[] = [];
  const errors: string[] = [];
  let sweptCount = 0;
  let totalRecoveredLamports = 0;

  for (let i = 0; i < subWallets.length; i++) {
    const sw = subWallets[i];
    const kp = Keypair.fromSecretKey(Uint8Array.from(sw.secretKeyArray));
    const subPubkey = kp.publicKey;

    onProgress?.(
      `Varrendo sub-carteira #${sw.index} (${subPubkey.toBase58().slice(0, 6)}...)...`
    );

    try {
      const [solBalance, splAccs, t22Accs] = await Promise.all([
        connection.getBalance(subPubkey, "confirmed"),
        connection.getParsedTokenAccountsByOwner(
          subPubkey,
          { programId: TOKEN_PROGRAM_ID },
          "confirmed"
        ),
        connection.getParsedTokenAccountsByOwner(
          subPubkey,
          { programId: TOKEN_2022_PROGRAM_ID },
          "confirmed"
        ),
      ]);

      const instructions: TransactionInstruction[] = [];
      let walletRecoveredLamports = 0;

      const processTokenAccounts = async (
        accounts: typeof splAccs.value,
        tokenProgramId: PublicKey
      ) => {
        for (const acc of accounts) {
          const info = acc.account.data.parsed?.info;
          const rawAmount = BigInt(String(info?.tokenAmount?.amount ?? "0"));
          const decimals = Number(info?.tokenAmount?.decimals ?? 0);
          const mintStr = String(info?.mint ?? "");
          const isWsol = mintStr === WSOL_MINT.toBase58();

          if (rawAmount > BigInt(0) && !isWsol && mintStr) {
            try {
              const mintPk = new PublicKey(mintStr);
              const mainDestAta = await getAssociatedTokenAddress(
                mintPk,
                mainWalletPubkey,
                false,
                tokenProgramId
              );
              const mintInfo = await getMint(connection, mintPk, "confirmed", tokenProgramId);
              instructions.push(
                createAssociatedTokenAccountIdempotentInstruction(
                  subPubkey,
                  mainDestAta,
                  mainWalletPubkey,
                  mintPk,
                  tokenProgramId
                ),
                createTransferCheckedInstruction(
                  acc.pubkey,
                  mintPk,
                  mainDestAta,
                  subPubkey,
                  rawAmount,
                  mintInfo.decimals ?? decimals,
                  [],
                  tokenProgramId
                )
              );
            } catch {
              // Skip non-transferable or frozen token accounts; still recover native SOL below
              continue;
            }
          }

          if (rawAmount === BigInt(0) || isWsol || tokenProgramId.equals(TOKEN_PROGRAM_ID)) {
            walletRecoveredLamports += acc.account.lamports;
            instructions.push(
              createCloseAccountInstruction(
                acc.pubkey,
                mainWalletPubkey,
                subPubkey,
                [],
                tokenProgramId
              )
            );
          }
        }
      };

      await processTokenAccounts(splAccs.value, TOKEN_PROGRAM_ID);
      await processTokenAccounts(t22Accs.value, TOKEN_2022_PROGRAM_ID);

      const transferableSolLamports = Math.max(0, solBalance - 5_000);
      if (transferableSolLamports > 0) {
        walletRecoveredLamports += transferableSolLamports;
        instructions.push(
          SystemProgram.transfer({
            fromPubkey: subPubkey,
            toPubkey: mainWalletPubkey,
            lamports: transferableSolLamports,
          })
        );
      }

      if (instructions.length === 0) continue;

      const { blockhash, lastValidBlockHeight } =
        await connection.getLatestBlockhash("confirmed");
      const msgV0 = new TransactionMessage({
        payerKey: subPubkey,
        recentBlockhash: blockhash,
        instructions,
      }).compileToV0Message();

      const tx = new VersionedTransaction(msgV0);
      tx.sign([kp]);

      const sig = await connection.sendRawTransaction(tx.serialize(), {
        skipPreflight: false,
        maxRetries: 2,
      });

      await connection.confirmTransaction(
        {
          signature: sig,
          blockhash,
          lastValidBlockHeight,
        },
        "confirmed"
      );

      // Only count recovered lamports after transaction confirms on-chain
      totalRecoveredLamports += walletRecoveredLamports;
      signatures.push(sig);
      sweptCount++;
    } catch (err) {
      errors.push(
        `Sub-wallet #${sw.index}: ${err instanceof Error ? err.message : "Sweep failed"}`
      );
    }
  }

  return {
    sweptCount,
    totalRecoveredSol: Number((totalRecoveredLamports / LAMPORTS_PER_SOL).toFixed(6)),
    signatures,
    errors,
  };
}
