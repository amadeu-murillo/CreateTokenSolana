"use client";

import React from "react";
import { Control, Controller } from "react-hook-form";
import {
  MODULAR_FEE_JITO_BUNDLE_SOL,
  MODULAR_FEE_JITO_MULTI_WALLET_SOL,
} from "@/lib/constants";
import type { GeneratedBuyerWallet } from "@/lib/solana/jitoBundler";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import styles from "@/components/TokenForm.module.css";
import type { TokenFormData } from "@/components/TokenForm";

export interface JitoBundlePanelProps {
  control: Control<TokenFormData>;
  enabled: boolean;
  isMultiWallet: boolean;
  multiWalletCount: number;
  onChangeMultiWalletCount: (count: number) => void;
  buyerWallets: GeneratedBuyerWallet[];
  buyerKeysDownloaded: boolean;
  onDownloadBuyerWalletsJson: () => void;
}

export default function JitoBundlePanel({
  control,
  enabled,
  isMultiWallet,
  multiWalletCount,
  onChangeMultiWalletCount,
  buyerWallets,
  buyerKeysDownloaded,
  onDownloadBuyerWalletsJson,
}: JitoBundlePanelProps) {
  return (
    <>
      <div className={styles.authorityOption}>
        <div className={styles.authorityText}>
          <Label htmlFor="jitoBundleToggle">
            ⚡ Lançamento Blindado Anti-Sniper (Jito Atomic Bundle: Mint + Pool + 1ª Compra) (+
            {isMultiWallet
              ? MODULAR_FEE_JITO_MULTI_WALLET_SOL.toFixed(2)
              : MODULAR_FEE_JITO_BUNDLE_SOL.toFixed(2)}{" "}
            SOL)
          </Label>
          <p>
            Executa Mint + Pool de Liquidez Raydium CPMM + Compra no Bloco Zero via Jito Block
            Engine para impedir front-running de bots MEV.
          </p>
        </div>
        <Controller
          name="jitoBundle.enabled"
          control={control}
          render={({ field }) => (
            <label className={styles.switch}>
              <input
                type="checkbox"
                id="jitoBundleToggle"
                checked={Boolean(field.value)}
                onChange={(e) => field.onChange(e.target.checked)}
              />
              <span className={styles.slider}></span>
            </label>
          )}
        />
      </div>

      {enabled && (
        <div
          className={styles.advancedContent}
          style={{
            marginTop: "0.85rem",
            padding: "1rem",
            borderRadius: "0.75rem",
            border: "1px solid rgba(153, 69, 255, 0.45)",
            background: "rgba(153, 69, 255, 0.08)",
          }}
        >
          <div className={styles.fieldGrid}>
            <div className={styles.field}>
              <Label htmlFor="jitoLiquiditySol">Liquidez Inicial no Pool (SOL)</Label>
              <Controller
                name="jitoBundle.liquiditySol"
                control={control}
                render={({ field }) => (
                  <Input
                    id="jitoLiquiditySol"
                    type="number"
                    step="0.1"
                    min={0.05}
                    {...field}
                    onChange={(e) => field.onChange(Number(e.target.value) || 0.5)}
                  />
                )}
              />
            </div>

            <div className={styles.field}>
              <Label htmlFor="jitoPoolSupplyPercent">% do Supply para o Pool</Label>
              <Controller
                name="jitoBundle.poolSupplyPercent"
                control={control}
                render={({ field }) => (
                  <Input
                    id="jitoPoolSupplyPercent"
                    type="number"
                    min={10}
                    max={100}
                    {...field}
                    onChange={(e) => field.onChange(Number(e.target.value) || 80)}
                  />
                )}
              />
            </div>

            <div className={styles.field}>
              <Label htmlFor="jitoFirstBuySol">Compra Total no Bloco Zero (SOL)</Label>
              <Controller
                name="jitoBundle.firstBuySol"
                control={control}
                render={({ field }) => (
                  <Input
                    id="jitoFirstBuySol"
                    type="number"
                    step="0.05"
                    min={0}
                    {...field}
                    onChange={(e) => field.onChange(Number(e.target.value) || 0)}
                  />
                )}
              />
            </div>

            <div className={styles.field}>
              <Label htmlFor="jitoTipSol">Gorjeta Validador Jito (0.001–0.01 SOL)</Label>
              <Controller
                name="jitoBundle.jitoTipSol"
                control={control}
                render={({ field }) => (
                  <Input
                    id="jitoTipSol"
                    type="number"
                    step="0.001"
                    min={0.001}
                    max={0.01}
                    {...field}
                    onChange={(e) => field.onChange(Number(e.target.value) || 0.002)}
                  />
                )}
              />
            </div>
          </div>

          <div
            style={{
              marginTop: "0.9rem",
              padding: "0.85rem",
              borderRadius: "0.65rem",
              background: "rgba(9, 9, 11, 0.72)",
              border: "1px solid rgba(20, 241, 149, 0.4)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.75rem",
                flexWrap: "wrap",
              }}
            >
              <div>
                <strong style={{ fontSize: "0.86rem", color: "#14f195" }}>
                  🛡️ Multi-Wallet Anti-Bubblemaps Buy (4–8 Wallets) (+
                  {MODULAR_FEE_JITO_MULTI_WALLET_SOL.toFixed(2)} SOL)
                </strong>
                <p
                  style={{
                    fontSize: "0.76rem",
                    color: "hsl(var(--muted-foreground))",
                    marginTop: "0.15rem",
                  }}
                >
                  Distribui a compra do Bloco Zero em 4 a 8 sub-carteiras independentes via{" "}
                  <code>swapBaseInput</code> oficial do Raydium CPMM.
                </p>
              </div>
              <Controller
                name="jitoBundle.isMultiWalletBundle"
                control={control}
                render={({ field }) => (
                  <label className={styles.switch}>
                    <input
                      type="checkbox"
                      checked={Boolean(field.value)}
                      onChange={(e) => field.onChange(e.target.checked)}
                    />
                    <span className={styles.slider}></span>
                  </label>
                )}
              />
            </div>

            {isMultiWallet && (
              <div style={{ marginTop: "0.75rem" }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: "0.75rem",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                    <span style={{ fontSize: "0.78rem" }}>Sub-Carteiras:</span>
                    {[4, 6, 8].map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => onChangeMultiWalletCount(cnt)}
                        style={{
                          padding: "0.28rem 0.65rem",
                          borderRadius: "0.45rem",
                          fontSize: "0.76rem",
                          fontWeight: 700,
                          border:
                            multiWalletCount === cnt
                              ? "1px solid #14f195"
                              : "1px solid rgba(255,255,255,0.2)",
                          background:
                            multiWalletCount === cnt
                              ? "rgba(20, 241, 149, 0.18)"
                              : "transparent",
                          color: multiWalletCount === cnt ? "#14f195" : "#e2e8f0",
                          cursor: "pointer",
                        }}
                      >
                        {cnt} Wallets
                      </button>
                    ))}
                  </div>

                  <Button
                    type="button"
                    onClick={onDownloadBuyerWalletsJson}
                    style={{
                      background: buyerKeysDownloaded
                        ? "rgba(20, 241, 149, 0.2)"
                        : "linear-gradient(135deg, #14f195 0%, #00d1ff 100%)",
                      color: buyerKeysDownloaded ? "#14f195" : "#09090b",
                      fontWeight: 800,
                      fontSize: "0.78rem",
                    }}
                  >
                    {buyerKeysDownloaded
                      ? "✓ Chaves Compradoras Baixadas (.JSON)"
                      : "⬇️ Baixar Chaves das Carteiras Compradoras (.JSON)"}
                  </Button>
                </div>

                <div
                  style={{
                    marginTop: "0.6rem",
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                    gap: "0.4rem",
                    fontSize: "0.74rem",
                    fontFamily: "monospace",
                  }}
                >
                  {buyerWallets.map((w) => (
                    <div
                      key={w.publicKey}
                      style={{
                        padding: "0.35rem 0.55rem",
                        borderRadius: "0.4rem",
                        background: "rgba(255,255,255,0.04)",
                        border: "1px solid rgba(255,255,255,0.1)",
                      }}
                    >
                      #{w.index}: {w.publicKey.slice(0, 5)}...{w.publicKey.slice(-4)} →{" "}
                      <strong style={{ color: "#14f195" }}>
                        {w.buyAmountSol.toFixed(3)} SOL
                      </strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
