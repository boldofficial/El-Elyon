// Wording for a resident's ISP row on the Compliance page when no plan is
// active. Kept free of the database so it can be tested on its own.

export type IspRowFile = {
	status: string;
	versionLabel: string;
	uploadedAt: Date;
	finalizedAt: Date | null;
	archivedAt: Date | null;
};

const newestFirst =
	(at: (f: IspRowFile) => Date | null) => (a: IspRowFile, b: IspRowFile) =>
		(at(b)?.getTime() ?? 0) - (at(a)?.getTime() ?? 0);

const day = (d: Date) => d.toLocaleDateString();

export function describeNoActiveIsp(files: IspRowFile[]): {
	description: string;
	lastAction: string;
} {
	// A draft is the work someone can pick up again, so it wins over archives.
	const latestDraft = files
		.filter((f) => f.status === 'draft')
		.sort(newestFirst((f) => f.finalizedAt ?? f.uploadedAt))[0];
	if (latestDraft) {
		return latestDraft.finalizedAt
			? {
					description: `${latestDraft.versionLabel}: finished, not activated yet`,
					lastAction: `Finished ${day(latestDraft.finalizedAt)}`,
				}
			: {
					description: `${latestDraft.versionLabel}: draft in progress`,
					lastAction: `Started ${day(latestDraft.uploadedAt)}`,
				};
	}

	if (files.length > 0) {
		const latest = [...files].sort(
			newestFirst((f) => f.archivedAt ?? f.uploadedAt)
		)[0];
		return {
			description: 'No active ISP',
			lastAction: latest.archivedAt
				? `Last plan archived ${day(latest.archivedAt)}`
				: 'No plan activated',
		};
	}

	return {description: 'No ISP on file', lastAction: 'Never uploaded'};
}
