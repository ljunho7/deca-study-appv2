// This season's role play instructional areas (2026-27 regionals: Financial
// Analysis, Professional Development). Our practice scenarios are shown only
// in these areas, in the Role Play library and as Cards for RP examples.
// Official role plays are always shown. Hidden scenarios keep their ids and
// any saved tests.
export const PRACTICE_AREAS = ['Financial Analysis', 'Professional Development', 'Financial Analysis and Professional Development']
export const practiceShown = (r) => r.kind !== 'practice' || PRACTICE_AREAS.includes(r.area)
