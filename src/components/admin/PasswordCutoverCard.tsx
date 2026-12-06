'use client';

// Devices page: the code sign-in cut-over (plan, Rollout step 4). Shows
// whether "paired devices only" is switched on, and replaces staff and
// supervisor passwords with ones nobody knows, after a preview of who it
// will touch. Admins only; hides itself for anyone else.

import {useState} from 'react';
import {toast} from 'sonner';

type Person = {employeeId: string; name: string; role: string | null};
type Skipped = Person & {reason: string};

type Preview = {enforcementOn: boolean; targets: Person[]; skipped: Skipped[]};
type Result = {
	enforcementOn: boolean;
	scrambled: Person[];
	failed: (Person & {error: string})[];
	skipped: Skipped[];
};

const ENDPOINT = '/api/admin/login-codes/password-scramble';

export default function PasswordCutoverCard() {
	const [preview, setPreview] = useState<Preview | null>(null);
	const [result, setResult] = useState<Result | null>(null);
	const [working, setWorking] = useState(false);
	const [hidden, setHidden] = useState(false);

	const loadPreview = async () => {
		setWorking(true);
		setResult(null);
		try {
			const res = await fetch(ENDPOINT, {cache: 'no-store'});
			if (res.status === 403) {
				setHidden(true);
				return;
			}
			if (!res.ok) throw new Error('Could not load the preview');
			setPreview(await res.json());
		} catch (error: any) {
			toast.error(error.message || 'Could not load the preview');
		} finally {
			setWorking(false);
		}
	};

	const run = async () => {
		if (!preview || preview.targets.length === 0) return;
		if (
			!confirm(
				`Replace the passwords of ${preview.targets.length} staff and supervisors with random ones nobody knows?\n\nThey will only be able to sign in with their code on a paired device. This can't be undone, but anyone can be given a new code.`
			)
		)
			return;
		setWorking(true);
		try {
			const res = await fetch(ENDPOINT, {method: 'POST'});
			const data = await res.json();
			if (!res.ok) throw new Error(data.error || 'The scramble failed');
			setResult(data);
			setPreview(null);
			if (data.failed.length > 0) {
				toast.warning(`${data.failed.length} password(s) couldn't be replaced`);
			} else {
				toast.success(`${data.scrambled.length} password(s) replaced`);
			}
		} catch (error: any) {
			toast.error(error.message || 'The scramble failed');
		} finally {
			setWorking(false);
		}
	};

	if (hidden) return null;

	const enforcementOn = result?.enforcementOn ?? preview?.enforcementOn;

	return (
		<div className="rounded-lg border border-slate-200 bg-white p-4">
			<h3 className="font-semibold text-slate-900">Staff password cut-over</h3>
			<p className="mt-1 text-sm text-slate-600">
				Once every facility device above is paired and staff have their codes,
				replace staff and supervisor passwords so a code on a paired device is
				the only way in. Admins keep their passwords. Run it again after giving
				new codes out.
			</p>

			{enforcementOn !== undefined && (
				<p
					className={`mt-3 text-sm ${
						enforcementOn ? 'text-green-800' : 'text-amber-800'
					}`}>
					{enforcementOn
						? 'Paired devices only is ON: staff and supervisors are turned away on any other device.'
						: 'Paired devices only is OFF (ENFORCE_DEVICE_COOKIE). Staff signed in elsewhere stay signed in until it is switched on.'}
				</p>
			)}

			{!preview && !result && (
				<button
					onClick={loadPreview}
					disabled={working}
					className="mt-4 rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-800 hover:bg-slate-50 disabled:opacity-60">
					{working ? 'Loading…' : 'Preview who it would affect'}
				</button>
			)}

			{preview && (
				<div className="mt-4 space-y-3">
					<PeopleList
						title={`Will be replaced (${preview.targets.length})`}
						people={preview.targets}
						empty="Nobody yet: only staff and supervisors who have a sign-in code are included."
					/>
					<SkippedList skipped={preview.skipped} />
					<div className="flex flex-wrap gap-2">
						<button
							onClick={run}
							disabled={working || preview.targets.length === 0}
							className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60">
							{working
								? 'Replacing…'
								: `Replace ${preview.targets.length} password(s)`}
						</button>
						<button
							onClick={() => setPreview(null)}
							disabled={working}
							className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-800 hover:bg-slate-50">
							Cancel
						</button>
					</div>
				</div>
			)}

			{result && (
				<div className="mt-4 space-y-3">
					<PeopleList
						title={`Replaced (${result.scrambled.length})`}
						people={result.scrambled}
						empty="Nobody."
					/>
					{result.failed.length > 0 && (
						<div>
							<p className="text-sm font-medium text-red-800">
								Couldn&apos;t replace ({result.failed.length}). Try again.
							</p>
							<ul className="mt-1 text-sm text-red-800">
								{result.failed.map((person) => (
									<li key={person.employeeId}>{person.name}</li>
								))}
							</ul>
						</div>
					)}
					<SkippedList skipped={result.skipped} />
					<button
						onClick={() => setResult(null)}
						className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-800 hover:bg-slate-50">
						Done
					</button>
				</div>
			)}
		</div>
	);
}

function PeopleList({title, people, empty}: {title: string; people: Person[]; empty: string}) {
	return (
		<div>
			<p className="text-sm font-medium text-slate-900">{title}</p>
			{people.length === 0 ? (
				<p className="mt-1 text-sm text-slate-600">{empty}</p>
			) : (
				<ul className="mt-1 text-sm text-slate-700">
					{people.map((person) => (
						<li key={person.employeeId}>
							{person.name}
							{person.role && <span className="text-slate-500"> · {person.role}</span>}
						</li>
					))}
				</ul>
			)}
		</div>
	);
}

function SkippedList({skipped}: {skipped: Skipped[]}) {
	if (skipped.length === 0) return null;
	return (
		<details className="text-sm">
			<summary className="cursor-pointer text-slate-700">
				Left alone ({skipped.length})
			</summary>
			<ul className="mt-1 space-y-0.5 text-slate-600">
				{skipped.map((person) => (
					<li key={person.employeeId}>
						{person.name}: {person.reason}
					</li>
				))}
			</ul>
		</details>
	);
}
