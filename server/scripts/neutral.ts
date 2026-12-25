/**
 * Import for tests that count exact XP and prices: characters without a chosen race are human, and humans learn faster (+5% XP) and are
 * liked by their own kingdom (−5% prices). Both are switched off here; races and reputation have their own tests.
 */
import { RACE_PERKS, REP_RANKS } from '../../shared/index';

RACE_PERKS.learner.v = 0;
for (const r of REP_RANKS) if (r.price < 1) r.price = 1;
