import {FIRE_EVAC_FORM_KEY, FIRE_EVAC_FORM_REVISION, fireEvacAssessmentDef} from './fire-evac-assessment';
import {ISP_FORM_KEY, ISP_FORM_REVISION, ispDaneAfh2014Def, ispDaneAfhDef} from './isp-dane-afh';
import type {FormDef} from './types';

/**
 * Every form revision the app can read. When a paper form changes, add a new
 * definition with a new revision and keep the old one here so existing
 * documents still render; new drafts use CURRENT_*.
 */
const FORMS: FormDef[] = [fireEvacAssessmentDef, ispDaneAfhDef, ispDaneAfh2014Def];

export const CURRENT_FIRE_EVAC_FORM = {key: FIRE_EVAC_FORM_KEY, revision: FIRE_EVAC_FORM_REVISION};
export const CURRENT_ISP_FORM = {key: ISP_FORM_KEY, revision: ISP_FORM_REVISION};

export function getFormDef(key: string | null | undefined, revision: string | null | undefined): FormDef | null {
	if (!key || !revision) return null;
	return FORMS.find((f) => f.key === key && f.revision === revision) ?? null;
}
