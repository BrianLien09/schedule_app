'use client';

import Link from 'next/link';
import { m } from 'motion/react';
import type { StockHolding } from '@/data/expenses';
import type { UseStockQuotesResult } from '@/hooks/useStockQuotes';
import { useCountUp } from '@/hooks/useCountUp';
import { signedMoney, trendClass } from '@/components/expense/StockPortfolio';
import { ChevronRightIcon, TrendingUpIcon } from '@/components/shared/Icons';
import { formatMoney, formatSignedPercent, summarizePortfolio, valuateHolding } from '@/utils/expenses';
import { applyQuote, dayProfit } from '@/utils/stocks';
import { SPRING_SNAPPY } from '@/lib/motion';
import styles from './Assets.module.css';

interface StockSummaryCardProps {
  holdings: StockHolding[];
  live: UseStockQuotesResult;
}

/** 資產頁只留股票的結論：值多少、賺賠多少；要看行情就點進股票頁 */
export default function StockSummaryCard({ holdings, live }: StockSummaryCardProps) {
  // ========== 估值 ==========
  const portfolio = summarizePortfolio(
    holdings.map((holding) => valuateHolding(applyQuote(holding, live.quotes.get(holding.symbol)))),
  );
  const today = live.quotes.size > 0
    ? holdings.reduce((sum, holding) => sum + dayProfit(holding, live.quotes.get(holding.symbol)), 0)
    : null;
  const animatedValue = useCountUp(portfolio.value);

  // ========== 畫面 ==========
  return (
    <m.div className="page-section-enter page-section-enter-delay-2" whileHover={{ y: -2 }} whileTap={{ scale: 0.985 }} transition={SPRING_SNAPPY}>
      <Link href="/tools/stocks" className={styles.stockCard}>
        <span className={styles.stockIcon}><TrendingUpIcon size={22} /></span>
        <span className={styles.stockMain}>
          <span className={styles.stockLabel}>股票市值</span>
          {holdings.length > 0 ? (
            <>
              <strong>{formatMoney(animatedValue)}</strong>
              <span>
                損益 <span className={trendClass(portfolio.profit)}>{signedMoney(portfolio.profit)}（{formatSignedPercent(portfolio.profitRatio)}）</span>
                {today !== null && <>・今日 <span className={trendClass(today)}>{signedMoney(today)}</span></>}
              </span>
            </>
          ) : (
            <span>還沒有持股，到股票頁新增或查行情</span>
          )}
        </span>
        <ChevronRightIcon size={20} />
      </Link>
    </m.div>
  );
}
