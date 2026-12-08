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
import ISPWorkspace from '../admin/ISPWorkspace';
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
	| 'incidents'
	| 'history'
	| 'documents'
	| 'isp'
	| 'fire-evac';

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

	const tabs = [
		{id: 'log' as TabType, label: 'Activity Log', icon: '📋'},
		// Only residents opted in by an admin/supervisor get the carb log tab.
		...(resident.carbTrackingEnabled
			? [{id: 'carb-log' as TabType, label: 'Carb Log', icon: '🍞'}]
			: []),
		...(resident.glucoseTrackingEnabled
			? [{id: 'blood-sugar' as TabType, label: 'Blood Sugar', icon: '🩸'}]
			: []),
		{id: 'tasks' as TabType, label: 'Tasks', icon: '📝'},
		{id: 'appointments' as TabType, label: 'Appointments', icon: '📅'},
		{id: 'incidents' as TabType, label: 'Incident Reports', icon: '⚠️'},
		{id: 'history' as TabType, label: 'Log History', icon: '📜'},
		{id: 'documents' as TabType, label: 'Documents', icon: '📁'},
		{id: 'isp' as TabType, label: 'ISP', icon: '📖'},
		{id: 'fire-evac' as TabType, label: 'Fire Evac', icon: '🧯'},
	];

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

			{/* Tabs */}
			<div className="bg-white rounded-lg shadow">
				<div className="border-b">
					<nav className="flex space-x-8 px-6" aria-label="Tabs">
						{tabs.map((tab) => (
							<button
								key={tab.id}
								onClick={() => {
									setActiveTab(tab.id);
									setShowIncidentForm(false);
								}}
								className={`py-4 px-1 border-b-2 font-medium text-sm whitespace-nowrap ${
									activeTab === tab.id
										? 'border-blue-500 text-blue-600'
										: 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
								}`}>
								<span className="mr-2">{tab.icon}</span>
								{tab.label}
							</button>
						))}
					</nav>
				</div>

				{/* Tab Content */}
				<div className="p-6">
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

					{/* Same ISP panel as Compliance and the admin resident page: admins
					    and supervisors can fill, upload and activate; staff view and sign. */}
					{activeTab === 'isp' && (
						<ISPWorkspace residentId={resident.id} residentName={resident.name} />
					)}

					{activeTab === 'fire-evac' && (
						<ResidentDocuments residentId={resident.id} filterSource="fire_evac" />
					)}
				</div>
			</div>
		</div>
	);
}
