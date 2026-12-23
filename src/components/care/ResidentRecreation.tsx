'use client';

// src/components/care/ResidentRecreation.tsx
//
// One resident's recreation history: every activity the home did while they
// lived there, and whether they went. Read-only: activities belong to the
// home, and are logged and corrected on the shift calendar or the Recreation
// screen. Shown on both resident screens (ResidentCase and
// CarePortalResidentDetails).

import React, {useState} from 'react';
import type {ResidentRecreation as Data} from '@/db/queries/home-activities';
import {formatDay, useActivityData} from './HomeActivities';

export default function ResidentRecreation({residentId}: {residentId: string}) {
	const {data, failed, refresh} = useActivityData<Data>(
		`residentId=${encodeURIComponent(residentId)}`
	);
	const [chosenYear, setChosenYear] = useState('');

	if (!data) {
		return failed ? (
			<p className="p-4 text-sm text-red-700">
				Recreation history could not be loaded.{' '}
				<button type="button" onClick={refresh} className="font-medium underline">
					Try again
				</button>
			</p>
		) : (
			<p className="p-4 text-sm text-gray-500">Loading recreation history...</p>
		);
	}

	const thisYear = data.today.slice(0, 4);
	const years = [
		...new Set([thisYear, ...data.entries.map((e) => e.activityDate.slice(0, 4))]),
	].sort((a, b) => b.localeCompare(a));
	const year = chosenYear || thisYear;
	const entries = data.entries.filter((e) => e.activityDate.startsWith(year));
	const went = entries.filter((e) => e.tookPart).length;

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<p className="text-sm text-gray-700">
					{entries.length === 0
						? `No recreation activities recorded for ${data.residentName} in ${year}.`
						: `${data.residentName} took part in ${went} of ${entries.length} ${
								entries.length === 1 ? 'activity' : 'activities'
							} in ${year}.`}
				</p>
				<label className="text-sm text-gray-700 flex items-center gap-2">
					Year
					<select
						className="border rounded-md px-2 py-1 text-sm"
						value={year}
						onChange={(e) => setChosenYear(e.target.value)}>
						{years.map((y) => (
							<option key={y} value={y}>
								{y}
							</option>
						))}
					</select>
				</label>
			</div>

			{entries.length > 0 && (
				<ul className="divide-y rounded-lg border bg-white">
					{entries.map((e) => (
						<li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
							<span className="w-28 shrink-0 text-sm text-gray-600">
								{formatDay(e.activityDate, {weekday: 'short', month: 'short', day: 'numeric'})}
							</span>
							<span className="min-w-0 flex-1 basis-48 text-sm text-gray-900 break-words">
								<span aria-hidden="true">{e.icon} </span>
								<span className="font-medium">{e.label}</span> · {e.place}
							</span>
							<span
								className={`rounded px-2 py-1 text-xs font-semibold ${
									e.tookPart ? 'bg-green-100 text-green-900' : 'bg-gray-100 text-gray-700'
								}`}>
								{e.tookPart ? 'Took part' : 'Did not go'}
							</span>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
