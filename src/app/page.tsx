"use client";

import React from "react";
import Link from "next/link";
import TokenForm from "@/components/TokenForm";
import CostSummary from "@/components/CostSummary";
import { useCluster } from "@/context/WalletContext";
import { useLanguage } from "@/context/LanguageContext";
import homeStyles from "./Home.module.css";
import {
  DollarSign,
  HelpCircle,
  ShieldCheck,
  Layers,
  Flame,
  Send,
  Settings,
  Coins,
  Lock,
  TrendingUp,
} from "lucide-react";

export default function Home() {
  const { cluster } = useCluster();
  const { t, locale } = useLanguage();
  const isDevnet = cluster === "devnet";
  const localePrefix =
    locale === "en" ? "" : locale === "pt-BR" ? "/pt-br" : `/${locale}`;

  const ecosystemTools = [
    {
      icon: <Layers size={24} />,
      title: t.nav.liquidityPool,
      description: t.home.ecosystemDesc.liquidityPool,
      href: `${localePrefix}/add-liquidity`,
    },
    {
      icon: <Flame size={24} />,
      title: t.nav.burn,
      description: t.home.ecosystemDesc.burn,
      href: `${localePrefix}/burn`,
    },
    {
      icon: <Coins size={24} />,
      title: t.nav.reclaim,
      description: t.home.ecosystemDesc.reclaim,
      href: `${localePrefix}/reclaim`,
    },
    {
      icon: <Lock size={24} />,
      title: t.nav.vesting,
      description: t.home.ecosystemDesc.vesting,
      href: `${localePrefix}/vesting`,
    },
    {
      icon: <TrendingUp size={24} />,
      title: t.nav.volumeBot,
      description: t.home.ecosystemDesc.volumeBot,
      href: `${localePrefix}/volume-bot`,
    },
    {
      icon: <Send size={24} />,
      title: t.nav.airdrop,
      description: t.home.ecosystemDesc.airdrop,
      href: `${localePrefix}/airdrop`,
    },
    {
      icon: <Settings size={24} />,
      title: t.nav.manage,
      description: t.home.ecosystemDesc.manage,
      href: `${localePrefix}/dashboard`,
    },
    {
      icon: <DollarSign size={24} />,
      title: t.nav.affiliates,
      description: t.home.ecosystemDesc.affiliates,
      href: `${localePrefix}/affiliates`,
    },
    {
      icon: <ShieldCheck size={24} />,
      title: t.nav.docs,
      description: t.home.ecosystemDesc.docs,
      href: `${localePrefix}/documentacao`,
    },
  ];

  return (
    <div className={homeStyles.pageContainer}>
      <header className={homeStyles.header}>
        <div
          className={homeStyles.clusterBanner}
          style={{
            borderColor: isDevnet ? "rgba(245, 158, 11, 0.55)" : "rgba(20, 241, 149, 0.45)",
            background: isDevnet ? "rgba(245, 158, 11, 0.14)" : "rgba(20, 241, 149, 0.1)",
            color: isDevnet ? "#fbbf24" : "#14f195",
          }}
        >
          <span>{isDevnet ? t.home.heroBadgeDevnet : t.home.heroBadgeMainnet}</span>
        </div>
        <h1 className={homeStyles.title}>{t.home.heroTitle}</h1>
        <p className={homeStyles.description}>{t.home.heroSubtitle}</p>
      </header>

      <div className={homeStyles.grid} id="create-form">
        <div className={homeStyles.formContainer}>
          <TokenForm />
        </div>

        <aside className={homeStyles.sidebar}>
          <div className={homeStyles.infoContainer}>
            <div className={homeStyles.sidebarSection}>
              <h3 className={homeStyles.sidebarTitle}>
                <DollarSign size={22} /> {t.home.costSummaryTitle}
              </h3>
              <CostSummary operation="createToken" />
            </div>

            <div className={homeStyles.sidebarSection}>
              <h3 className={homeStyles.sidebarTitle}>
                <HelpCircle size={22} /> {t.home.quickGuideTitle}
              </h3>
              {t.home.quickGuide.map((item, index) => (
                <div key={index} className={homeStyles.infoItem}>
                  <p className={homeStyles.infoTitle}>{item.title}</p>
                  <p className={homeStyles.infoDescription}>{item.description}</p>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {/* Ecosystem Suite Section */}
      <section className={homeStyles.featuresSection}>
        <h2 className={homeStyles.sectionTitle}>{t.home.suiteTitle}</h2>
        <p className={homeStyles.sectionDescription}>{t.home.suiteSubtitle}</p>
        <div className={homeStyles.featuresGrid}>
          {ecosystemTools.map((tool) => (
            <Link key={tool.href} href={tool.href}>
              <div className={homeStyles.featureCard}>
                <div className={homeStyles.featureIcon}>{tool.icon}</div>
                <h3>{tool.title}</h3>
                <p>{tool.description}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
