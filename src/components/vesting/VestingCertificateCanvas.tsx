"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";

export interface StoredVestingLock {
  escrowAddress: string;
  escrowSeed: string;
  mint: string;
  symbol: string;
  amountUi: string;
  unlockUnix: number;
  beneficiary: string;
  creator?: string;
  signature: string;
  network: string;
  createdAt: number;
}

export default function VestingCertificateCanvas({
  lock,
  explorerUrl,
}: {
  lock: StoredVestingLock;
  explorerUrl: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;

    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
    bgGrad.addColorStop(0, "#070B19");
    bgGrad.addColorStop(0.5, "#11162B");
    bgGrad.addColorStop(1, "#06231D");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const borderGrad = ctx.createLinearGradient(0, 0, w, 0);
    borderGrad.addColorStop(0, "#14F195");
    borderGrad.addColorStop(0.5, "#00D1FF");
    borderGrad.addColorStop(1, "#9945FF");
    ctx.strokeStyle = borderGrad;
    ctx.lineWidth = 6;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    ctx.fillStyle = "rgba(20, 241, 149, 0.16)";
    ctx.fillRect(54, 46, 560, 44);
    ctx.strokeStyle = "#14F195";
    ctx.lineWidth = 2;
    ctx.strokeRect(54, 46, 560, 44);

    ctx.fillStyle = "#14F195";
    ctx.font = "bold 18px Inter, sans-serif";
    ctx.fillText("🔒 VERIFIED ON-CHAIN TOKEN LOCK CERTIFICATE", 74, 74);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 34px Inter, sans-serif";
    ctx.fillText("Verified On-Chain Token Lock Certificate", 54, 140);

    ctx.fillStyle = "#14F195";
    ctx.font = "bold 40px monospace";
    ctx.fillText(
      `LOCKED ${Number(lock.amountUi).toLocaleString("en-US")} $${lock.symbol}`,
      54,
      198
    );

    ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
    ctx.fillRect(54, 224, w - 108, 210);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(54, 224, w - 108, 210);

    const shortMint = `${lock.mint.slice(0, 12)}...${lock.mint.slice(-10)}`;
    const shortEscrow = `${lock.escrowAddress.slice(0, 12)}...${lock.escrowAddress.slice(-10)}`;
    const shortSig = `${lock.signature.slice(0, 16)}...${lock.signature.slice(-12)}`;
    const unlockStr = new Date(lock.unlockUnix * 1000).toUTCString();

    ctx.fillStyle = "#94A3B8";
    ctx.font = "600 17px Inter, sans-serif";
    ctx.fillText("Token / LP Mint:", 78, 266);
    ctx.fillText("Escrow Vault Account:", 78, 306);
    ctx.fillText("Unlock Date (UTC):", 78, 346);
    ctx.fillText("Memo TX Signature:", 78, 386);
    ctx.fillText("Beneficiary Wallet:", 78, 420);

    ctx.fillStyle = "#00D1FF";
    ctx.font = "bold 18px monospace";
    ctx.fillText(shortMint, 290, 266);
    ctx.fillStyle = "#F8FAFC";
    ctx.fillText(`${shortEscrow} (seed: ${lock.escrowSeed})`, 290, 306);
    ctx.fillStyle = "#14F195";
    ctx.fillText(unlockStr, 290, 346);
    ctx.fillStyle = "#C4B5FD";
    ctx.fillText(shortSig, 290, 386);
    ctx.fillStyle = "#E2E8F0";
    ctx.fillText(
      `${lock.beneficiary.slice(0, 10)}...${lock.beneficiary.slice(-8)}`,
      290,
      420
    );

    ctx.fillStyle = "#A78BFA";
    ctx.font = "bold 17px Inter, sans-serif";
    ctx.fillText(
      "Verified On-Chain via SPL Memo Program · https://www.createtokensol.store/vesting",
      54,
      482
    );
  }, [lock]);

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.download = `verified-token-lock-${lock.symbol.toLowerCase()}-${lock.unlockUnix}.png`;
    link.href = dataUrl;
    link.click();
  };

  return (
    <div
      style={{
        marginTop: "1rem",
        padding: "1rem",
        borderRadius: "0.85rem",
        border: "1px solid rgba(20, 241, 149, 0.4)",
        background: "rgba(9, 9, 11, 0.8)",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "0.75rem",
          flexWrap: "wrap",
          gap: "0.5rem",
        }}
      >
        <strong style={{ color: "#14f195" }}>
          🏆 Verified On-Chain Token Lock Certificate
        </strong>
        <a
          href={explorerUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: "#14f195", fontSize: "0.82rem", textDecoration: "underline" }}
        >
          Ver no Solscan ↗
        </a>
      </div>

      <canvas
        ref={canvasRef}
        width={960}
        height={510}
        style={{ width: "100%", height: "auto", borderRadius: "0.65rem" }}
      />

      <div style={{ display: "flex", gap: "0.65rem", marginTop: "0.75rem", flexWrap: "wrap" }}>
        <Button type="button" onClick={handleDownloadPng}>
          ⬇️ Baixar Certificado PNG
        </Button>
      </div>
    </div>
  );
}
