// 'use client';

// import React, {useState, useEffect, useCallback} from 'react';
// import {toast} from 'sonner';

// interface Device {
// 	id: string;
// 	deviceId: string;
// 	deviceName: string;
// 	location: string;
// 	deviceType: 'kiosk' | 'mobile' | 'desktop';
// 	isActive: boolean;
// 	lastUsedAt: number | null;
// 	metadata: {
// 		browser?: string;
// 		os?: string;
// 		screenResolution?: string;
// 	};
// 	notes?: string;
// }

// interface Location {
// 	_id: string;
// 	name: string;
// }

// export default function DeviceManagementWorkspace() {
// 	const [showRegisterForm, setShowRegisterForm] = useState(false);
// 	const [selectedLocation, setSelectedLocation] = useState<
// 		string | undefined
// 	>();
// 	const [devices, setDevices] = useState<Device[] | undefined>(undefined);
// 	const [locations, setLocations] = useState<Location[] | undefined>(undefined);
// 	const [loading, setLoading] = useState(true);

// 	const fetchDevices = useCallback(async () => {
// 		try {
// 			const query = selectedLocation ? `?location=${selectedLocation}` : '';
// 			const res = await fetch(`/api/admin/kiosks/list${query}`);
// 			if (!res.ok) {
// 				throw new Error(`HTTP error! status: ${res.status}`);
// 			}
// 			const data: Device[] = await res.json();
// 			setDevices(data);
// 		} catch (error: any) {
// 			console.error('Error fetching devices:', error);
// 			toast.error('Failed to load devices.');
// 			setDevices([]);
// 		}
// 	}, [selectedLocation]);

// 	const fetchLocations = useCallback(async () => {
// 		try {
// 			const res = await fetch('/api/admin/locations');
// 			if (!res.ok) {
// 				throw new Error(`HTTP error! status: ${res.status}`);
// 			}
// 			const data: Location[] = await res.json();
// 			setLocations(data);
// 		} catch (error: any) {
// 			console.error('Error fetching locations:', error);
// 			toast.error('Failed to load locations.');
// 			setLocations([]);
// 		}
// 	}, []);

// 	useEffect(() => {
// 		setLoading(true);
// 		Promise.all([fetchDevices(), fetchLocations()]).finally(() =>
// 			setLoading(false)
// 		);
// 	}, [fetchDevices, fetchLocations]);

// 	const handleRegister = async (e: React.FormEvent<HTMLFormElement>) => {
// 		e.preventDefault();
// 		const form = e.currentTarget;
// 		const formData = new FormData(form);

// 		const location = formData.get('location') as string;

// 		// Client-side validation
// 		if (!location || location === '') {
// 			toast.error('Please select a location');
// 			return;
// 		}

// 		const newDevice = {
// 			deviceId: formData.get('deviceId') as string,
// 			deviceName: formData.get('deviceName') as string,
// 			location: location,
// 			deviceType: formData.get('deviceType') as 'kiosk' | 'mobile' | 'desktop',
// 			metadata: {
// 				browser: formData.get('browser') as string,
// 				os: formData.get('os') as string,
// 				screenResolution: formData.get('screenResolution') as string,
// 			},
// 			notes: formData.get('notes') as string,
// 		};

// 		console.log('📝 Submitting device registration:', newDevice);

// 		try {
// 			const res = await fetch('/api/admin/kiosks', {
// 				method: 'POST',
// 				headers: {
// 					'Content-Type': 'application/json',
// 				},
// 				body: JSON.stringify(newDevice),
// 			});

// 			if (!res.ok) {
// 				const errorData = await res.json();
// 				throw new Error(errorData.error || 'Failed to register device');
// 			}

// 			toast.success('Device registered successfully');
// 			setShowRegisterForm(false);
// 			form.reset();
// 			await fetchDevices(); // Refresh devices list
// 		} catch (error: any) {
// 			console.error('Registration error:', error);
// 			toast.error(error.message || 'Failed to register device');
// 		}
// 	};

// 	const handleToggleStatus = async (id: string, currentStatus: boolean) => {
// 		try {
// 			const res = await fetch(`/api/admin/kiosks/${id}`, {
// 				method: 'PATCH',
// 				headers: {
// 					'Content-Type': 'application/json',
// 				},
// 				body: JSON.stringify({isActive: !currentStatus}),
// 			});

// 			if (!res.ok) {
// 				const errorData = await res.json();
// 				throw new Error(errorData.error || 'Failed to update device status');
// 			}

// 			toast.success(`Device ${!currentStatus ? 'activated' : 'deactivated'}`);
// 			await fetchDevices();
// 		} catch (error: any) {
// 			toast.error(error.message || 'Failed to update device status');
// 		}
// 	};

// 	const handleDelete = async (id: string) => {
// 		if (!confirm('Are you sure you want to delete this device?')) return;

// 		try {
// 			const res = await fetch(`/api/admin/kiosks/${id}`, {
// 				method: 'DELETE',
// 			});

// 			if (!res.ok) {
// 				const errorData = await res.json();
// 				throw new Error(errorData.error || 'Failed to delete device');
// 			}

// 			toast.success('Device deleted successfully');
// 			await fetchDevices();
// 		} catch (error: any) {
// 			toast.error(error.message || 'Failed to delete device');
// 		}
// 	};

// 	if (loading || devices === undefined || locations === undefined) {
// 		return (
// 			<div className="flex items-center justify-center py-12">
// 				<div className="text-center">
// 					<div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
// 					<p className="text-gray-600">Loading devices...</p>
// 				</div>
// 			</div>
// 		);
// 	}

// 	return (
// 		<div className="space-y-6">
// 			{/* Header */}
// 			<div className="flex justify-between items-center">
// 				<div>
// 					<h2 className="text-2xl font-bold text-gray-900">
// 						Device Management
// 					</h2>
// 					<p className="text-gray-600 mt-1">
// 						Manage authorized devices that can access the system
// 					</p>
// 				</div>
// 				<button
// 					onClick={() => setShowRegisterForm(!showRegisterForm)}
// 					className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
// 					{showRegisterForm ? 'Cancel' : '+ Register Device'}
// 				</button>
// 			</div>

// 			{/* Filter */}
// 			<div className="flex gap-4 items-center">
// 				<label
// 					htmlFor="location-filter"
// 					className="text-sm font-medium text-gray-700">
// 					Filter by location:
// 				</label>
// 				<select
// 					id="location-filter"
// 					value={selectedLocation || ''}
// 					onChange={(e) => setSelectedLocation(e.target.value || undefined)}
// 					className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
// 					<option value="">All Locations</option>
// 					{locations.map((loc) => (
// 						<option key={loc._id} value={loc.name}>
// 							{loc.name}
// 						</option>
// 					))}
// 				</select>
// 			</div>

// 			{/* Registration Form */}
// 			{showRegisterForm && (
// 				<div className="bg-white p-6 rounded-lg shadow-md border border-gray-200">
// 					<h3 className="text-lg font-semibold mb-4">Register New Device</h3>
// 					<form onSubmit={handleRegister} className="space-y-4">
// 						<div className="grid grid-cols-2 gap-4">
// 							<div>
// 								<label
// 									htmlFor="deviceId"
// 									className="block text-sm font-medium text-gray-700 mb-1">
// 									Device ID *
// 								</label>
// 								<input
// 									type="text"
// 									id="deviceId"
// 									name="deviceId"
// 									required
// 									placeholder="device_abc123..."
// 									className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
// 								/>
// 								<p className="text-xs text-gray-500 mt-1">
// 									Get this from the device&apos;s browser console
// 								</p>
// 							</div>

// 							<div>
// 								<label
// 									htmlFor="deviceName"
// 									className="block text-sm font-medium text-gray-700 mb-1">
// 									Device Name *
// 								</label>
// 								<input
// 									type="text"
// 									id="deviceName"
// 									name="deviceName"
// 									required
// 									placeholder="Kiosk 1 - Front Desk"
// 									className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
// 								/>
// 							</div>

// 							<div>
// 								<label
// 									htmlFor="location"
// 									className="block text-sm font-medium text-gray-700 mb-1">
// 									Location *
// 								</label>
// 								<select
// 									id="location"
// 									name="location"
// 									required // ✅ ADDED REQUIRED
// 									className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
// 									<option value="">Select location</option>
// 									{locations.map((loc) => (
// 										<option key={loc._id} value={loc.name || ''}>
// 											{loc.name || ''}
// 										</option>
// 									))}
// 								</select>
// 							</div>

// 							<div>
// 								<label
// 									htmlFor="deviceType"
// 									className="block text-sm font-medium text-gray-700 mb-1">
// 									Device Type *
// 								</label>
// 								<select
// 									id="deviceType"
// 									name="deviceType"
// 									required
// 									className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
// 									<option value="kiosk">Kiosk</option>
// 									<option value="desktop">Desktop</option>
// 									<option value="mobile">Mobile</option>
// 								</select>
// 							</div>

// 							<div>
// 								<label
// 									htmlFor="browser"
// 									className="block text-sm font-medium text-gray-700 mb-1">
// 									Browser
// 								</label>
// 								<input
// 									type="text"
// 									id="browser"
// 									name="browser"
// 									placeholder="Chrome 120.0"
// 									className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
// 								/>
// 							</div>

// 							<div>
// 								<label
// 									htmlFor="os"
// 									className="block text-sm font-medium text-gray-700 mb-1">
// 									Operating System
// 								</label>
// 								<input
// 									type="text"
// 									id="os"
// 									name="os"
// 									placeholder="Windows 11"
// 									className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
// 								/>
// 							</div>

// 							<div>
// 								<label
// 									htmlFor="screenResolution"
// 									className="block text-sm font-medium text-gray-700 mb-1">
// 									Screen Resolution
// 								</label>
// 								<input
// 									type="text"
// 									id="screenResolution"
// 									name="screenResolution"
// 									placeholder="1920x1080"
// 									className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
// 								/>
// 							</div>
// 						</div>

// 						<div>
// 							<label
// 								htmlFor="notes"
// 								className="block text-sm font-medium text-gray-700 mb-1">
// 								Notes
// 							</label>
// 							<textarea
// 								id="notes"
// 								name="notes"
// 								rows={3}
// 								placeholder="Additional information about this device..."
// 								className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
// 							/>
// 						</div>

// 						<div className="flex justify-end gap-3">
// 							<button
// 								type="button"
// 								onClick={() => setShowRegisterForm(false)}
// 								className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors">
// 								Cancel
// 							</button>
// 							<button
// 								type="submit"
// 								className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
// 								Register Device
// 							</button>
// 						</div>
// 					</form>
// 				</div>
// 			)}

// 			{/* Devices List */}
// 			<div className="bg-white rounded-lg shadow-md border border-gray-200 overflow-hidden">
// 				<table className="w-full">
// 					<thead className="bg-gray-50 border-b border-gray-200">
// 						<tr>
// 							<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
// 								Device Name
// 							</th>
// 							<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
// 								Device ID
// 							</th>
// 							<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
// 								Location
// 							</th>
// 							<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
// 								Type
// 							</th>
// 							<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
// 								Status
// 							</th>
// 							<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
// 								Last Used
// 							</th>
// 							<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
// 								Actions
// 							</th>
// 						</tr>
// 					</thead>
// 					<tbody className="bg-white divide-y divide-gray-200">
// 						{devices.length === 0 ? (
// 							<tr>
// 								<td
// 									colSpan={7}
// 									className="px-6 py-12 text-center text-gray-500">
// 									No devices registered yet. Click &apos;Register Device&apos;
// 									to add one.
// 								</td>
// 							</tr>
// 						) : (
// 							devices.map((device) => (
// 								<tr key={device.id} className="hover:bg-gray-50">
// 									<td className="px-6 py-4 whitespace-nowrap">
// 										<div className="font-medium text-gray-900">
// 											{device.deviceName}
// 										</div>
// 									</td>
// 									<td className="px-6 py-4 whitespace-nowrap">
// 										<code className="text-xs bg-gray-100 px-2 py-1 rounded">
// 											{device.deviceId.substring(0, 20)}&hellip;
// 										</code>
// 									</td>
// 									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
// 										{device.location}
// 									</td>
// 									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
// 										{device.deviceType || 'desktop'}
// 									</td>
// 									<td className="px-6 py-4 whitespace-nowrap">
// 										<span
// 											className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
// 												device.isActive
// 													? 'bg-green-100 text-green-800'
// 													: 'bg-red-100 text-red-800'
// 											}`}>
// 											{device.isActive ? 'Active' : 'Inactive'}
// 										</span>
// 									</td>
// 									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
// 										{device.lastUsedAt
// 											? new Date(device.lastUsedAt).toLocaleString()
// 											: 'Never'}
// 									</td>
// 									<td className="px-6 py-4 whitespace-nowrap text-sm font-medium space-x-2">
// 										<button
// 											onClick={() =>
// 												handleToggleStatus(device.id, device.isActive)
// 											}
// 											className={`${
// 												device.isActive
// 													? 'text-orange-600 hover:text-orange-900'
// 													: 'text-green-600 hover:text-green-900'
// 											}`}>
// 											{device.isActive ? 'Deactivate' : 'Activate'}
// 										</button>
// 										<button
// 											onClick={() => handleDelete(device.id)}
// 											className="text-red-600 hover:text-red-900">
// 											Delete
// 										</button>
// 									</td>
// 								</tr>
// 							))
// 						)}
// 					</tbody>
// 				</table>
// 			</div>

// 			{/* Device ID Helper */}
// 			<div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
// 				<h4 className="font-semibold text-blue-900 mb-2">
// 					&#128221; How to get Device ID
// 				</h4>
// 				<p className="text-sm text-blue-800 mb-3">
// 					On the device you want to register, open the browser console (F12) and
// 					run:
// 				</p>
// 				<code className="block bg-blue-100 p-3 rounded text-sm font-mono text-blue-900">
// 					localStorage.getItem(&apos;kiosk_device_id&apos;)
// 				</code>
// 				<p className="text-xs text-blue-700 mt-2">
// 					Copy the result and paste it in the &apos;Device ID&apos; field above.
// 				</p>
// 			</div>
// 		</div>
// 	);
// }

'use client';

import React, {useState, useEffect, useCallback} from 'react';
import {toast} from 'sonner';
import {initializeDeviceId} from '@/lib/device';
import PasswordCutoverCard from './PasswordCutoverCard';

interface Device {
	id: string;
	deviceId: string;
	deviceName: string;
	location: string;
	isActive: boolean;
	isPaired: boolean;
	pairedAt: string | null;
	lastUsedAt: string | null;
	metadata?: {
		browser?: string;
		os?: string;
		screenResolution?: string;
	};
	notes?: string;
}

interface Location {
	id: string;
	name: string;
}

type ThisDevice =
	| {paired: false}
	| {paired: true; id: string; deviceName: string; location: string};

// A server crash can come back with an empty body; reading it as JSON would
// show "Unexpected end of JSON input" instead of the status.
async function readJson(res: Response): Promise<any> {
	const text = await res.text();
	try {
		return text ? JSON.parse(text) : {};
	} catch {
		return {};
	}
}

export default function DeviceManagementWorkspace() {
	const [showRegisterForm, setShowRegisterForm] = useState(false);
	const [selectedLocation, setSelectedLocation] = useState<
		string | undefined
	>();
	const [devices, setDevices] = useState<Device[] | undefined>(undefined);
	const [locations, setLocations] = useState<Location[] | undefined>(undefined);
	const [loading, setLoading] = useState(true);
	const [thisDevice, setThisDevice] = useState<ThisDevice | null>(null);
	const [browserDeviceId, setBrowserDeviceId] = useState<string>('');
	const [showPairForm, setShowPairForm] = useState(false);
	const [pairing, setPairing] = useState(false);
	const [editing, setEditing] = useState<{
		id: string;
		deviceName: string;
		location: string;
	} | null>(null);
	const [savingEdit, setSavingEdit] = useState(false);

	const fetchThisDevice = useCallback(async () => {
		try {
			const res = await fetch('/api/devices/this-device');
			if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
			setThisDevice(await res.json());
		} catch (error) {
			console.error('Error checking this device:', error);
			setThisDevice({paired: false});
		}
	}, []);

	useEffect(() => {
		fetchThisDevice();
		initializeDeviceId()
			.then(setBrowserDeviceId)
			.catch(() => setBrowserDeviceId(''));
	}, [fetchThisDevice]);

	// If this browser was registered the old way (by typed device ID), pairing
	// reuses that row, so pre-fill the form from it.
	const registeredRowForBrowser = devices?.find(
		(d) => browserDeviceId && d.deviceId === browserDeviceId
	);

	const handlePair = async (e: React.FormEvent<HTMLFormElement>) => {
		e.preventDefault();
		const formData = new FormData(e.currentTarget);
		setPairing(true);
		try {
			const res = await fetch('/api/devices/pair', {
				method: 'POST',
				headers: {'Content-Type': 'application/json'},
				body: JSON.stringify({
					deviceId: browserDeviceId,
					deviceName: formData.get('pairDeviceName'),
					location: formData.get('pairLocation'),
				}),
			});
			const data = await readJson(res);
			if (!res.ok) throw new Error(data.error || `Failed to pair device (error ${res.status})`);
			toast.success(`This device is now paired as "${data.deviceName}"`);
			setShowPairForm(false);
			await Promise.all([fetchThisDevice(), fetchDevices()]);
		} catch (error: any) {
			toast.error(error.message || 'Failed to pair device');
		} finally {
			setPairing(false);
		}
	};

	const handleUnpair = async (device: {id: string; deviceName: string}) => {
		if (
			!confirm(
				`Unpair "${device.deviceName}"? Staff won't be able to sign in with a code on it until it's paired again.`
			)
		)
			return;
		try {
			const res = await fetch(`/api/devices/${device.id}/unpair`, {method: 'POST'});
			const data = await readJson(res);
			if (!res.ok) throw new Error(data.error || `Failed to unpair device (error ${res.status})`);
			toast.success(`"${device.deviceName}" unpaired`);
			await Promise.all([fetchThisDevice(), fetchDevices()]);
		} catch (error: any) {
			toast.error(error.message || 'Failed to unpair device');
		}
	};

	const fetchDevices = useCallback(async () => {
		try {
			const query = selectedLocation ? `?location=${selectedLocation}` : '';
			const res = await fetch(`/api/devices${query}`);
			if (!res.ok) {
				const body = await readJson(res);
				throw new Error(body.error || `error ${res.status}`);
			}
			const data: Device[] = await res.json();
			setDevices(data);
		} catch (error: any) {
			console.error('Error fetching devices:', error);
			// Say why: an empty list here looks like every device was deleted.
			toast.error(`Failed to load devices: ${error.message}`);
			setDevices([]);
		}
	}, [selectedLocation]);

	const fetchLocations = useCallback(async () => {
		try {
			const res = await fetch('/api/admin/locations');
			if (!res.ok) {
				throw new Error(`HTTP error! status: ${res.status}`);
			}
			const data: Location[] = await res.json();
			setLocations(data);
		} catch (error: any) {
			console.error('Error fetching locations:', error);
			toast.error('Failed to load locations.');
			setLocations([]);
		}
	}, []);

	useEffect(() => {
		setLoading(true);
		Promise.all([fetchDevices(), fetchLocations()]).finally(() =>
			setLoading(false)
		);
	}, [fetchDevices, fetchLocations]);

	const handleRegister = async (e: React.FormEvent<HTMLFormElement>) => {
		e.preventDefault();
		const form = e.currentTarget;
		const formData = new FormData(form);

		const location = formData.get('location') as string;
		const deviceName = formData.get('deviceName') as string;

		// Client-side validation
		if (!location || location === '') {
			toast.error('Please select a location');
			return;
		}

		const newDevice = {
			deviceId: formData.get('deviceId') as string,
			deviceName: deviceName,
			location: location,
			metadata: {
				browser: formData.get('browser') as string,
				os: formData.get('os') as string,
				screenResolution: formData.get('screenResolution') as string,
			},
			notes: formData.get('notes') as string,
		};

		console.log('📱 Registering device:', newDevice);

		try {
			const res = await fetch('/api/devices', {
				method: 'POST',
				headers: {'Content-Type': 'application/json'},
				body: JSON.stringify(newDevice),
			});

			if (!res.ok) {
				const errorData = await res.json();
				throw new Error(errorData.error || 'Failed to register device');
			}

			toast.success('Device registered successfully');
			setShowRegisterForm(false);
			form.reset();
			await fetchDevices();
		} catch (error: any) {
			console.error('Registration error:', error);
			toast.error(error.message || 'Failed to register device');
		}
	};

	const handleToggleStatus = async (id: string, currentStatus: boolean) => {
		try {
			const res = await fetch(`/api/devices/${id}`, {
				method: 'PATCH',
				headers: {'Content-Type': 'application/json'},
				body: JSON.stringify({isActive: !currentStatus}),
			});

			if (!res.ok) {
				const errorData = await res.json();
				throw new Error(errorData.error || 'Failed to update device status');
			}

			toast.success(`Device ${!currentStatus ? 'activated' : 'deactivated'}`);
			await fetchDevices();
		} catch (error: any) {
			toast.error(error.message || 'Failed to update device status');
		}
	};

	const handleSaveEdit = async () => {
		if (!editing) return;
		const deviceName = editing.deviceName.trim();
		if (!deviceName) {
			toast.error('Give the device a name');
			return;
		}
		setSavingEdit(true);
		try {
			const res = await fetch(`/api/devices/${editing.id}`, {
				method: 'PATCH',
				headers: {'Content-Type': 'application/json'},
				body: JSON.stringify({deviceName, location: editing.location}),
			});
			const data = await readJson(res);
			if (!res.ok) throw new Error(data.error || `Failed to save (error ${res.status})`);
			toast.success(`"${deviceName}" saved`);
			setEditing(null);
			await Promise.all([fetchThisDevice(), fetchDevices()]);
		} catch (error: any) {
			toast.error(error.message || 'Failed to save device');
		} finally {
			setSavingEdit(false);
		}
	};

	const handleDelete = async (device: {id: string; deviceName: string; isPaired: boolean}) => {
		if (
			!confirm(
				device.isPaired
					? `Delete "${device.deviceName}"? It is paired, so staff will stop being able to sign in with a code on it.`
					: `Delete "${device.deviceName}"? Use this for old or duplicate entries.`
			)
		)
			return;
		const id = device.id;

		try {
			const res = await fetch(`/api/devices/${id}`, {
				method: 'DELETE',
			});

			if (!res.ok) {
				const errorData = await res.json();
				throw new Error(errorData.error || 'Failed to delete device');
			}

			toast.success('Device deleted successfully');
			await fetchDevices();
		} catch (error: any) {
			toast.error(error.message || 'Failed to delete device');
		}
	};

	if (loading || devices === undefined || locations === undefined) {
		return (
			<div className="flex items-center justify-center py-12">
				<div className="text-center">
					<div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
					<p className="text-gray-600">Loading devices...</p>
				</div>
			</div>
		);
	}

	return (
		<div className="space-y-6">
			{/* Header */}
			<div className="flex justify-between items-center">
				<div>
					<h2 className="text-2xl font-bold text-gray-900">
						Device Management
					</h2>
					<p className="text-gray-600 mt-1">
						Manage authorized devices that can access the system
					</p>
				</div>
				<button
					onClick={() => setShowRegisterForm(!showRegisterForm)}
					className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
					{showRegisterForm ? 'Cancel' : '+ Register Device'}
				</button>
			</div>

			{/* This device: code sign-in pairing */}
			<div
				className={`rounded-lg border p-4 ${
					thisDevice?.paired
						? 'bg-green-50 border-green-200'
						: 'bg-amber-50 border-amber-200'
				}`}>
				<div className="flex flex-wrap items-center justify-between gap-3">
					<div>
						<h3
							className={`font-semibold ${
								thisDevice?.paired ? 'text-green-900' : 'text-amber-900'
							}`}>
							{thisDevice === null
								? 'Checking this device…'
								: thisDevice.paired
									? `This device is paired as "${thisDevice.deviceName}"`
									: "This device isn't paired"}
						</h3>
						<p
							className={`text-sm mt-1 ${
								thisDevice?.paired ? 'text-green-800' : 'text-amber-800'
							}`}>
							{thisDevice?.paired
								? `Staff at ${thisDevice.location} can sign in here with their code.`
								: 'Pair a facility device so staff and supervisors can sign in on it with their code. Do this on the device itself.'}
						</p>
					</div>
					{thisDevice !== null &&
						(thisDevice.paired ? (
							<button
								onClick={() => handleUnpair(thisDevice)}
								className="px-4 py-2 border border-green-300 text-green-800 rounded-lg hover:bg-green-100 transition-colors">
								Unpair this device
							</button>
						) : (
							<button
								onClick={() => setShowPairForm(!showPairForm)}
								className="px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 transition-colors">
								{showPairForm ? 'Cancel' : 'Pair this device'}
							</button>
						))}
				</div>

				{showPairForm && thisDevice && !thisDevice.paired && (
					<form
						onSubmit={handlePair}
						className="mt-4 flex flex-wrap gap-4 items-end">
						<div className="flex-1 min-w-[12rem]">
							<label
								htmlFor="pairDeviceName"
								className="block text-sm font-medium text-gray-700 mb-1">
								Device name *
							</label>
							<input
								id="pairDeviceName"
								name="pairDeviceName"
								required
								maxLength={255}
								defaultValue={registeredRowForBrowser?.deviceName ?? ''}
								placeholder="Front room laptop"
								className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white"
							/>
						</div>
						<div className="flex-1 min-w-[12rem]">
							<label
								htmlFor="pairLocation"
								className="block text-sm font-medium text-gray-700 mb-1">
								Home *
							</label>
							<select
								id="pairLocation"
								name="pairLocation"
								required
								defaultValue={registeredRowForBrowser?.location ?? ''}
								className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white">
								<option value="">Select home</option>
								{locations.map((loc) => (
									<option key={loc.id} value={loc.name}>
										{loc.name}
									</option>
								))}
							</select>
						</div>
						<div className="flex gap-3">
							<button
								type="submit"
								disabled={pairing}
								className="px-4 py-2 bg-amber-600 text-white rounded-lg hover:bg-amber-700 transition-colors disabled:opacity-50">
								{pairing ? 'Pairing…' : 'Pair'}
							</button>
						</div>
						{registeredRowForBrowser && (
							<p className="basis-full text-xs text-amber-800">
								This browser is already registered as &quot;
								{registeredRowForBrowser.deviceName}&quot;. Pairing keeps that
								entry and its history.
							</p>
						)}
					</form>
				)}
			</div>

			{/* Filter */}
			<div className="flex gap-4 items-center">
				<label
					htmlFor="location-filter"
					className="text-sm font-medium text-gray-700">
					Filter by location:
				</label>
				<select
					id="location-filter"
					value={selectedLocation || ''}
					onChange={(e) => setSelectedLocation(e.target.value || undefined)}
					className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
					<option value="">All Locations</option>
					{locations.map((loc) => (
						<option key={loc.id} value={loc.name}>
							{loc.name}
						</option>
					))}
				</select>
			</div>

			{/* Registration Form */}
			{showRegisterForm && (
				<div className="bg-white p-6 rounded-lg shadow-md border border-gray-200">
					<h3 className="text-lg font-semibold mb-4">Register New Device</h3>
					<form onSubmit={handleRegister} className="space-y-4">
						<div className="grid grid-cols-2 gap-4">
							<div>
								<label
									htmlFor="deviceId"
									className="block text-sm font-medium text-gray-700 mb-1">
									Device ID *
								</label>
								<input
									type="text"
									id="deviceId"
									name="deviceId"
									required
									placeholder="device_abc123..."
									className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
								/>
								<p className="text-xs text-gray-500 mt-1">
									Get this from the device&apos;s browser console
								</p>
							</div>

							<div>
								<label
									htmlFor="deviceName"
									className="block text-sm font-medium text-gray-700 mb-1">
									Device Name *
								</label>
								<input
									type="text"
									id="deviceName"
									name="deviceName"
									required
									placeholder="Kiosk 1 - Front Desk"
									className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
								/>
							</div>

							<div>
								<label
									htmlFor="location"
									className="block text-sm font-medium text-gray-700 mb-1">
									Location *
								</label>
								<select
									id="location"
									name="location"
									required
									className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent">
									<option value="">Select location</option>
									{locations.map((loc) => (
										<option key={loc.id} value={loc.name}>
											{loc.name}
										</option>
									))}
								</select>
							</div>

							<div>
								<label
									htmlFor="browser"
									className="block text-sm font-medium text-gray-700 mb-1">
									Browser
								</label>
								<input
									type="text"
									id="browser"
									name="browser"
									placeholder="Chrome 120.0"
									className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
								/>
							</div>

							<div>
								<label
									htmlFor="os"
									className="block text-sm font-medium text-gray-700 mb-1">
									Operating System
								</label>
								<input
									type="text"
									id="os"
									name="os"
									placeholder="Windows 11"
									className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
								/>
							</div>

							<div>
								<label
									htmlFor="screenResolution"
									className="block text-sm font-medium text-gray-700 mb-1">
									Screen Resolution
								</label>
								<input
									type="text"
									id="screenResolution"
									name="screenResolution"
									placeholder="1920x1080"
									className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
								/>
							</div>
						</div>

						<div>
							<label
								htmlFor="notes"
								className="block text-sm font-medium text-gray-700 mb-1">
								Notes
							</label>
							<textarea
								id="notes"
								name="notes"
								rows={3}
								placeholder="Additional information about this device..."
								className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
							/>
						</div>

						<div className="flex justify-end gap-3">
							<button
								type="button"
								onClick={() => setShowRegisterForm(false)}
								className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors">
								Cancel
							</button>
							<button
								type="submit"
								className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
								Register Device
							</button>
						</div>
					</form>
				</div>
			)}

			{/* Devices List */}
			<div className="bg-white rounded-lg shadow-md border border-gray-200 overflow-x-auto">
				<table className="w-full">
					<thead className="bg-gray-50 border-b border-gray-200">
						<tr>
							<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
								Device Name
							</th>
							<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
								Device ID
							</th>
							<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
								Location
							</th>
							<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
								Status
							</th>
							<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
								Code sign-in
							</th>
							<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
								Last Used
							</th>
							{/* Pinned so it stays in view: it used to be clipped off the right edge. */}
							<th className="sticky right-0 bg-gray-50 px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
								Actions
							</th>
						</tr>
					</thead>
					<tbody className="bg-white divide-y divide-gray-200">
						{devices.length === 0 ? (
							<tr>
								<td
									colSpan={7}
									className="px-6 py-12 text-center text-gray-500">
									No devices registered yet. Click &apos;Register Device&apos;
									to add one.
								</td>
							</tr>
						) : (
							devices.map((device) => (
								<tr key={device.id} className="hover:bg-gray-50">
									<td className="px-6 py-4 whitespace-nowrap">
										{editing?.id === device.id ? (
											<input
												aria-label="Device name"
												value={editing.deviceName}
												maxLength={255}
												onChange={(e) =>
													setEditing({...editing, deviceName: e.target.value})
												}
												className="w-48 px-2 py-1 border border-gray-300 rounded-md text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
											/>
										) : (
											<div className="font-medium text-gray-900">
												{device.deviceName}
											</div>
										)}
									</td>
									<td className="px-6 py-4 whitespace-nowrap">
										<code className="text-xs bg-gray-100 px-2 py-1 rounded">
											{device.deviceId.substring(0, 20)}...
										</code>
									</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
										{editing?.id === device.id ? (
											<select
												aria-label="Home"
												value={editing.location}
												onChange={(e) =>
													setEditing({...editing, location: e.target.value})
												}
												className="px-2 py-1 border border-gray-300 rounded-md text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:border-transparent">
												{!locations.some((l) => l.name === editing.location) && (
													<option value={editing.location}>{editing.location}</option>
												)}
												{locations.map((loc) => (
													<option key={loc.id} value={loc.name}>
														{loc.name}
													</option>
												))}
											</select>
										) : (
											device.location
										)}
									</td>
									<td className="px-6 py-4 whitespace-nowrap">
										<span
											className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
												device.isActive
													? 'bg-green-100 text-green-800'
													: 'bg-red-100 text-red-800'
											}`}>
											{device.isActive ? 'Active' : 'Inactive'}
										</span>
									</td>
									<td className="px-6 py-4 whitespace-nowrap">
										<span
											className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
												device.isPaired
													? 'bg-green-100 text-green-800'
													: 'bg-gray-100 text-gray-600'
											}`}>
											{device.isPaired ? 'Paired' : 'Not paired yet'}
										</span>
										{thisDevice?.paired && thisDevice.id === device.id && (
											<span className="ml-2 text-xs text-gray-500">
												(this device)
											</span>
										)}
									</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
										{device.lastUsedAt
											? new Date(device.lastUsedAt).toLocaleString()
											: 'Never'}
									</td>
									<td className="sticky right-0 bg-white px-6 py-4 whitespace-nowrap text-sm font-medium space-x-3">
										{editing?.id === device.id ? (
											<>
												<button
													onClick={handleSaveEdit}
													disabled={savingEdit}
													className="text-blue-600 hover:text-blue-900 disabled:opacity-50">
													{savingEdit ? 'Saving…' : 'Save'}
												</button>
												<button
													onClick={() => setEditing(null)}
													className="text-gray-600 hover:text-gray-900">
													Cancel
												</button>
											</>
										) : (
											<>
												<button
													onClick={() =>
														setEditing({
															id: device.id,
															deviceName: device.deviceName,
															location: device.location,
														})
													}
													className="text-blue-600 hover:text-blue-900">
													Edit
												</button>
										<button
											onClick={() =>
												handleToggleStatus(device.id, device.isActive)
											}
											className={`${
												device.isActive
													? 'text-orange-600 hover:text-orange-900'
													: 'text-green-600 hover:text-green-900'
											}`}>
											{device.isActive ? 'Deactivate' : 'Activate'}
										</button>
										{device.isPaired && (
											<button
												onClick={() => handleUnpair(device)}
												className="text-gray-600 hover:text-gray-900">
												Unpair
											</button>
										)}
										<button
											onClick={() => handleDelete(device)}
											className="text-red-600 hover:text-red-900">
											Delete
										</button>
											</>
										)}
									</td>
								</tr>
							))
						)}
					</tbody>
				</table>
			</div>

			<PasswordCutoverCard />

			{/* Device ID Helper */}
			<div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
				<h4 className="font-semibold text-blue-900 mb-2">
					📝 How to get Device ID
				</h4>
				<p className="text-sm text-blue-800 mb-3">
					On the device you want to register, open the browser console (F12) and
					run:
				</p>
				<code className="block bg-blue-100 p-3 rounded text-sm font-mono text-blue-900">
					localStorage.getItem(&apos;kiosk_device_id&apos;)
				</code>
				<p className="text-xs text-blue-700 mt-2">
					Copy the result and paste it in the &apos;Device ID&apos; field above.
				</p>
			</div>
		</div>
	);
}
