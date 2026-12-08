'use client';

// The ISP or Fire Evac tab on a resident screen.
//
// Admins and supervisors get the same editors Compliance opens. Everyone else
// (staff, the kiosk) gets a read-only list of finished plans: uploaded files
// open as files; plans filled in the app open as the finished document, whose
// Print gives the form with every signature. Staff never see the editors.

import React, {useEffect, useState} from 'react';
import ISPWorkspace from '../admin/ISPWorkspace';
import FireEvacManagement from '../admin/FireEvacManagement';
import ResidentDocuments from './ResidentDocuments';

export default function ResidentPlansTab({
	plan,
	residentId,
	residentName,
}: {
	plan: 'isp' | 'fire_evac';
	residentId: string;
	residentName: string;
}) {
	// Null until the role is known, so staff never flash the editor.
	const [canManage, setCanManage] = useState<boolean | null>(null);

	useEffect(() => {
		let cancelled = false;
		fetch('/api/users/role')
			.then((res) => (res.ok ? res.json() : null))
			.then((data) => {
				if (!cancelled) setCanManage(data?.role === 'admin' || data?.role === 'supervisor');
			})
			.catch(() => {
				if (!cancelled) setCanManage(false);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	if (canManage === null) {
		return <div className="py-8 text-center text-sm text-gray-500">Loading…</div>;
	}
	if (!canManage) {
		return <ResidentDocuments residentId={residentId} filterSource={plan} />;
	}
	return plan === 'isp' ? (
		<ISPWorkspace residentId={residentId} residentName={residentName} />
	) : (
		<FireEvacManagement residentId={residentId} residentName={residentName} />
	);
}
