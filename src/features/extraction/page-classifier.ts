import type {PageSectionType} from '../../types/extraction';

/**
 * Classifies an AgriStack registration PDF page based on multi-signal textual clues.
 * Does not assume a fixed 9-page layout or fixed page ordering.
 */
export function classifyPageSections(rawText: string): PageSectionType[] {
  const lower = rawText.toLowerCase();
  const sections: PageSectionType[] = [];

  const hasRegistrationSignals =
    /enrollment\s*(no|number|id)|enrolment\s*(no|number|id)|farmer\s*id|personal\s*details|date\s*of\s*birth|caste\s*category|mobile\s*(no|number)/.test(
      lower,
    );
  if (hasRegistrationSignals) {
    sections.push('registration-personal');
  }

  const hasResidentialSignals =
    /residential\s*details|address\s*details|post\s*office|police\s*station|pin\s*code|sub[\s-]*district|care\s*of|c\/o/.test(
      lower,
    );
  if (hasResidentialSignals) {
    sections.push('residential-land');
  }

  const hasLandTableSignals =
    /land\s*(ownership|details|record)|survey\s*(no|number)|khasra|khata|sub[\s-]*survey|owner\s*type|plot\s*no|dag\s*no|khatian/.test(
      lower,
    );
  if (hasLandTableSignals) {
    sections.push('land-table');
  }

  const hasLandSummarySignals =
    /total\s*land\s*area|number\s*of\s*lands?\s*owned|total\s*(area|land\s*records?|parcels?)/.test(
      lower,
    );
  if (hasLandSummarySignals) {
    sections.push('land-summary');
  }

  const hasConsentSignals =
    /consent|declaration|i\s+hereby\s+(declare|consent|agree)|signature\s*of\s*farmer|farmer\s*consent|সম্মতি/.test(
      lower,
    );
  if (hasConsentSignals) {
    sections.push('consent');
  }

  if (sections.length === 0) {
    sections.push('unknown');
  }

  return sections;
}
