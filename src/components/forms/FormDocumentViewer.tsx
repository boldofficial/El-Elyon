'use client';

import React from 'react';
import IspPlan from './IspPlan';
import FireEvacAssessment from './FireEvacAssessment';

/**
 * Opens an ISP or evacuation assessment that was filled in the app (no file
 * to download). Used by document lists and the dashboard.
 */
export default function FormDocumentViewer({
	doc,
	onClose
}: {
	doc: {source: 'isp' | 'fire_evac'; id: string} | null;
	onClose: () => void;
}) {
	if (!doc) return null;
	if (doc.source === 'isp') return <IspPlan id={doc.id} onClose={onClose} onChanged={() => {}} />;
	return <FireEvacAssessment id={doc.id} canEdit={false} onClose={onClose} onChanged={() => {}} />;
}
