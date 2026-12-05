import type { PerformanceProvider, WaypointType } from './contracts.js';

/**
 * Configuration du moteur — RACE_INTELLIGENCE §129 à §132, §195.
 *
 * Les valeurs numériques ne sont pas une vérité : la spec les laisse au
 * pilote et au backtest. beta.1 porte les valeurs prudentes décidées le
 * 2026-12-05, **non calibrées**, à revoir après le premier pilote. Changer un
 * seuil change `configVersion` ; changer une formule change
 * `algorithmVersion` (§131).
 */
export interface RaceIntelligenceConfig {
  readonly algorithmVersion: string;
  readonly configVersion: string;
  /** Jamais vrai tant que le gate de production n'est pas passé (§127). */
  readonly approvedForProduction: boolean;

  readonly privacy: {
    /** 10, non négociable en V1 ; ne descend jamais (§106). */
    readonly minGroupSize: number;
  };

  readonly coverageThresholds: {
    readonly partialMinPct: number;
    readonly goodMinPct: number;
  };

  readonly anchors: {
    readonly minPlanAnchorsTotal: number;
    readonly minPlanAnchorCoveragePct: number;
    readonly minPlanAnchorsPerWave: number;
    readonly minPlanAnchorsPerWaypoint: number;
  };

  readonly mapping: {
    readonly minQuantile: number;
    readonly maxQuantile: number;
    /** Ordre de choix du provider primaire. ITRA et UTMB ne sont jamais mélangés (§18). */
    readonly providerPreference: readonly PerformanceProvider[];
    /** Taille minimale de la cohorte d'un provider pour classer (§21). */
    readonly minProviderCohort: number;
  };

  /** Sémantique validée de chaque provider (§20). */
  readonly providers: Readonly<
    Record<PerformanceProvider, { readonly direction: 'higher_is_better' | 'lower_is_better' }>
  >;

  readonly uncertainty: {
    readonly plan: UncertaintyConfig;
    readonly performance: UncertaintyConfig;
    readonly generic: { readonly wideningFactor: number };
  };

  readonly flow: {
    readonly bucketMinutes: number;
    readonly zModel: number;
    readonly firstFlowQuantile: number;
    readonly coreStartQuantile: number;
    readonly coreEndQuantile: number;
    readonly mainEndQuantile: number;
    /** Les points qui méritent un flux (§75). */
    readonly waypointTypes: readonly WaypointType[];
  };

  readonly dispersion: {
    readonly minValues: number;
    readonly minCoveragePct: number;
    readonly lowMax: number;
    readonly mediumMax: number;
  };

  readonly cutoffs: {
    /** Part (marge < 30 min + au-delà) à partir de laquelle la barrière est à surveiller. */
    readonly watchThreshold: number;
    readonly highThreshold: number;
    /** Part au-delà seule qui suffit à rendre la sensibilité forte. */
    readonly highBeyondThreshold: number;
  };

  /**
   * RI15 — exposition aux Conditions (§85 à §90). Nul : la version ne calcule
   * aucune exposition (beta.1).
   */
  readonly weather: {
    /**
     * Une exposition se dit si au moins ce nombre de passages est attendu
     * dans la période : en dessous, elle ne sert pas la décision et
     * approcherait un petit groupe.
     */
    readonly minExpectedExposed: number;
    /**
     * §88 : l'exposition par tronçon, plus sensible aux hypothèses, à partir
     * de beta.3 seulement.
     */
    readonly segments: boolean;
  } | null;
}

export interface UncertaintyConfig {
  readonly minSeconds: number;
  readonly relativeToElapsed: number;
  readonly maxSeconds: number;
}

export const RACE_INTELLIGENCE_ALGORITHM_VERSION = 'race-intelligence-v1-beta.3';

/** beta.1 — décisions du 2026-12-05. Non calibrée. Sans exposition météo. */
export const RACE_INTELLIGENCE_BETA_1: RaceIntelligenceConfig = {
  algorithmVersion: 'race-intelligence-v1-beta.1',
  configVersion: 'ri-config-beta.1',
  approvedForProduction: false,
  privacy: { minGroupSize: 10 },
  coverageThresholds: { partialMinPct: 25, goodMinPct: 50 },
  anchors: {
    minPlanAnchorsTotal: 30,
    minPlanAnchorCoveragePct: 10,
    minPlanAnchorsPerWave: 10,
    minPlanAnchorsPerWaypoint: 10,
  },
  mapping: {
    minQuantile: 0.02,
    maxQuantile: 0.98,
    providerPreference: ['itra', 'utmb'],
    // Même seuil que la confidentialité : en dessous, un rang ne veut rien dire
    // et désignerait presque une personne.
    minProviderCohort: 10,
  },
  // ITRA Performance Index et UTMB Index : plus haut = meilleur.
  providers: {
    itra: { direction: 'higher_is_better' },
    utmb: { direction: 'higher_is_better' },
  },
  uncertainty: {
    plan: { minSeconds: 600, relativeToElapsed: 0.08, maxSeconds: 5400 },
    performance: { minSeconds: 900, relativeToElapsed: 0.12, maxSeconds: 7200 },
    generic: { wideningFactor: 1.5 },
  },
  flow: {
    bucketMinutes: 30,
    zModel: 1.64,
    firstFlowQuantile: 0.05,
    coreStartQuantile: 0.25,
    coreEndQuantile: 0.75,
    mainEndQuantile: 0.9,
    waypointTypes: ['aid_station', 'water', 'assistance', 'checkpoint', 'cutoff', 'finish'],
  },
  dispersion: { minValues: 10, minCoveragePct: 30, lowMax: 0.15, mediumMax: 0.3 },
  cutoffs: { watchThreshold: 0.1, highThreshold: 0.25, highBeyondThreshold: 0.1 },
  weather: null,
};

/**
 * beta.2 — RI15, 2026-12-05 : beta.1 plus l'exposition à la nuit. Non
 * calibrée. Le seuil d'exposition reprend celui de la confidentialité.
 */
export const RACE_INTELLIGENCE_BETA_2: RaceIntelligenceConfig = {
  ...RACE_INTELLIGENCE_BETA_1,
  algorithmVersion: 'race-intelligence-v1-beta.2',
  configVersion: 'ri-config-beta.2',
  weather: { minExpectedExposed: 10, segments: false },
};

/**
 * beta.3 — §87, §88, 2026-12-05 : beta.2 plus l'exposition par tronçon, entre
 * deux points dont le passage est estimé. Non calibrée ; même seuil
 * d'affichage. Les conditions par tronçon n'arrivent que flag allumé.
 */
export const RACE_INTELLIGENCE_BETA_3: RaceIntelligenceConfig = {
  ...RACE_INTELLIGENCE_BETA_2,
  algorithmVersion: RACE_INTELLIGENCE_ALGORITHM_VERSION,
  configVersion: 'ri-config-beta.3',
  weather: { minExpectedExposed: 10, segments: true },
};
