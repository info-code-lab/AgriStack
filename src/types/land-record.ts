export interface LandRecord {
  id: string;
  state: string;
  district: string;
  subDistrict: string;
  village: string;
  surveyOrRecordNumber: string;
  subSurveyNumber: string;
  khataNumber: string;
  khasraNumber: string;
  area: string;
  areaUnit: string;
  ownerName: string;
  identifierName: string;
  identifierType: string;
  ownerType: string;
  ownershipShare?: string;
  sourcePage: number | null;
}

export function createEmptyLandRecord(id: string, sourcePage: number | null = null): LandRecord {
  return {
    id,
    state: '',
    district: '',
    subDistrict: '',
    village: '',
    surveyOrRecordNumber: '',
    subSurveyNumber: '',
    khataNumber: '',
    khasraNumber: '',
    area: '',
    areaUnit: '',
    ownerName: '',
    identifierName: '',
    identifierType: '',
    ownerType: '',
    ownershipShare: '',
    sourcePage,
  };
}
