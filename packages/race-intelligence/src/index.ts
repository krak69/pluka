/**
 * @pluka/race-intelligence — moteur pur, déterministe, versionné.
 * docs/engines/RACE_INTELLIGENCE.md. Sans Next.js, sans Supabase, sans réseau.
 */
export * from './contracts.js';
export * from './config.js';
export { calculateRaceIntelligence, coverageLabelOf, productionAllowed } from './calculate.js';
export { applyRaceIntelligencePrivacyMask } from './privacy-mask.js';
export type {
  OrganizerSafeResult,
  SafeFlowBucket,
  SafeWaveSummary,
  SafeWaypointFlow,
} from './privacy-mask.js';
export { computeRaceIntelligenceInputHash, canonicalize } from './hash.js';
export { providerPercentiles } from './percentile.js';
export { empiricalQuantile, roundHalfAwayFromZero } from './math.js';
export { calculateWeatherExposure } from './weather.js';
export { calculateSegmentExposure, traversalOverlap } from './segments.js';
export { triangularCdf, triangularMass, halfWidthSeconds } from './kernels.js';
export {
  ACTUAL_BUCKET_MINUTES,
  RACE_INTELLIGENCE_BACKTEST_VERSION,
  actualMarginShares,
  backtestCutoff,
  backtestFlow,
  histogramOf,
  summarizeBacktest,
} from './backtest.js';
export type {
  ActualHistogram,
  BacktestSummary,
  CutoffBacktest,
  FlowBacktest,
  ForecastCutoffInput,
  ForecastFlowInput,
  MarginShares,
} from './backtest.js';
