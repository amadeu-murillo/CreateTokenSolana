"use client";

import { useEffect, useRef } from "react";
import { useLanguage } from "@/context/LanguageContext";
import styles from "@/app/burn/Burn.module.css";

export interface LastBurnReceipt {
  mode: "burn" | "burn-and-earn";
  displayName: string;
  symbol: string;
  mint: string;
  burnedAmount: number;
  remainingBalance: number;
  signature: string;
  nftMint?: string | null;
  timestamp: string;
}

export default function BurnCertificateCanvas({
  receipt,
  explorerUrl,
}: {
  receipt: LastBurnReceipt;
  explorerUrl: string;
}) {
  const { t, locale } = useLanguage();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;

    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
    bgGrad.addColorStop(0, "#080D1E");
    bgGrad.addColorStop(0.5, "#13112C");
    bgGrad.addColorStop(1, "#06231D");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const borderGrad = ctx.createLinearGradient(0, 0, w, 0);
    borderGrad.addColorStop(0, "#9945FF");
    borderGrad.addColorStop(0.5, "#00D1FF");
    borderGrad.addColorStop(1, "#14F195");
    ctx.strokeStyle = borderGrad;
    ctx.lineWidth = 6;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    ctx.fillStyle = "rgba(20, 241, 149, 0.16)";
    ctx.fillRect(54, 48, 560, 44);
    ctx.strokeStyle = "#14F195";
    ctx.lineWidth = 2;
    ctx.strokeRect(54, 48, 560, 44);

    ctx.fillStyle = "#14F195";
    ctx.font = "bold 19px Inter, sans-serif";
    ctx.fillText(
      receipt.mode === "burn-and-earn"
        ? "🔒 LP LOCKED (BURN & EARN) · DEXSCREENER VERIFIED"
        : "🔥 100% BURNED & VERIFIED ON-CHAIN",
      74,
      77
    );

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 34px Inter, sans-serif";
    ctx.fillText(
      receipt.mode === "burn-and-earn"
        ? "BURN & EARN LP LOCK CERTIFICATE"
        : "LP BURN / RUG-PROOF CERTIFICATE",
      54,
      145
    );

    ctx.fillStyle = receipt.mode === "burn-and-earn" ? "#14F195" : "#FF4D8D";
    ctx.font = "bold 42px monospace";
    ctx.fillText(
      `${receipt.mode === "burn-and-earn" ? "LOCKED " : "-"}${receipt.burnedAmount.toLocaleString(
        "en-US"
      )} ${receipt.symbol}`,
      54,
      208
    );

    ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
    ctx.fillRect(54, 240, w - 108, 195);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.15)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(54, 240, w - 108, 195);

    const shortMint = `${receipt.mint.slice(0, 12)}...${receipt.mint.slice(-10)}`;
    const shortSig = `${receipt.signature.slice(0, 16)}...${receipt.signature.slice(-14)}`;

    ctx.fillStyle = "#94A3B8";
    ctx.font = "600 18px Inter, sans-serif";
    ctx.fillText("Asset / Token:", 80, 282);
    ctx.fillText("Mint Address:", 80, 326);
    ctx.fillText("Solscan TX:", 80, 370);
    ctx.fillText(receipt.nftMint ? "Fee Harvest NFT:" : "Timestamp (UTC):", 80, 412);

    ctx.fillStyle = "#F8FAFC";
    ctx.font = "bold 19px monospace";
    ctx.fillText(`${receipt.displayName} (${receipt.symbol})`, 280, 282);
    ctx.fillStyle = "#00D1FF";
    ctx.fillText(shortMint, 280, 326);
    ctx.fillStyle = "#14F195";
    ctx.fillText(shortSig, 280, 370);
    ctx.fillStyle = "#E2E8F0";
    ctx.fillText(
      receipt.nftMint
        ? `${receipt.nftMint.slice(0, 14)}...${receipt.nftMint.slice(-10)}`
        : receipt.timestamp,
      280,
      412
    );

    ctx.strokeStyle = "#14F195";
    ctx.lineWidth = 2;
    ctx.strokeRect(w - 190, 265, 110, 110);
    ctx.fillStyle = "#14F195";
    ctx.font = "bold 11px monospace";
    ctx.fillText("SOLSCAN TX", w - 172, 315);
    ctx.fillText("VERIFIED ✓", w - 170, 335);

    ctx.fillStyle = "#A78BFA";
    ctx.font = "bold 18px Inter, sans-serif";
    ctx.fillText(
      "Verified by CreateTokenSolana · https://www.createtokensol.store",
      54,
      485
    );
  }, [receipt]);

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.download = `${receipt.mode}-${receipt.symbol.toLowerCase()}-${Date.now()}.png`;
    link.href = dataUrl;
    link.click();
  };

  const burnActionLabel = (() => {
    const isLock = receipt.mode === "burn-and-earn";
    switch (locale) {
      case "pt":
      case "pt-BR":
        return isLock
          ? "Acabei de trancar permanentemente (Burn & Earn)"
          : "Acabei de queimar permanentemente";
      case "es":
        return isLock
          ? "Acabo de bloquear permanentemente (Burn & Earn)"
          : "Acabo de quemar permanentemente";
      case "ru":
        return isLock
          ? "Только что навсегда заблокировал (Burn & Earn)"
          : "Только что навсегда сжег";
      case "zh":
        return isLock
          ? "刚刚在链上永久锁定 (Burn & Earn)"
          : "刚刚在链上永久销毁";
      case "en":
      default:
        return isLock
          ? "Just permanently locked (Burn & Earn)"
          : "Just permanently burned";
    }
  })();

  const shareText = encodeURIComponent(
    `🔥 ${burnActionLabel} ${receipt.burnedAmount.toLocaleString(
      "en-US"
    )} $${receipt.symbol} on Solana!\n\n✅ 100% VERIFIED ON-CHAIN\n🪙 Mint: ${receipt.mint.slice(
      0,
      8
    )}...${receipt.mint.slice(-6)}\n🔗 Solscan: ${explorerUrl}\n🚀 Via @CreateTokenSols https://www.createtokensol.store`
  );
  const shareUrl = `https://twitter.com/intent/tweet?text=${shareText}`;

  return (
    <div className={styles.certificateContainer}>
      <div className={styles.certificateHeader}>
        <strong>{t.burnPage.certHeaderTitle}</strong>
        <a
          href={explorerUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{ fontSize: "0.8rem", color: "#14f195", textDecoration: "underline" }}
        >
          {t.common.viewOnSolscan}
        </a>
      </div>

      <canvas
        ref={canvasRef}
        width={960}
        height={520}
        className={styles.certificateCanvas}
      />

      <div className={styles.certificateActions}>
        <button type="button" onClick={handleDownloadPng} className={styles.downloadPngBtn}>
          {t.burnPage.downloadPngBtn}
        </button>
        <a
          href={shareUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={styles.shareXBtn}
        >
          {t.burnPage.shareXBtn}
        </a>
      </div>
    </div>
  );
}
