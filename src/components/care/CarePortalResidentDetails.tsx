// src/components/care/CarePortalResidentDetails.tsx

'use client';

import React, {useState, useEffect} from 'react';
import CareLogWithActivities from './CareLogWithActivities';
import ResidentActivityHistory from './ResidentActivityHistory';
import IncidentReportForm from './IncidentReportForm';
import IncidentReportsList from './IncidentReportsList';
import ResidentDocuments from './ResidentDocuments';
import CarbLogWorkspace from './CarbLogWorkspace';
import GlucoseLogWorkspace from './GlucoseLogWorkspace';
import TasksWorkspace from '../shared/TasksWorkspace';
import ResidentAppointments from './ResidentAppointments';
import ResidentRecreation from './ResidentRecreation';
import ResidentPlansTab from './ResidentPlansTab';
import {formatResidentDate} from '@/lib/resident-status';

interface Resident {
	id: string;
	name: string;
	dateOfBirth?: string;
	dob?: string;
	location: string;
	phone?: string;
	emergencyContact?: string;
	placementDate?: Date;
	sex?: string;
	weight?: string;
	height?: string;
	hairColor?: string;
	allergies?: string;
	diagnosis?: string;
	supportBroker?: string;
	importantRelationships?: string;
	fundingAgency?: string;
	caseManagerName?: string;
	caseManagerPhone?: string;
	caseManagerEmail?: string;
	vocationalAgency?: string;
	vocationalAgencyAddress?: string;
	guardianIds?: string[];
	medicalInfo?: string;
	careNotes?: string;
	profileImageId?: string;
	carbTrackingEnabled?: boolean;
	glucoseTrackingEnabled?: boolean;
	createdAt?: Date;
	createdBy?: string;
}

interface CarePortalResidentDetailsProps {
	resident: Resident;
	userLocation: string;
	userName: string;
	shiftId?: string;
}

type TabType =
	| 'log'
	| 'carb-log'
	| 'blood-sugar'
	| 'tasks'
	| 'appointments'
	| 'recreation'
	| 'incidents'
	| 'history'
	| 'documents'
	| 'isp'
	| 'fire-evac';

type Tab = {id: TabType; label: string; icon: string};

function formatImportantRelationships(value?: string) {
	if (!value?.trim()) return '';

	try {
		const parsed = JSON.parse(value);
		const contacts = Array.isArray(parsed) ? parsed : parsed?.contacts;
		if (Array.isArray(contacts)) {
			return contacts
				.map((contact: any) =>
					[
						contact.name,
						contact.relationship,
						contact.phone,
						contact.email,
						contact.address,
					]
						.filter(Boolean)
						.join(' | ')
				)
				.filter(Boolean)
				.join('\n');
		}
	} catch (_error) {
		// Existing records may be plain text from the old field.
	}

	return value;
}

export default function CarePortalResidentDetails({
	resident: initialResident, // Renamed to initialResident
	userLocation,
	userName,
	shiftId,
}: CarePortalResidentDetailsProps) {
	const [resident, setResident] = useState<Resident>(initialResident); // State for resident details
	const [activeTab, setActiveTab] = useState<TabType>('log');
	const [showIncidentForm, setShowIncidentForm] = useState(false);
	const [refreshTrigger, setRefreshTrigger] = useState(0);

	// Fetch full resident details when component mounts or initialResident changes
	useEffect(() => {
		async function fetchFullResidentDetails() {
			try {
				// Care role should use the care-facing resident details endpoint
				const res = await fetch(`/api/care/residents?residentId=${initialResident.id}`);
				if (!res.ok) throw new Error('Failed to fetch full resident details');
				const data = await res.json();
				if (!data) return;
				setResident(data);
			} catch (error) {
				console.error('Error fetching full resident details:', error);
				// Optionally show a toast error
			}
		}
		fetchFullResidentDetails();
	}, [initialResident.id]);

	// Sections are grouped so the list stays short to scan as more are added:
	// a vertical side nav on laptops, a grouped dropdown on narrow screens.
	const tabGroups: {heading: string; tabs: Tab[]}[] = [
		{
			heading: "Today's shift",
			tabs: [
				{id: 'log', label: 'Activity Log', icon: '📋'},
				// Only residents opted in by an admin/supervisor get these logs.
				...(resident.carbTrackingEnabled
					? [{id: 'carb-log' as TabType, label: 'Carb Log', icon: '🍞'}]
					: []),
				...(resident.glucoseTrackingEnabled
					? [{id: 'blood-sugar' as TabType, label: 'Blood Sugar', icon: '🩸'}]
					: []),
				{id: 'tasks', label: 'Tasks', icon: '📝'},
			],
		},
		{
			heading: 'Care',
			tabs: [
				{id: 'appointments', label: 'Appointments', icon: '📅'},
				{id: 'recreation', label: 'Recreation', icon: '🎳'},
				{id: 'incidents', label: 'Incident Reports', icon: '⚠️'},
				{id: 'history', label: 'Log History', icon: '📜'},
			],
		},
		{
			heading: 'Plans & documents',
			tabs: [
				{id: 'isp', label: 'ISP', icon: '📖'},
				{id: 'fire-evac', label: 'Fire Evac', icon: '🧯'},
				{id: 'documents', label: 'Documents', icon: '📁'},
			],
		},
	];

	const selectTab = (id: TabType) => {
		setActiveTab(id);
		setShowIncidentForm(false);
	};

	return (
		<div className="space-y-6">
			{/* Header */}
			<div className="bg-white rounded-lg shadow p-6">
				<h1 className="text-3xl font-bold text-gray-900">{resident.name}</h1>
				<p className="text-gray-600 mt-1">Location: {resident.location}</p>
			</div>

			{/* Resident Overview */}
			<div className="bg-white rounded-lg shadow p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-sm text-gray-700">
				<div>
					<p>
						<span className="font-medium">Date of Birth:</span>{' '}
						{resident.dateOfBirth}
					</p>
					<p>
						<span className="font-medium">Phone:</span> {resident.phone}
					</p>
					<p>
						<span className="font-medium">Sex:</span> {resident.sex}
					</p>
					<p>
						<span className="font-medium">Placement Date:</span>{' '}
						{formatResidentDate(resident.placementDate) ?? 'N/A'}
					</p>
				</div>
				<div>
					<p>
						<span className="font-medium">Weight:</span> {resident.weight}
					</p>
					<p>
						<span className="font-medium">Height:</span> {resident.height}
					</p>
					<p>
						<span className="font-medium">Hair Color:</span> {resident.hairColor}
					</p>
					<p>
						<span className="font-medium">Allergies:</span>{' '}
						{resident.allergies || 'None recorded'}
					</p>
					<p>
						<span className="font-medium">Support Broker:</span>{' '}
						{resident.supportBroker || 'N/A'}
					</p>
				</div>
				<div>
					<p>
						<span className="font-medium">Funding Agency:</span>{' '}
						{resident.fundingAgency || 'N/A'}
					</p>
					<p>
						<span className="font-medium">Case Manager:</span>{' '}
						{resident.caseManagerName || 'N/A'}
					</p>
					<p className="ml-4">
						<span className="font-medium">Phone:</span>{' '}
						{resident.caseManagerPhone || 'N/A'}
					</p>
					<p className="ml-4">
						<span className="font-medium">Email:</span>{' '}
						{resident.caseManagerEmail || 'N/A'}
					</p>
				</div>

				{(resident.diagnosis ||
					resident.emergencyContact ||
					resident.importantRelationships) && (
					<div className="col-span-full border-t pt-4 mt-4">
						{resident.diagnosis && (
							<p className="mt-2">
								<span className="font-medium">Diagnosis:</span>{' '}
								{resident.diagnosis}
							</p>
						)}
						{resident.emergencyContact && (
							<p className="mt-2">
								<span className="font-medium">Emergency Contact:</span>{' '}
								<span className="whitespace-pre-wrap">
									{resident.emergencyContact}
								</span>
							</p>
						)}
						{resident.importantRelationships && (
							<p className="mt-2">
								<span className="font-medium">Important Relationships:</span>{' '}
								<span className="whitespace-pre-wrap">
									{formatImportantRelationships(resident.importantRelationships)}
								</span>
							</p>
						)}
					</div>
				)}

				{resident.vocationalAgency && (
					<div className="col-span-full border-t pt-4 mt-4">
						<h4 className="font-medium">Vocational Agency:</h4>
						<p className="mt-1">{resident.vocationalAgency}</p>
						{resident.vocationalAgencyAddress && (
							<p className="text-sm text-gray-600">
								{resident.vocationalAgencyAddress}
							</p>
						)}
					</div>
				)}
			</div>

			{/* Sections: grouped side nav (lg+) or grouped dropdown (narrow) */}
			<div className="bg-white rounded-lg shadow lg:flex">
				<div className="border-b p-4 lg:hidden">
					<label
						htmlFor="resident-section"
						className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
						Section
					</label>
					<select
						id="resident-section"
						value={activeTab}
						onChange={(e) => selectTab(e.target.value as TabType)}
						className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500">
						{tabGroups.map((group) => (
							<optgroup key={group.heading} label={group.heading}>
								{group.tabs.map((tab) => (
									<option key={tab.id} value={tab.id}>
										{tab.label}
									</option>
								))}
							</optgroup>
						))}
					</select>
				</div>

				<nav
					aria-label="Resident sections"
					className="hidden lg:block w-56 shrink-0 border-r border-gray-200 bg-gray-50/60 rounded-l-lg p-3">
					<div className="sticky top-4 space-y-5">
						{tabGroups.map((group) => (
							<div key={group.heading}>
								<p className="px-3 mb-1 text-xs font-semibold uppercase tracking-wide text-gray-400">
									{group.heading}
								</p>
								<ul className="space-y-0.5">
									{group.tabs.map((tab) => {
										const active = activeTab === tab.id;
										return (
											<li key={tab.id}>
												<button
													type="button"
													onClick={() => selectTab(tab.id)}
													aria-current={active ? 'page' : undefined}
													className={`w-full flex items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors ${
														active
															? 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200'
															: 'text-gray-600 hover:bg-white hover:text-gray-900'
													}`}>
													<span aria-hidden="true" className="w-5 text-center">
														{tab.icon}
													</span>
													{tab.label}
												</button>
											</li>
										);
									})}
								</ul>
							</div>
						))}
					</div>
				</nav>

				{/* Section Content */}
				<div className="p-6 flex-1 min-w-0">
					{activeTab === 'log' && (
						<CareLogWithActivities
							residentId={resident.id}
							residentName={resident.name}
							location={userLocation}
							shiftId={shiftId}
							// authorName={userName} // No longer needed
							onSuccess={() => setRefreshTrigger((prev) => prev + 1)}
						/>
					)}

					{activeTab === 'carb-log' && resident.carbTrackingEnabled && (
						<CarbLogWorkspace
							residentId={resident.id}
							residentName={resident.name}
						/>
					)}

					{activeTab === 'blood-sugar' && resident.glucoseTrackingEnabled && (
						<GlucoseLogWorkspace
							residentId={resident.id}
							residentName={resident.name}
						/>
					)}

					{activeTab === 'tasks' && (
						<TasksWorkspace
							resident={{
								id: resident.id,
								name: resident.name,
								location: resident.location,
							}}
						/>
					)}

					{activeTab === 'appointments' && (
						<ResidentAppointments residentId={resident.id} />
					)}

					{activeTab === 'recreation' && (
						<ResidentRecreation residentId={resident.id} />
					)}

					{activeTab === 'incidents' && (
						<div className="space-y-6">
							{!showIncidentForm && (
								<div className="flex justify-end">
									<button
										onClick={() => setShowIncidentForm(true)}
										className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700">
										+ Report New Incident
									</button>
								</div>
							)}

							{showIncidentForm ? (
								<IncidentReportForm
									residentId={resident.id}
									residentName={resident.name}
									location={userLocation}
									onSuccess={() => {
										setShowIncidentForm(false);
										setRefreshTrigger((prev) => prev + 1);
									}}
									onCancel={() => setShowIncidentForm(false)}
								/>
							) : (
								<IncidentReportsList
									residentId={resident.id}
									refreshTrigger={refreshTrigger}
								/>
							)}
						</div>
					)}

					{activeTab === 'history' && (
						<ResidentActivityHistory residentId={resident.id} />
					)}

					{activeTab === 'documents' && (
						<ResidentDocuments residentId={resident.id} />
					)}

					{/* Staff: finished plans, read-only. Admins/supervisors: editors. */}
					{activeTab === 'isp' && (
						<ResidentPlansTab plan="isp" residentId={resident.id} residentName={resident.name} />
					)}

					{activeTab === 'fire-evac' && (
						<ResidentPlansTab plan="fire_evac" residentId={resident.id} residentName={resident.name} />
					)}
				</div>
			</div>
		</div>
	);
}
