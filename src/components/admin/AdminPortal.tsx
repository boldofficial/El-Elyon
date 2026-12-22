'use client';

import React, {useState, useEffect, useRef} from 'react';
import {useUser} from '@clerk/nextjs';
import {getDeviceId} from '@/lib/device';
import {SignOutButton} from '../auth/SignOutButton';
import Sidebar, {getNavLabel} from '../shared/Sidebar';
import AdminDashboard from './AdminDashboard';
import PeopleWorkspace from './PeopleWorkspace';
import ComplianceWorkspace from '../compliance/ComplianceWorkspace';
import SettingsWorkspace from './SettingsWorkspace';
import ComplianceAlerts from '../compliance/ComplianceAlerts';
import LocationsWorkspace from './LocationsWorkspace'; // Ensure this is present
import GuardianChecklistWorkspace from '../guardian/GuardianChecklistWorkspace';
import {DataCleanupWorkspace} from './DataCleanupWorkspace';
import DeviceManagementWorkspace from './DeviceManagementWorkspace';
import AdminDeviceBadge from './AdminDeviceBadge';
import EmployeeHRManagement from './EmployeeHRManagement';
import ResidentProfileManagement from './ResidentProfileManagement';
import LifeSafetyDocuments from '../supervisor/LifeSafetyDocuments';
import WaterTemperatureWorkspace from '../supervisor/WaterTemperatureWorkspace';
import CareLogsWorkspace from './CareLogsWorkspace';
import MemosWorkspace from '../shared/MemosWorkspace';
import VacationRequests from '../shared/VacationRequests';
import AdminPrivilegesWorkspace from './AdminPrivilegesWorkspace';
import InspectorAccessWorkspace from './InspectorAccessWorkspace';
import StaffDirectoryWorkspace from '../shared/StaffDirectoryWorkspace';
import TasksWorkspace from '../shared/TasksWorkspace';
import RecreationWorkspace from '../shared/RecreationWorkspace';
import SupervisorShiftHistory from '../supervisor/SupervisorShiftHistory';
import OverdueTasksBanner from '../shared/OverdueTasksBanner';


export default function AdminPortal() {
	const [activeView, setActiveView] = useState('dashboard');
	const {user: clerkUser} = useUser();
	const [currentUser, setCurrentUser] = useState<any>(null);
	const [deviceCheck, setDeviceCheck] = useState<any>(null);
	const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
	const [selectedResidentId, setSelectedResidentId] = useState<string | null>(null);
	const deviceId = getDeviceId();
	// <main> is the scroll container (not the window), so a view change
	// would otherwise keep the old scroll offset and land mid-page.
	const mainRef = useRef<HTMLElement>(null);

	useEffect(() => {
		mainRef.current?.scrollTo({top: 0});
	}, [activeView, selectedEmployeeId, selectedResidentId]);

	useEffect(() => {
		async function fetchData() {
			try {
				const userRes = await fetch('/api/users/current');
				const userData = await userRes.json();
				setCurrentUser(userData);

				// Device check is optional - only fetch if endpoint is available
								const deviceRes = await fetch(
					`/api/devices/check?deviceId=${deviceId}`
				);
				const deviceData = await deviceRes.json();
				setDeviceCheck(deviceData);

			} catch (error) {
				console.error('Error fetching admin data:', error);
			}
		}

		fetchData();
	}, [deviceId]);

	const handleNavigate = (view: string, entityId?: string) => {
		setActiveView(view);
		if (view === 'employee-hr' && entityId) {
			setSelectedEmployeeId(entityId);
		} else if (view === 'resident-profile' && entityId) {
			setSelectedResidentId(entityId);
		} else {
			setSelectedEmployeeId(null);
			setSelectedResidentId(null);
		}
	};

	const renderContent = () => {
		if (activeView === 'employee-hr' && selectedEmployeeId) {
			return (
				<div>
					<button
						onClick={() => setActiveView('people')}
						className="mb-4 text-blue-600 hover:underline">
						← Back to People
					</button>
					<EmployeeHRManagement employeeId={selectedEmployeeId} />
				</div>
			);
		}

		if (activeView === 'resident-profile' && selectedResidentId) {
			return (
				<div>
					<button
						onClick={() => setActiveView('people')}
						className="mb-4 text-blue-600 hover:underline">
						← Back to People
					</button>
					<ResidentProfileManagement residentId={selectedResidentId} />
				</div>
			);
		}

		switch (activeView) {
			case 'dashboard':
				return <AdminDashboard onNavigate={handleNavigate} />;
			case 'people':
				return <PeopleWorkspace onNavigate={handleNavigate} />;
			case 'compliance':
				return <ComplianceWorkspace />;
			case 'locations':
				return <LocationsWorkspace />; // Use LocationsWorkspace
			case 'memos':
				return <MemosWorkspace />;
			case 'vacation-requests':
				return <VacationRequests isAdmin={true} />;
			case 'devices':
				return <DeviceManagementWorkspace />;
			case 'admin-privileges':
				return <AdminPrivilegesWorkspace />;
			case 'guardian-checklists':
				return <GuardianChecklistWorkspace />;
			case 'data-cleanup':
				return <DataCleanupWorkspace />;
			case 'settings':
				return <SettingsWorkspace />;

			case 'documents':
				return <LifeSafetyDocuments />;
			// Admin surfaces always get the management view; the canonical
			// admin check still runs server-side on every read and write.
			case 'water-temperature':
				return <WaterTemperatureWorkspace canManage />;
			case 'care-logs':
				return <CareLogsWorkspace />;
			// Clock out staff who forgot, and record missed shifts.
			case 'shift-history':
				return <SupervisorShiftHistory />;
			case 'tasks':
				return <TasksWorkspace />;
			case 'recreation':
				return <RecreationWorkspace />;
			case 'inspector-access':
				return <InspectorAccessWorkspace />;
			case 'staff-directory':
				return <StaffDirectoryWorkspace />;
			default:
				return <AdminDashboard onNavigate={handleNavigate} />;
		}
	};

	if (!clerkUser || !currentUser) {
		return (
			<div className="flex items-center justify-center h-screen">
				<div className="text-center">
					<div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
					<p className="text-gray-600">Loading admin portal...</p>
				</div>
			</div>
		);
	}

	const userForSidebar = {
		name:
			currentUser?.name || clerkUser.fullName || clerkUser.firstName || 'Admin',
		email:
			currentUser?.email || clerkUser.primaryEmailAddress?.emailAddress || '',
		role: currentUser?.role || 'admin',
	};

	return (
		<div className="flex h-screen bg-gray-50">
			<Sidebar
				user={userForSidebar}
				selected={activeView}
				setSelected={setActiveView}
			/>
			<main ref={mainRef} className="flex-1 overflow-y-auto p-8">
				<div className="flex justify-between items-center mb-8">
					<h1 className="text-3xl font-bold text-gray-900">
						{getNavLabel(activeView)}
					</h1>
					<SignOutButton />
				</div>

				{deviceCheck && <AdminDeviceBadge deviceCheck={deviceCheck} />}
				<OverdueTasksBanner
					onOpenTasks={activeView !== 'tasks' ? () => handleNavigate('tasks') : undefined}
				/>
				<ComplianceAlerts />
				{renderContent()}
			</main>
		</div>
	);
}
