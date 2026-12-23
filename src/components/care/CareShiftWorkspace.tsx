'use client';

import React, {useState, useEffect, useRef} from 'react';
import SelfieCapture from '../shared/SelfieCapture';
import {toast} from 'sonner';
import {SHIFT_SLOTS, type ShiftSlot} from '@/lib/water-temperature';
import type {WaterTemperatureStatus} from '@/db/queries/water-temperature';
import {HOME_ACTIVITIES_CHANGED_EVENT} from '@/lib/home-activities';
import {
	clockOutWarnings,
	loadActivitiesToConfirm,
	type ClockOutWarnings,
} from './clockOutModel';
import {TonightAnswer} from './HomeActivities';
import DashboardNotifications from './DashboardNotifications';
import TaskCalendar from './TaskCalendar';

interface CareShiftWorkspaceProps {
	onShiftChange?: () => void;
	/** Current water-temperature obligation status, supplied by CarePortal.
	 * Used only to warn before clock-out (R10) -- it never blocks it. */
	waterTemperatureStatus?: WaterTemperatureStatus;
	/** Opens the Tasks screen from the calendar. Omitted until clocked in,
	 * because the rest of the portal is locked before then. */
	onOpenTasks?: () => void;
}

const SHIFT_SLOT_LABELS: Record<ShiftSlot, string> = {
	1: '1st Shift',
	2: '2nd Shift',
	3: '3rd Shift',
};

/**
 * Builds the clock-in request payload from the currently selected house and
 * shift slot, or returns null if either is missing/invalid. Used by both
 * the normal and selfie clock-in paths so they always submit the same
 * (location, shiftSlot) pair -- see R1/KTD1 in the daily water-temperature
 * checks plan: the slot must be explicitly selected, never inferred, and
 * must be preserved across the selfie-capture interstitial.
 */
export function buildClockInPayload(
	selectedLocation: string,
	selectedShiftSlot: ShiftSlot | ''
): {location: string; shiftSlot: ShiftSlot} | null {
	if (!selectedLocation || !selectedLocation.trim()) return null;
	if (selectedShiftSlot === '') return null;
	if (!SHIFT_SLOTS.includes(selectedShiftSlot)) return null;
	return {location: selectedLocation, shiftSlot: selectedShiftSlot};
}

/**
 * Gate used by both the Clock In button's `disabled` state and the
 * beginning of handleClockIn/handleSelfieCapture, so a double-submit
 * (e.g. a rapid double Enter/click before React re-renders the disabled
 * button) is rejected the same way the UI already visually prevents it.
 */
export function canSubmitClockIn(args: {
	selectedLocation: string;
	selectedShiftSlot: ShiftSlot | '';
	isProcessing: boolean;
}): boolean {
	if (args.isProcessing) return false;
	return buildClockInPayload(args.selectedLocation, args.selectedShiftSlot) !== null;
}

/** Gate for the one-time legacy-shift classification action. */
export function canSubmitClassification(args: {
	selectedShiftSlot: ShiftSlot | '';
	isProcessing: boolean;
}): boolean {
	if (args.isProcessing) return false;
	if (args.selectedShiftSlot === '') return false;
	return SHIFT_SLOTS.includes(args.selectedShiftSlot);
}

export default function CareShiftWorkspace({
	onShiftChange,
	waterTemperatureStatus = 'no_shift',
	onOpenTasks,
}: CareShiftWorkspaceProps) {
	const [sessionInfo, setSessionInfo] = useState<any>(null);
	const [currentShift, setCurrentShift] = useState<any>(null);
	const [isSelfieEnforced, setIsSelfieEnforced] = useState(false);
	const [isProcessing, setIsProcessing] = useState(false);
	const [showSelfieCapture, setShowSelfieCapture] = useState(false);
	const [selectedLocation, setSelectedLocation] = useState('');
	const [selectedShiftSlot, setSelectedShiftSlot] = useState<ShiftSlot | ''>('');
	const [classifyShiftSlot, setClassifyShiftSlot] = useState<ShiftSlot | ''>('');
	const [isClassifying, setIsClassifying] = useState(false);
	const [selfieAction, setSelfieAction] = useState<
		'clockIn' | 'clockOut' | null
	>(null);
	const [currentTime, setCurrentTime] = useState(Date.now());
	const [clockOutWarning, setClockOutWarning] = useState<ClockOutWarnings | null>(null);
	const clockOutWarningRef = useRef<HTMLDivElement | null>(null);

	// Fetch session info and current shift
	useEffect(() => {
		async function fetchData() {
			try {
				const sessionRes = await fetch('/api/access/session');
				const session = await sessionRes.json();
				setSessionInfo(session);
				if (session?.locations?.length) {
					setSelectedLocation((current) => current || session.locations[0]);
				}

				const shiftRes = await fetch('/api/shifts/current');
				const shift = await shiftRes.json();
				setCurrentShift(shift);

				const configRes = await fetch('/api/settings/app');
				const config = await configRes.json();
				setIsSelfieEnforced(config?.selfieEnforced || false);
			} catch (error) {
				console.error('Error fetching shift data:', error);
			}
		}

		fetchData();
	}, []);

	// Move focus to the warning once it is on screen, so it is not silently skipped.
	useEffect(() => {
		if (clockOutWarning) clockOutWarningRef.current?.focus();
	}, [clockOutWarning]);

	// Answering the outing beside this card makes its warning out of date. If
	// something is still outstanding, the next press says so again.
	useEffect(() => {
		const clear = () => setClockOutWarning(null);
		window.addEventListener(HOME_ACTIVITIES_CHANGED_EVENT, clear);
		return () => window.removeEventListener(HOME_ACTIVITIES_CHANGED_EVENT, clear);
	}, []);

	// Update current time every second for live duration display
	useEffect(() => {
		const interval = setInterval(() => {
			setCurrentTime(Date.now());
		}, 1000);
		return () => clearInterval(interval);
	}, []);

	const handleClockIn = async () => {
		if (!sessionInfo?.locations?.length) {
			toast.error('No assigned locations. Contact your supervisor.');
			return;
		}

		if (!selectedLocation) {
			toast.error('Select a location before clocking in.');
			return;
		}

		if (selectedShiftSlot === '') {
			toast.error('Select a shift (1st, 2nd, or 3rd) before clocking in.');
			return;
		}

		if (!canSubmitClockIn({selectedLocation, selectedShiftSlot, isProcessing})) {
			return;
		}

		// Check if selfie is required
		if (isSelfieEnforced) {
			setSelfieAction('clockIn');
			setShowSelfieCapture(true);
			return;
		}

		const payload = buildClockInPayload(selectedLocation, selectedShiftSlot);
		if (!payload) {
			toast.error('Select a location and shift before clocking in.');
			return;
		}

		// Proceed without selfie
		setIsProcessing(true);
		try {
			const res = await fetch('/api/shifts/clock-in', {
				method: 'POST',
				headers: {'Content-Type': 'application/json'},
				body: JSON.stringify(payload),
			});

			if (!res.ok) {
				const data = await res.json().catch(() => null);
				throw new Error(data?.error || 'Failed to clock in');
			}

			toast.success('Clocked in successfully');

			// Refresh current shift
			const shiftRes = await fetch('/api/shifts/current');
			const shift = await shiftRes.json();
			setCurrentShift(shift);

			// Notify parent to update sidebar
			onShiftChange?.();
		} catch (error: any) {
			toast.error(error.message || 'Failed to clock in');
		} finally {
			setIsProcessing(false);
		}
	};

	/**
	 * Clock-out is warned about but never blocked when the water-temperature
	 * obligation is missing or unresolved (R10/AE12, "Not To Do" #5). The
	 * first press surfaces the warning; confirming proceeds and leaves the
	 * server obligation untouched and visible to supervisors and replacement
	 * staff. From 5 PM it also asks once more about an outing planned for today
	 * at this home that nobody has confirmed.
	 */
	const handleClockOut = async () => {
		if (!currentShift) return;

		if (!clockOutWarning) {
			setIsProcessing(true);
			const activities = await loadActivitiesToConfirm(currentShift.location);
			setIsProcessing(false);
			const warnings = clockOutWarnings(waterTemperatureStatus, activities);
			if (warnings) {
				setClockOutWarning(warnings);
				return;
			}
		}
		setClockOutWarning(null);

		// Check if selfie is required for clock out
		if (isSelfieEnforced) {
			setSelfieAction('clockOut');
			setShowSelfieCapture(true);
			return;
		}

		setIsProcessing(true);
		try {
			const res = await fetch('/api/shifts/clock-out', {
				method: 'POST',
			});

			if (!res.ok) {
				const data = await res.json().catch(() => null);
				throw new Error(data?.error || 'Failed to clock out');
			}

			toast.success('Clocked out successfully');
			setCurrentShift(null);

			// Notify parent to update sidebar
			onShiftChange?.();
		} catch (error: any) {
			toast.error(error.message || 'Failed to clock out');
		} finally {
			setIsProcessing(false);
		}
	};

	const handleSelfieCapture = async (storageId: string) => {
		setShowSelfieCapture(false);
		setIsProcessing(true);
		try {
			let res;
			if (selfieAction === 'clockIn') {
				// The house and shift slot selected before selfie capture opened
				// are preserved in component state and reused here unchanged
				// (see buildClockInPayload) -- selfie capture must never lose or
				// reset the identity the staff member already chose.
				const payload = buildClockInPayload(selectedLocation, selectedShiftSlot);
				if (!payload) {
					throw new Error('Select a location and shift before clocking in.');
				}

				res = await fetch('/api/shifts/clock-in', {
					method: 'POST',
					headers: {'Content-Type': 'application/json'},
					body: JSON.stringify({
						...payload,
						selfieStorageId: storageId,
					}),
				});
				if (!res.ok) {
					const data = await res.json().catch(() => null);
					throw new Error(data?.error || 'Failed to clock in with selfie');
				}
				toast.success('Clocked in with selfie');
			} else if (selfieAction === 'clockOut') {
				res = await fetch('/api/shifts/clock-out', {
					method: 'POST',
					headers: {'Content-Type': 'application/json'},
					body: JSON.stringify({
						selfieStorageId: storageId,
					}),
				});
				if (!res.ok) {
					const data = await res.json().catch(() => null);
					throw new Error(data?.error || 'Failed to clock out with selfie');
				}
				toast.success('Clocked out with selfie');
				setCurrentShift(null); // Reset current shift after clock out
			} else {
				throw new Error('Invalid selfie action');
			}

			// Refresh current shift only if clocking in
			if (selfieAction === 'clockIn') {
				const shiftRes = await fetch('/api/shifts/current');
				const shift = await shiftRes.json();
				setCurrentShift(shift);
			}

			// Notify parent to update sidebar
			onShiftChange?.();
		} catch (error: any) {
			toast.error(error.message || 'Failed to process selfie action');
		} finally {
			setIsProcessing(false);
			setSelfieAction(null);
		}
	};

	const handleClassifyShift = async () => {
		if (!canSubmitClassification({selectedShiftSlot: classifyShiftSlot, isProcessing: isClassifying})) {
			if (classifyShiftSlot === '') {
				toast.error('Select a shift (1st, 2nd, or 3rd) to continue.');
			}
			return;
		}

		setIsClassifying(true);
		try {
			const res = await fetch('/api/shifts/current/classify', {
				method: 'POST',
				headers: {'Content-Type': 'application/json'},
				body: JSON.stringify({shiftSlot: classifyShiftSlot}),
			});

			if (!res.ok) {
				const data = await res.json().catch(() => null);
				throw new Error(data?.error || 'Failed to classify shift');
			}

			const shift = await res.json();
			setCurrentShift(shift);
			toast.success('Shift updated');
			onShiftChange?.();
		} catch (error: any) {
			toast.error(error.message || 'Failed to classify shift');
			// Reload the authoritative current shift so a failed/ambiguous
			// classification never leaves stale local state on screen.
			try {
				const shiftRes = await fetch('/api/shifts/current');
				const shift = await shiftRes.json();
				setCurrentShift(shift);
			} catch {
				// Ignore; the existing currentShift state is preserved.
			}
		} finally {
			setIsClassifying(false);
		}
	};

	const formatDuration = (startTime: string | Date) => {
		const start = new Date(startTime).getTime();
		const duration = currentTime - start;
		const hours = Math.floor(duration / (1000 * 60 * 60));
		const minutes = Math.floor((duration % (1000 * 60 * 60)) / (1000 * 60));
		const seconds = Math.floor((duration % (1000 * 60)) / 1000);
		return `${hours}h ${minutes}m ${seconds}s`;
	};

	if (showSelfieCapture) {
		return (
			<SelfieCapture
				onCapture={handleSelfieCapture}
				onCancel={() => {
					setShowSelfieCapture(false);
					setSelfieAction(null);
				}}
			/>
		);
	}

	return (
		<div className="max-w-6xl mx-auto">
			<h2 className="text-2xl font-bold text-gray-900 mb-4">Your shift</h2>

			{/* Left: the clock card, then everything that needs doing in order
			    of urgency. Right: the task calendar. On a narrow screen the
			    calendar drops below, so the page reads as one list. */}
			<div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-start">
			<div className="space-y-6 min-w-0">
			{/* Current Status */}
			<div className="bg-white rounded-lg shadow-sm border p-5">
				<div className={currentShift ? '' : 'text-center'}>
					{currentShift ? (
						<div className="space-y-4">
							<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
								<div className="inline-flex items-center px-3 py-1.5 rounded-full bg-green-100 text-green-800 text-sm font-medium">
									<div className="w-2 h-2 bg-green-500 rounded-full mr-2 animate-pulse"></div>
									Clocked in
								</div>
								<p className="text-xl font-semibold text-gray-900 tabular-nums">
									{formatDuration(currentShift.clockInTime)}
								</p>
							</div>
							<p className="text-sm text-gray-600">
								{currentShift.location}
								{currentShift.shiftSlot
									? ` · ${SHIFT_SLOT_LABELS[currentShift.shiftSlot as ShiftSlot]}`
									: ''}
								{' · since '}
								{new Date(currentShift.clockInTime).toLocaleString(undefined, {
									month: 'short',
									day: 'numeric',
									hour: 'numeric',
									minute: '2-digit',
								})}
							</p>

							{currentShift.needsClassification ? (
								<div className="max-w-sm text-left bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-3">
									<p className="text-sm text-amber-800">
										This shift was started before shift tracking was required.
										Select which shift you are working to continue.
									</p>
									<div>
										<label
											htmlFor="classify-shift-slot"
											className="block text-sm font-medium text-gray-700 mb-2">
											Shift
										</label>
										<select
											id="classify-shift-slot"
											value={classifyShiftSlot}
											onChange={(event) =>
												setClassifyShiftSlot(
													event.target.value
														? (Number(event.target.value) as ShiftSlot)
														: ''
												)
											}
											disabled={isClassifying}
											className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 shadow-sm focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20 disabled:opacity-50">
											<option value="">Select a shift</option>
											{SHIFT_SLOTS.map((slot) => (
												<option key={slot} value={slot}>
													{SHIFT_SLOT_LABELS[slot]}
												</option>
											))}
										</select>
									</div>
									<button
										onClick={handleClassifyShift}
										disabled={
											!canSubmitClassification({
												selectedShiftSlot: classifyShiftSlot,
												isProcessing: isClassifying,
											})
										}
										className="w-full bg-amber-600 text-white py-2 px-4 rounded-lg hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium">
										{isClassifying ? 'Saving...' : 'Confirm Shift'}
									</button>
								</div>
							) : null}

							{clockOutWarning ? (
								<div
									ref={clockOutWarningRef}
									tabIndex={-1}
									role="alert"
									aria-live="assertive"
									className="max-w-sm text-left bg-amber-50 border-2 border-amber-400 rounded-lg p-4 space-y-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500">
									{clockOutWarning.water && (
										<>
											<p className="text-sm font-semibold text-amber-900">
												<span aria-hidden="true">⚠ </span>
												Water temperature check outstanding
											</p>
											<p className="text-sm text-amber-900">{clockOutWarning.water}</p>
											<button
												onClick={() => setClockOutWarning(null)}
												className="w-full min-h-[44px] border border-amber-500 text-amber-900 rounded-lg px-4 hover:bg-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 font-medium">
												Go back and record it
											</button>
										</>
									)}
									{clockOutWarning.activities.map((a) => (
										<div key={a.id}>
											<p className="text-sm font-semibold text-amber-900">{a.question}</p>
											<p className="text-sm text-amber-900">
												It was planned for today at {a.place}, and nobody has said what
												happened. You can still clock out.
											</p>
											<TonightAnswer id={a.id} />
										</div>
									))}
								</div>
							) : null}

							<button
								onClick={handleClockOut}
								disabled={isProcessing}
								className="w-full sm:w-auto min-h-[44px] bg-red-600 text-white py-2.5 px-6 rounded-lg hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-red-500">
								{isProcessing
									? 'Clocking Out...'
									: clockOutWarning
										? 'Clock Out Anyway'
										: 'Clock Out'}
							</button>
						</div>
					) : (
						<div className="space-y-4">
							<div className="inline-flex items-center px-4 py-2 rounded-full bg-gray-100 text-gray-600">
								<div className="w-2 h-2 bg-gray-400 rounded-full mr-2"></div>
								Not Clocked In
							</div>

							{sessionInfo?.locations?.length ? (
								<div className="space-y-4">
									{sessionInfo.locations.length > 1 ? (
										<div className="max-w-xs mx-auto text-left">
											<label
												htmlFor="clock-in-location"
												className="block text-sm font-medium text-gray-700 mb-2">
												Clock-in location
											</label>
											<select
												id="clock-in-location"
												value={selectedLocation}
												onChange={(event) => setSelectedLocation(event.target.value)}
												disabled={isProcessing}
												className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 shadow-sm focus:border-green-500 focus:outline-none focus:ring-2 focus:ring-green-500/20 disabled:opacity-50">
												{sessionInfo.locations.map((location: string) => (
													<option key={location} value={location}>
														{location}
													</option>
												))}
											</select>
										</div>
									) : (
										<p className="text-sm text-gray-600">
											Assigned Location: {sessionInfo.locations[0]}
										</p>
									)}

									<div className="max-w-xs mx-auto text-left">
										<label
											htmlFor="clock-in-shift-slot"
											className="block text-sm font-medium text-gray-700 mb-2">
											Shift
										</label>
										<select
											id="clock-in-shift-slot"
											value={selectedShiftSlot}
											onChange={(event) =>
												setSelectedShiftSlot(
													event.target.value
														? (Number(event.target.value) as ShiftSlot)
														: ''
												)
											}
											disabled={isProcessing}
											className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 shadow-sm focus:border-green-500 focus:outline-none focus:ring-2 focus:ring-green-500/20 disabled:opacity-50">
											<option value="">Select a shift</option>
											{SHIFT_SLOTS.map((slot) => (
												<option key={slot} value={slot}>
													{SHIFT_SLOT_LABELS[slot]}
												</option>
											))}
										</select>
									</div>

									<button
										onClick={handleClockIn}
										disabled={
											!canSubmitClockIn({selectedLocation, selectedShiftSlot, isProcessing})
										}
										className="w-full max-w-xs mx-auto bg-green-600 text-white py-3 px-6 rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium">
										{isProcessing ? 'Clocking In...' : 'Clock In'}
									</button>
								</div>
							) : (
								<div className="text-center py-4">
									<p className="text-gray-600 mb-2">No assigned locations</p>
									<p className="text-sm text-gray-500">
										Contact your supervisor to get assigned to locations
									</p>
								</div>
							)}
						</div>
					)}
				</div>
			</div>

			{/* What needs doing, sorted by urgency */}
			<DashboardNotifications />

			{/* Shift guidelines never change, so they stay folded away. */}
			<details className="group bg-white rounded-lg border">
				<summary className="px-4 py-3 flex items-center cursor-pointer list-none text-sm font-medium text-gray-700 [&::-webkit-details-marker]:hidden">
					Shift guidelines
					<span aria-hidden="true" className="ml-auto transition-transform group-open:rotate-180">
						▾
					</span>
				</summary>
				<ul className="space-y-2 text-sm text-gray-700 px-4 pb-4">
					<li className="flex items-start">
						<span className="mr-2">•</span>
						<span>Clock in at the start of your scheduled shift</span>
					</li>
					<li className="flex items-start">
						<span className="mr-2">•</span>
						<span>
							Clock out at the end of your shift or when leaving the facility
						</span>
					</li>
					<li className="flex items-start">
						<span className="mr-2">•</span>
						<span>Contact your supervisor for any time adjustments needed</span>
					</li>
					<li className="flex items-start">
						<span className="mr-2">•</span>
						<span>
							All clock in/out times are automatically recorded for payroll
						</span>
					</li>
				</ul>
			</details>
			</div>

			<TaskCalendar onOpenTasks={onOpenTasks} />
			</div>
		</div>
	);
}
