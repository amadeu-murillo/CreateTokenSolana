"use client";

import React from "react";
import { MODULAR_FEE_VANITY_MINT_SOL } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import styles from "@/components/TokenForm.module.css";

export interface VanityMintPanelProps {
  vanityEnabled: boolean;
  onToggleVanity: (enabled: boolean) => void;
  vanityMode: "prefix" | "suffix";
  onChangeMode: (mode: "prefix" | "suffix") => void;
  vanityPattern: string;
  onChangePattern: (pattern: string) => void;
  vanityCaseSensitive: boolean;
  onChangeCaseSensitive: (cs: boolean) => void;
  vanitySearching: boolean;
  vanityValidation: { valid: boolean; error?: string };
  vanityStats: {
    tested: number;
    keysPerSecond: number;
    estimatedSeconds: number;
  } | null;
  vanityFound: {
    publicKey: string;
    secretKey: number[];
    charLength: number;
  } | null;
  onStartSearch: () => void;
  onStopSearch: () => void;
}

export default function VanityMintPanel({
  vanityEnabled,
  onToggleVanity,
  vanityMode,
  onChangeMode,
  vanityPattern,
  onChangePattern,
  vanityCaseSensitive,
  onChangeCaseSensitive,
  vanitySearching,
  vanityValidation,
  vanityStats,
  vanityFound,
  onStartSearch,
  onStopSearch,
}: VanityMintPanelProps) {
  return (
    <>
      <div className={styles.authorityOption} style={{ marginTop: "0.75rem" }}>
        <div className={styles.authorityText}>
          <Label htmlFor="vanityMintToggle">
            ✨ Endereço de Contrato Personalizado (Vanity Mint Address)
          </Label>
          <p>
            1 a 2 caracteres: <strong>Grátis (+0.00 SOL)</strong> · 3 a 4 caracteres:{" "}
            <strong>+{MODULAR_FEE_VANITY_MINT_SOL.toFixed(2)} SOL</strong> (gerado localmente via
            Web Worker).
          </p>
        </div>
        <label className={styles.switch}>
          <input
            type="checkbox"
            id="vanityMintToggle"
            checked={vanityEnabled}
            onChange={(e) => onToggleVanity(e.target.checked)}
          />
          <span className={styles.slider}></span>
        </label>
      </div>

      {vanityEnabled && (
        <div
          className={styles.advancedContent}
          style={{
            padding: "1rem",
            borderRadius: "0.75rem",
            border: "1px solid rgba(20, 241, 149, 0.35)",
            background: "rgba(9, 9, 11, 0.65)",
          }}
        >
          <div className={styles.fieldGrid}>
            <div className={styles.field}>
              <Label>Posição dos Caracteres</Label>
              <div className={styles.segmentedControl}>
                <button
                  type="button"
                  className={vanityMode === "prefix" ? styles.active : ""}
                  onClick={() => onChangeMode("prefix")}
                >
                  Começa com (Prefix)
                </button>
                <button
                  type="button"
                  className={vanityMode === "suffix" ? styles.active : ""}
                  onClick={() => onChangeMode("suffix")}
                >
                  Termina com (Suffix)
                </button>
              </div>
            </div>

            <div className={styles.field}>
              <Label htmlFor="vanityPattern">
                Caracteres Base58 (1–2 Grátis | 3–4: +0.05 SOL)
              </Label>
              <Input
                id="vanityPattern"
                placeholder="Ex: sol, pump, ai"
                maxLength={4}
                value={vanityPattern}
                onChange={(e) => onChangePattern(e.target.value)}
              />
            </div>
          </div>

          {!vanityValidation.valid && (
            <p className={styles.error} style={{ marginTop: "0.4rem" }}>
              ⚠️ {vanityValidation.error}
            </p>
          )}

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "0.75rem",
              marginTop: "0.75rem",
            }}
          >
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.45rem",
                fontSize: "0.82rem",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={vanityCaseSensitive}
                onChange={(e) => onChangeCaseSensitive(e.target.checked)}
              />
              <span>Diferenciar Maiúsculas/Minúsculas (Case-Sensitive)</span>
            </label>

            <div style={{ display: "flex", gap: "0.5rem" }}>
              {vanitySearching ? (
                <Button type="button" className="secondary" onClick={onStopSearch}>
                  ⏹ Parar Busca
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={onStartSearch}
                  disabled={!vanityPattern.trim() || !vanityValidation.valid}
                >
                  🔍 Gerar Endereço Vanity
                </Button>
              )}
            </div>
          </div>

          {vanityStats && vanitySearching && (
            <p className={styles.fieldDescription} style={{ marginTop: "0.55rem" }}>
              ⚡ Testados: <strong>{vanityStats.tested.toLocaleString()}</strong> chaves ·
              Velocidade: <strong>{vanityStats.keysPerSecond.toLocaleString()} chaves/s</strong> ·
              Tempo est.: ~{vanityStats.estimatedSeconds}s
            </p>
          )}

          {vanityFound && (
            <div
              style={{
                marginTop: "0.65rem",
                padding: "0.6rem 0.85rem",
                borderRadius: "0.5rem",
                background: "rgba(20, 241, 149, 0.14)",
                border: "1px solid rgba(20, 241, 149, 0.45)",
                color: "#14f195",
                fontSize: "0.8rem",
                fontFamily: "monospace",
                wordBreak: "break-all",
              }}
            >
              ✓ Vanity Mint Encontrado ({vanityFound.charLength <= 2 ? "Grátis" : "+0.05 SOL"}):{" "}
              <strong>{vanityFound.publicKey}</strong>
            </div>
          )}
        </div>
      )}
    </>
  );
}
