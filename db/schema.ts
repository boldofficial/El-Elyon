import {
	pgTable,
	text,
	varchar,
	integer,
	timestamp,
	boolean,
	jsonb,
	index,
	uniqueIndex,
	primaryKey,
	check,
	uuid,
	date,
	time,
	numeric,
	type AnyPgColumn
} from 'drizzle-orm/pg-core';
import {relations, sql} from 'drizzle-orm';

// Create a custom table creator with a prefix
// const pgTable = pgTableCreator((name) => `el_elyon_${name}`);

// Residents Table
export const residents = pgTable(
	'residents',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		name: varchar('name', {length: 255}).notNull(),
		dateOfBirth: varchar('date_of_birth', {length: 50}),
		dob: varchar('dob', {length: 50}),
		location: varchar('location', {length: 255}).notNull(),
		status: varchar('status', {length: 20}).notNull().default('active'),
		inactiveReason: varchar('inactive_reason', {length: 50}),
		// Day the resident left: date of death, placement termination or
		// discharge, depending on inactiveReason. Stored as a calendar date
		// (YYYY-MM-DD) so it never shifts across time zones.
		inactiveDate: date('inactive_date'),

		// NEW FIELDS
		phone: varchar('phone', {length: 50}),
		placementDate: timestamp('placement_date'),
		sex: varchar('sex', {length: 20}),
		weight: varchar('weight', {length: 50}),
		height: varchar('height', {length: 50}),
		hairColor: varchar('hair_color', {length: 50}),
		diagnosis: text('diagnosis'),
		allergies: text('allergies'),
		supportBroker: varchar('support_broker', {length: 255}),
		importantRelationships: text('important_relationships'),

		// Funding & Case Management
		fundingAgency: varchar('funding_agency', {length: 255}),
		caseManagerName: varchar('case_manager_name', {length: 255}),
		caseManagerPhone: varchar('case_manager_phone', {length: 50}),
		caseManagerEmail: varchar('case_manager_email', {length: 255}),

		// Vocational Agency
		vocationalAgency: varchar('vocational_agency', {length: 255}),
		vocationalAgencyAddress: text('vocational_agency_address'),

		// Existing fields
		guardianIds: jsonb('guardian_ids').$type<string[]>(),
		emergencyContact: text('emergency_contact'),
		medicalInfo: text('medical_info'),
		careNotes: text('care_notes'),
		profileImageId: varchar('profile_image_id', {length: 500}),
		// Per-resident opt-in for the per-meal carbohydrate log (see carbLogs).
		// Toggled by admins/supervisors from the resident profile.
		carbTrackingEnabled: boolean('carb_tracking_enabled')
			.notNull()
			.default(false),
		// Per-resident opt-in for the blood sugar log (see bloodGlucoseLogs),
		// plus the resident's critical limits in mg/dL. A null limit falls
		// back to DEFAULT_GLUCOSE_THRESHOLDS in lib/blood-glucose.ts.
		glucoseTrackingEnabled: boolean('glucose_tracking_enabled')
			.notNull()
			.default(false),
		glucoseCriticalLowMgDl: integer('glucose_critical_low_mg_dl'),
		glucoseCriticalHighMgDl: integer('glucose_critical_high_mg_dl'),
		// Check types expected every day (e.g. ['before_breakfast', 'bedtime']);
		// drives the "due / missed" reminders.
		glucoseScheduledChecks: jsonb('glucose_scheduled_checks')
			.$type<string[]>()
			.notNull()
			.default([]),
		// Physician's instructions shown to staff on the entry screen.
		glucoseCareInstructions: text('glucose_care_instructions'),
		createdAt: timestamp('created_at').defaultNow(),
		createdBy: varchar('created_by', {length: 255})
	},
	(table) => ({
		locationIdx: index('residents_location_idx').on(table.location),
		createdByIdx: index('residents_created_by_idx').on(table.createdBy)
	})
);

// Guardians Table
export const guardians = pgTable(
	'guardians',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		name: varchar('name', {length: 255}).notNull(),
		relationship: varchar('relationship', {length: 100}),
		phone: varchar('phone', {length: 50}).notNull(),
		email: varchar('email', {length: 255}).notNull(),
		address: text('address'),
		residentIds: jsonb('resident_ids').$type<string[]>(),
		createdAt: timestamp('created_at').defaultNow(),
		createdBy: varchar('created_by', {length: 255})
	},
	(table) => ({
		createdByIdx: index('guardians_created_by_idx').on(table.createdBy)
	})
);

// Employees Table
export const employees = pgTable(
	'employees',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		employeeId: varchar('employee_id', {length: 255}),
		name: varchar('name', {length: 255}).notNull(),
		email: varchar('email', {length: 255}),
		workEmail: varchar('work_email', {length: 255}).notNull(),
		phone: varchar('phone', {length: 50}),
		role: varchar('role', {length: 50}),
		locations: jsonb('locations').$type<string[]>().notNull().default([]),
		employmentStatus: varchar('employment_status', {length: 100}),

		// NEW HR FIELDS
		dateOfHire: timestamp('date_of_hire'),
		tbTestFileId: varchar('tb_test_file_id', {length: 500}),
		tbTestExpiresAt: timestamp('tb_test_expires_at'),
		backgroundCheckFileId: varchar('background_check_file_id', {length: 500}),
		backgroundCheckExpiresAt: timestamp('background_check_expires_at'),
		applicationFormFileId: varchar('application_form_file_id', {length: 500}),
		personalBio: text('personal_bio'),

		// Staff Directory profile (shown to state inspectors; admin-edited)
		dateOfBirth: date('date_of_birth'),
		sex: varchar('sex', {length: 20}),
		homeAddress: text('home_address'),
		emergencyContactName: varchar('emergency_contact_name', {length: 255}),
		emergencyContactPhone: varchar('emergency_contact_phone', {length: 50}),
		emergencyContactRelationship: varchar('emergency_contact_relationship', {length: 100}),
		profileNotes: text('profile_notes'),

		// Existing fields
		createdAt: timestamp('created_at').defaultNow(),
		createdBy: varchar('created_by', {length: 255}),
		updatedAt: timestamp('updated_at'),
		clerkUserId: varchar('clerk_user_id', {length: 255}),
		assignedDeviceId: varchar('assigned_device_id', {length: 255}),
		invitedAt: timestamp('invited_at'),
		invitedBy: varchar('invited_by', {length: 255}),
		hasAcceptedInvite: boolean('has_accepted_invite'),
		inviteToken: varchar('invite_token', {length: 255}),
		inviteExpiresAt: timestamp('invite_expires_at'),
		onboardedBy: varchar('onboarded_by', {length: 255}),
		onboardedAt: timestamp('onboarded_at'),
		inviteBounced: boolean('invite_bounced'),
		inviteResent: integer('invite_resent')
	},
	(table) => ({
		workEmailIdx: index('employees_work_email_idx').on(table.workEmail),
		emailIdx: index('employees_email_idx').on(table.email),
		clerkUserIdIdx: index('employees_clerk_user_id_idx').on(table.clerkUserId),
		assignedDeviceIdIdx: index('employees_assigned_device_id_idx').on(
			table.assignedDeviceId
		),
		inviteTokenIdx: index('employees_invite_token_idx').on(table.inviteToken)
	})
);

// Code-based sign-in codes (staff + supervisors only; admins use email).
//
// Kept in its own table, not on `employees`, so that no employee query -
// and so no API that returns employee rows - can ever carry the hash.
// One row per employee; resetting a code replaces the row.
//
// code_hash is HMAC-SHA256 of the normalized code keyed by
// LOGIN_CODE_PEPPER: a keyed hash, so the code can be looked up directly
// (there is no username). See lib/login-code.ts.
export const employeeLoginCodes = pgTable(
	'employee_login_codes',
	{
		employeeId: uuid('employee_id')
			.primaryKey()
			.references(() => employees.id, {onDelete: 'cascade'}),
		codeHash: varchar('code_hash', {length: 64}).notNull(),
		setAt: timestamp('set_at').notNull().defaultNow(),
		setBy: varchar('set_by', {length: 255}).notNull()
	},
	(table) => ({
		codeHashUidx: uniqueIndex('employee_login_codes_code_hash_uidx').on(
			table.codeHash
		)
	})
);

// Roles Table
export const roles = pgTable(
	'roles',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		clerkUserId: varchar('clerk_user_id', {length: 255}).notNull(),
		role: varchar('role', {length: 50}),
		locations: jsonb('locations').$type<string[]>().default([]),
		assignedBy: varchar('assigned_by', {length: 255}),
		assignedAt: timestamp('assigned_at'),
		teams: jsonb('teams').$type<string[]>()
	},
	(table) => ({
		clerkUserIdIdx: index('roles_clerk_user_id_idx').on(table.clerkUserId)
	})
);

// Delegated Admin Privileges Table
export const adminPrivileges = pgTable(
	'admin_privileges',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		clerkUserId: varchar('clerk_user_id', {length: 255}).notNull(),
		privilege: varchar('privilege', {length: 100}).notNull(),
		grantedBy: varchar('granted_by', {length: 255}).notNull(),
		grantedAt: timestamp('granted_at').notNull().defaultNow(),
		revokedBy: varchar('revoked_by', {length: 255}),
		revokedAt: timestamp('revoked_at')
	},
	(table) => ({
		clerkUserIdIdx: index('admin_privileges_clerk_user_id_idx').on(
			table.clerkUserId
		),
		activeIdx: index('admin_privileges_active_idx').on(
			table.clerkUserId,
			table.privilege
		)
	})
);

// Shifts Table
// locationId/shiftSlot/operationalDate/operationalTimeZoneSnapshot are nullable
// for backward compatibility with shifts that predate the daily water-temperature
// check feature. Post-cutover clock-ins are expected to populate all four
// together (enforced at the application layer in later units); the DB-level
// identityCompletenessCheck only guards against a partially-populated identity.
export const shifts = pgTable(
	'shifts',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		clerkUserId: varchar('clerk_user_id', {length: 255}).notNull(),
		location: varchar('location', {length: 255}).notNull(),
		clockInTime: timestamp('clock_in_time').notNull(),
		clockOutTime: timestamp('clock_out_time'),
		deviceId: varchar('device_id', {length: 255}),
		kioskId: uuid('kiosk_id'),
		notes: text('notes'),
		clockInSelfie: varchar('clock_in_selfie', {length: 255}),
		clockOutSelfie: varchar('clock_out_selfie', {length: 255}),
		locationId: uuid('location_id').references(() => locations.id, {
			onDelete: 'restrict'
		}),
		shiftSlot: integer('shift_slot'),
		operationalDate: date('operational_date', {mode: 'string'}),
		operationalTimeZoneSnapshot: varchar('operational_time_zone_snapshot', {
			length: 100
		}),
		// Set only on a shift a supervisor or admin recorded after the fact
		// because the worker forgot to clock in (see lib/missed-shift.ts).
		// Null on every real clock-in.
		enteredBy: varchar('entered_by', {length: 255}),
		enteredAt: timestamp('entered_at'),
		// Set only when a supervisor or admin closed a shift the worker forgot
		// to clock out of (see lib/shift-clock-out.ts). Null on a normal clock-out.
		clockedOutBy: varchar('clocked_out_by', {length: 255}),
		clockedOutAt: timestamp('clocked_out_at')
	},
	(table) => ({
		clerkUserIdIdx: index('shifts_clerk_user_id_idx').on(table.clerkUserId),
		locationIdx: index('shifts_location_idx').on(table.location),
		clockInTimeIdx: index('shifts_clock_in_time_idx').on(table.clockInTime),
		locationIdIdx: index('shifts_location_id_idx').on(table.locationId),
		operationalDateIdx: index('shifts_operational_date_idx').on(
			table.locationId,
			table.operationalDate
		),
		shiftSlotCheck: check(
			'shifts_shift_slot_check',
			sql`${table.shiftSlot} is null or ${table.shiftSlot} in (1, 2, 3)`
		),
		identityCompletenessCheck: check(
			'shifts_identity_completeness_check',
			sql`(
				${table.locationId} is null and ${table.shiftSlot} is null and
				${table.operationalDate} is null and ${table.operationalTimeZoneSnapshot} is null
			) or (
				${table.locationId} is not null and ${table.shiftSlot} is not null and
				${table.operationalDate} is not null and ${table.operationalTimeZoneSnapshot} is not null
			)`
		)
	})
);

// Kiosks Table
export const kiosks = pgTable(
	'kiosks',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		name: varchar('name', {length: 255}),
		location: varchar('location', {length: 255}).notNull(),
		deviceId: varchar('device_id', {length: 255}).notNull(),
		deviceLabel: varchar('device_label', {length: 255}),
		status: varchar('status', {length: 50}),
		active: boolean('active'),
		lastHeartbeat: timestamp('last_heartbeat'),
		lastSeenAt: timestamp('last_seen_at'),
		registeredAt: timestamp('registered_at'),
		registeredBy: varchar('registered_by', {length: 255}),
		createdAt: timestamp('created_at').defaultNow(),
		createdBy: varchar('created_by', {length: 255})
	},
	(table) => ({
		locationIdx: index('kiosks_location_idx').on(table.location),
		deviceIdIdx: index('kiosks_device_id_idx').on(table.deviceId)
	})
);

// Resident Logs Table
export const residentLogs = pgTable(
	'resident_logs',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		residentId: uuid('resident_id')
			.notNull()
			.references(() => residents.id, {onDelete: 'cascade'}),
		logType: varchar('log_type', {length: 100}), // e.g., 'daily_notes', 'medication'
		content: text('content'), // General notes
		timestamp: timestamp('timestamp').defaultNow(),
		createdBy: varchar('created_by', {length: 255}),
		location: varchar('location', {length: 255}),
		shiftId: uuid('shift_id').references(() => shifts.id),
		authorId: varchar('author_id', {length: 255}),
		authorName: varchar('author_name', {length: 255}),
		version: integer('version').default(1),
		template: varchar('template', {length: 255}),
		createdAt: timestamp('created_at').defaultNow(),
		// Set only on a late entry: the organization-local day the care happened.
		// createdAt stays the real submission time (see lib/care-log-policy.ts).
		loggedForDate: date('logged_for_date', {mode: 'string'}),
		lateEntryReason: text('late_entry_reason')
		// metadata: jsonb('metadata').$type<{
		// 	mood?: string;
		// 	behavior?: string;
		// 	activity?: string;
		// 	notes?: string;
		// }>(), // This will be replaced by residentLogActivities and incidentReports tables
	},
	(table) => ({
		residentIdIdx: index('resident_logs_resident_id_idx').on(table.residentId),
		locationIdx: index('resident_logs_location_idx').on(table.location),
		authorIdIdx: index('resident_logs_author_id_idx').on(table.authorId),
		authorNameIdx: index('resident_logs_author_name_idx').on(table.authorName),
		createdAtIdx: index('resident_logs_created_at_idx').on(table.createdAt)
	})
);

// Audit Logs Table
export const auditLogs = pgTable(
	'audit_logs',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		clerkUserId: varchar('clerk_user_id', {length: 255}),
		event: varchar('event', {length: 255}).notNull(),
		timestamp: timestamp('timestamp').notNull(),
		deviceId: varchar('device_id', {length: 255}).notNull(),
		location: varchar('location', {length: 255}).notNull(),
		details: text('details')
	},
	(table) => ({
		clerkUserIdIdx: index('audit_logs_clerk_user_id_idx').on(table.clerkUserId),
		timestampIdx: index('audit_logs_timestamp_idx').on(table.timestamp),
		eventIdx: index('audit_logs_event_idx').on(table.event)
	})
);

// Compliance Alerts Table
export const complianceAlerts = pgTable(
	'compliance_alerts',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		type: varchar('type', {length: 50}).notNull(),
		title: varchar('title', {length: 255}).notNull(),
		description: text('description').notNull(),
		location: varchar('location', {length: 255}).notNull(),
		status: varchar('status', {length: 50}).notNull(),
		severity: varchar('severity', {length: 50}).notNull(),
		active: boolean('active').notNull(),
		createdAt: timestamp('created_at').notNull(),
		dismissedBy: varchar('dismissed_by', {length: 255}),
		dismissedAt: timestamp('dismissed_at'),
		metadata: jsonb('metadata').$type<{
			residentId?: string;
			shiftId?: string;
			logType?: string;
			expectedCount?: number;
			actualCount?: number;
		}>()
	},
	(table) => ({
		statusIdx: index('compliance_alerts_status_idx').on(table.status),
		severityIdx: index('compliance_alerts_severity_idx').on(table.severity),
		locationIdx: index('compliance_alerts_location_idx').on(table.location),
		createdAtIdx: index('compliance_alerts_created_at_idx').on(table.createdAt)
	})
);

// ISP Files Table
export const ispFiles = pgTable(
	'isp_files',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		residentId: uuid('resident_id')
			.notNull()
			.references(() => residents.id, {onDelete: 'cascade'}),
		versionLabel: varchar('version_label', {length: 255}).notNull(),
		effectiveDate: timestamp('effective_date').notNull(),
		status: varchar('status', {length: 50}).notNull(),
		// File columns are set for uploaded plans and null for plans filled in
		// the app (form_data). The CHECK below requires one or the other.
		fileStorageId: varchar('file_storage_id', {length: 500}),
		fileName: varchar('file_name', {length: 255}),
		fileSize: integer('file_size'),
		contentType: varchar('content_type', {length: 100}),
		// In-app form (lib/forms). formKey + formRevision say which typed schema
		// formData was written against.
		formKey: varchar('form_key', {length: 64}),
		formRevision: varchar('form_revision', {length: 32}),
		formData: jsonb('form_data').$type<Record<string, unknown>>(),
		// Set once a form-built plan is finalized. A finalized row is frozen:
		// contentHash = sha256(canonical form data), and signatures bind to it.
		// Only finalized form rows can be activated.
		finalizedAt: timestamp('finalized_at'),
		finalizedBy: varchar('finalized_by', {length: 255}),
		contentHash: varchar('content_hash', {length: 64}),
		preparedBy: varchar('prepared_by', {length: 255}),
		notes: text('notes'),
		uploadedBy: varchar('uploaded_by', {length: 255}).notNull(),
		uploadedAt: timestamp('uploaded_at').notNull(),
		activatedBy: varchar('activated_by', {length: 255}),
		activatedAt: timestamp('activated_at'),
		archivedBy: varchar('archived_by', {length: 255}),
		archivedAt: timestamp('archived_at')
	},
	(table) => ({
		residentIdIdx: index('isp_files_resident_id_idx').on(table.residentId),
		statusIdx: index('isp_files_status_idx').on(table.status),
		effectiveDateIdx: index('isp_files_effective_date_idx').on(
			table.effectiveDate
		),
		residentVersionIdx: index('isp_files_resident_version_idx').on(
			table.residentId,
			table.versionLabel
		),
		fileOrFormCheck: check(
			'isp_files_file_or_form_check',
			sql`${table.fileStorageId} is not null or ${table.formData} is not null`
		)
	})
);

// ISP Access Logs Table
export const ispAccessLogs = pgTable(
	'isp_access_logs',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ispFileId: uuid('isp_file_id')
			.notNull()
			.references(() => ispFiles.id, {onDelete: 'cascade'}),
		residentId: uuid('resident_id')
			.notNull()
			.references(() => residents.id, {onDelete: 'cascade'}),
		clerkUserId: varchar('clerk_user_id', {length: 255}).notNull(),
		action: varchar('action', {length: 50}).notNull(),
		timestamp: timestamp('timestamp').notNull(),
		location: varchar('location', {length: 255}).notNull(),
		deviceId: varchar('device_id', {length: 255}).notNull(),
		ipAddress: varchar('ip_address', {length: 100}),
		userAgent: text('user_agent'),
		success: boolean('success').notNull(),
		errorMessage: text('error_message')
	},
	(table) => ({
		ispFileIdIdx: index('isp_access_logs_isp_file_id_idx').on(table.ispFileId),
		residentIdIdx: index('isp_access_logs_resident_id_idx').on(
			table.residentId
		),
		clerkUserIdIdx: index('isp_access_logs_clerk_user_id_idx').on(
			table.clerkUserId
		),
		timestampIdx: index('isp_access_logs_timestamp_idx').on(table.timestamp),
		actionIdx: index('isp_access_logs_action_idx').on(table.action)
	})
);

// ISP Table
export const isp = pgTable(
	'isp',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		residentId: uuid('resident_id')
			.notNull()
			.references(() => residents.id, {onDelete: 'cascade'}),
		published: boolean('published'),
		content: text('content'),
		goals: jsonb('goals').$type<string[]>(),
		version: integer('version'),
		createdAt: timestamp('created_at').defaultNow(),
		dueAt: timestamp('due_at')
	},
	(table) => ({
		residentIdIdx: index('isp_resident_id_idx').on(table.residentId)
	})
);

// ISP Acknowledgments Table
export const ispAcknowledgments = pgTable(
	'isp_acknowledgments',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		residentId: uuid('resident_id')
			.notNull()
			.references(() => residents.id, {onDelete: 'cascade'}),
		clerkUserId: varchar('clerk_user_id', {length: 255}).notNull(),
		ispId: uuid('isp_id')
			.notNull()
			.references(() => isp.id, {onDelete: 'cascade'}),
		acknowledgedAt: timestamp('acknowledged_at').notNull(),
		acknowledgedIsp: uuid('acknowledged_isp')
			.notNull()
			.references(() => isp.id)
	},
	(table) => ({
		residentUserIdx: index('isp_acknowledgments_resident_user_idx').on(
			table.residentId,
			table.clerkUserId
		)
	})
);

// ISP File Acknowledgments Table
// Read receipts for uploaded ISP *files* (the ispFiles system). Distinct from
// ispAcknowledgments, which is tied to the legacy `isp` content records.
export const ispFileAcknowledgments = pgTable(
	'isp_file_acknowledgments',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ispFileId: uuid('isp_file_id')
			.notNull()
			.references(() => ispFiles.id, {onDelete: 'cascade'}),
		residentId: uuid('resident_id')
			.notNull()
			.references(() => residents.id, {onDelete: 'cascade'}),
		clerkUserId: varchar('clerk_user_id', {length: 255}).notNull(),
		acknowledgedAt: timestamp('acknowledged_at').notNull().defaultNow(),
	},
	(table) => ({
		fileUserIdx: uniqueIndex('isp_file_ack_file_user_idx').on(
			table.ispFileId,
			table.clerkUserId
		),
		userIdx: index('isp_file_ack_user_idx').on(table.clerkUserId),
	})
);

// Fire Evac Table
export const fireEvac = pgTable(
	'fire_evac',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		residentId: uuid('resident_id')
			.notNull()
			.references(() => residents.id, {onDelete: 'cascade'}),
		location: varchar('location', {length: 255}),
		// Assigned when the assessment becomes final; null while it is a draft.
		version: integer('version'),
		// 'draft' | 'final'. Uploaded files are final on creation. Drafts never
		// count for compliance and are hidden from staff and inspectors.
		status: varchar('status', {length: 20}).notNull().default('final'),
		// The form's "Date Form Completed". The 12-month clock runs from this,
		// falling back to createdAt for uploaded files.
		completedAt: timestamp('completed_at'),
		formKey: varchar('form_key', {length: 64}),
		formRevision: varchar('form_revision', {length: 32}),
		formData: jsonb('form_data').$type<Record<string, unknown>>(),
		finalizedAt: timestamp('finalized_at'),
		finalizedBy: varchar('finalized_by', {length: 255}),
		contentHash: varchar('content_hash', {length: 64}),
		updatedAt: timestamp('updated_at'),
		mobilityNeeds: text('mobility_needs'),
		assistanceRequired: text('assistance_required'),
		medicalEquipment: text('medical_equipment'),
		specialInstructions: text('special_instructions'),
		createdAt: timestamp('created_at').defaultNow(),
		createdBy: varchar('created_by', {length: 255}),
		fileStorageId: varchar('file_storage_id', {length: 500}),
		fileName: varchar('file_name', {length: 255}),
		fileSize: integer('file_size'),
		contentType: varchar('content_type', {length: 100}),
		notes: text('notes')
	},
	(table) => ({
		residentIdIdx: index('fire_evac_resident_id_idx').on(table.residentId),
		locationIdx: index('fire_evac_location_idx').on(table.location),
		statusCheck: check(
			'fire_evac_status_check',
			sql`${table.status} in ('draft', 'final')`
		),
		finalHasVersionCheck: check(
			'fire_evac_final_version_check',
			sql`${table.status} <> 'final' or ${table.version} is not null`
		)
	})
);

// ISP Signatures Table
// One row per participant asked to sign a finalized, form-built ISP. Signed
// rows bind to the ISP's content_hash at signing time. Remote requests store
// only sha256 hashes of the link token and the emailed one-time code.
export const ispSignatures = pgTable(
	'isp_signatures',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ispFileId: uuid('isp_file_id')
			.notNull()
			.references(() => ispFiles.id, {onDelete: 'cascade'}),
		residentId: uuid('resident_id')
			.notNull()
			.references(() => residents.id, {onDelete: 'cascade'}),
		contentHash: varchar('content_hash', {length: 64}).notNull(),
		participantIndex: integer('participant_index'),
		signerName: varchar('signer_name', {length: 255}).notNull(),
		signerRole: varchar('signer_role', {length: 40}).notNull(),
		signerEmail: varchar('signer_email', {length: 255}),
		required: boolean('required').notNull().default(true),
		method: varchar('method', {length: 20}).notNull(),
		status: varchar('status', {length: 20}).notNull().default('pending'),
		signatureKind: varchar('signature_kind', {length: 10}),
		signatureImage: text('signature_image'),
		typedSignature: varchar('typed_signature', {length: 255}),
		consentVersion: varchar('consent_version', {length: 32}),
		consentedAt: timestamp('consented_at'),
		signedAt: timestamp('signed_at'),
		ipAddress: varchar('ip_address', {length: 100}),
		userAgent: text('user_agent'),
		facilitatedBy: varchar('facilitated_by', {length: 255}),
		facilitatedByName: varchar('facilitated_by_name', {length: 255}),
		deviceId: varchar('device_id', {length: 255}),
		tokenHash: varchar('token_hash', {length: 64}),
		tokenExpiresAt: timestamp('token_expires_at'),
		otpHash: varchar('otp_hash', {length: 64}),
		otpExpiresAt: timestamp('otp_expires_at'),
		otpAttempts: integer('otp_attempts').notNull().default(0),
		otpVerifiedAt: timestamp('otp_verified_at'),
		sentCount: integer('sent_count').notNull().default(0),
		lastSentAt: timestamp('last_sent_at'),
		declineReason: text('decline_reason'),
		declinedAt: timestamp('declined_at'),
		createdBy: varchar('created_by', {length: 255}).notNull(),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		voidedAt: timestamp('voided_at'),
		voidedBy: varchar('voided_by', {length: 255})
	},
	(table) => ({
		ispFileIdx: index('isp_signatures_isp_file_idx').on(table.ispFileId),
		residentIdx: index('isp_signatures_resident_idx').on(table.residentId),
		tokenHashIdx: uniqueIndex('isp_signatures_token_hash_idx').on(table.tokenHash),
		methodCheck: check(
			'isp_signatures_method_check',
			sql`${table.method} in ('in_person', 'remote')`
		),
		statusCheck: check(
			'isp_signatures_status_check',
			sql`${table.status} in ('pending', 'signed', 'declined', 'voided')`
		),
		signedHasSignatureCheck: check(
			'isp_signatures_signed_check',
			sql`${table.status} <> 'signed' or (${table.signedAt} is not null and (${table.signatureImage} is not null or ${table.typedSignature} is not null))`
		),
		remoteHasEmailCheck: check(
			'isp_signatures_remote_email_check',
			sql`${table.method} <> 'remote' or ${table.signerEmail} is not null`
		)
	})
);

/**
 * Emailed links to a signed copy of a finalized in-app ISP, sent by a manager
 * to the people who signed it. Guarded like remote signing: only the link
 * token's hash is stored, opening it needs a 6-digit code emailed to the same
 * address, and the verified session's hash replaces the code hash on the row.
 * A newer link for the same signature revokes the older one.
 */
export const ispCopyLinks = pgTable(
	'isp_copy_links',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ispFileId: uuid('isp_file_id')
			.notNull()
			.references(() => ispFiles.id, {onDelete: 'cascade'}),
		residentId: uuid('resident_id')
			.notNull()
			.references(() => residents.id, {onDelete: 'cascade'}),
		signatureId: uuid('signature_id')
			.notNull()
			.references(() => ispSignatures.id, {onDelete: 'cascade'}),
		contentHash: varchar('content_hash', {length: 64}).notNull(),
		recipientName: varchar('recipient_name', {length: 255}).notNull(),
		recipientEmail: varchar('recipient_email', {length: 255}).notNull(),
		tokenHash: varchar('token_hash', {length: 64}).notNull(),
		expiresAt: timestamp('expires_at').notNull(),
		otpHash: varchar('otp_hash', {length: 64}),
		otpExpiresAt: timestamp('otp_expires_at'),
		otpAttempts: integer('otp_attempts').notNull().default(0),
		otpVerifiedAt: timestamp('otp_verified_at'),
		sentBy: varchar('sent_by', {length: 255}).notNull(),
		sentAt: timestamp('sent_at').notNull().defaultNow(),
		revokedAt: timestamp('revoked_at'),
		lastViewedAt: timestamp('last_viewed_at'),
		viewCount: integer('view_count').notNull().default(0)
	},
	(table) => ({
		ispFileIdx: index('isp_copy_links_isp_file_idx').on(table.ispFileId),
		signatureIdx: index('isp_copy_links_signature_idx').on(table.signatureId),
		tokenHashIdx: uniqueIndex('isp_copy_links_token_hash_idx').on(table.tokenHash)
	})
);

// Config Table
export const config = pgTable(
	'config',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		complianceReminderTemplate: text('compliance_reminder_template'),
		guardianInviteTemplate: text('guardian_invite_template'),
		alertWeekday: integer('alert_weekday'),
		alertHour: integer('alert_hour'),
		alertMinute: integer('alert_minute'),
		selfieEnforced: boolean('selfie_enforced'),
		// Canonical organization-local timezone used to freeze operational dates
		// for shifts and water-temperature checks (see KTD2 in the daily
		// water-temperature checks plan). IANA validity is enforced in
		// lib/water-temperature.ts, not at the database level.
		operationalTimeZone: varchar('operational_time_zone', {length: 100})
			.notNull()
			.default('America/Chicago')
	},
	(table) => ({
		operationalTimeZoneCheck: check(
			'config_operational_time_zone_check',
			sql`length(btrim(${table.operationalTimeZone})) > 0`
		)
	})
);

// Guardian Checklist Templates Table
export const guardianChecklistTemplates = pgTable(
	'guardian_checklist_templates',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		name: varchar('name', {length: 255}).notNull(),
		description: text('description'),
		questions: jsonb('questions')
			.$type<
				Array<{
					id: string;
					text: string;
					type: 'yes_no' | 'text' | 'rating';
					required: boolean;
				}>
			>()
			.notNull(),
		createdBy: varchar('created_by', {length: 255}).notNull(),
		createdAt: timestamp('created_at').notNull(),
		updatedAt: timestamp('updated_at'),
		updatedBy: varchar('updated_by', {length: 255}),
		active: boolean('active').notNull()
	},
	(table) => ({
		activeIdx: index('guardian_checklist_templates_active_idx').on(
			table.active
		),
		createdByIdx: index('guardian_checklist_templates_created_by_idx').on(
			table.createdBy
		)
	})
);

// Guardian Checklist Links Table
export const guardianChecklistLinks = pgTable(
	'guardian_checklist_links',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		residentId: uuid('resident_id')
			.notNull()
			.references(() => residents.id, {onDelete: 'cascade'}),
		templateId: uuid('template_id')
			.notNull()
			.references(() => guardianChecklistTemplates.id, {onDelete: 'cascade'}),
		guardianEmail: varchar('guardian_email', {length: 255}).notNull(),
		token: varchar('token', {length: 255}).notNull(),
		sentDate: timestamp('sent_date').notNull(),
		sentBy: varchar('sent_by', {length: 255}),
		expiresAt: timestamp('expires_at').notNull(),
		completed: boolean('completed').notNull(),
		completedAt: timestamp('completed_at'),
		responses: jsonb('responses').$type<
			Array<{
				questionId: string;
				answer: string | number | boolean;
			}>
		>()
	},
	(table) => ({
		tokenIdx: index('guardian_checklist_links_token_idx').on(table.token),
		residentIdIdx: index('guardian_checklist_links_resident_id_idx').on(
			table.residentId
		),
		sentByIdx: index('guardian_checklist_links_sent_by_idx').on(table.sentBy),
		completedIdx: index('guardian_checklist_links_completed_idx').on(
			table.completed
		)
	})
);

// Kiosk Pairing Tokens Table
export const kioskPairingTokens = pgTable(
	'kiosk_pairing_tokens',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		token: varchar('token', {length: 255}).notNull(),
		deviceId: varchar('device_id', {length: 255}).notNull(),
		location: varchar('location', {length: 255}).notNull(),
		deviceLabel: varchar('device_label', {length: 255}),
		status: varchar('status', {length: 50}).notNull(),
		issuedBy: varchar('issued_by', {length: 255}).notNull(),
		issuedAt: timestamp('issued_at').notNull(),
		expiresAt: timestamp('expires_at').notNull(),
		usedAt: timestamp('used_at')
	},
	(table) => ({
		tokenIdx: index('kiosk_pairing_tokens_token_idx').on(table.token),
		statusIdx: index('kiosk_pairing_tokens_status_idx').on(table.status)
	})
);

// Devices Table
export const devices = pgTable(
	'devices',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		deviceId: varchar('device_id', {length: 255}).notNull(),
		deviceName: varchar('device_name', {length: 255}).notNull(),
		location: varchar('location', {length: 255}).notNull(),
		isActive: boolean('is_active').notNull(),
		deviceType: varchar('device_type', {length: 50}),
		registeredBy: varchar('registered_by', {length: 255}).notNull(),
		registeredAt: timestamp('registered_at').notNull(),
		lastUsedAt: timestamp('last_used_at'),
		lastUsedBy: varchar('last_used_by', {length: 255}),
		metadata: jsonb('metadata').$type<{
			browser?: string;
			os?: string;
			screenResolution?: string;
			ipAddress?: string;
		}>(),
		notes: text('notes'),

		// Pairing credential: SHA-256 of the random secret held only in the
		// device's httpOnly `ee_device` cookie. Null = registered the old way
		// (by typed device ID) and not yet paired for code sign-in.
		secretHash: varchar('secret_hash', {length: 64}),
		pairedAt: timestamp('paired_at'),
		pairedBy: varchar('paired_by', {length: 255}),

		// Code sign-in lockout is per device (the code is the only input).
		failedCodeAttempts: integer('failed_code_attempts').notNull().default(0),
		lockedUntil: timestamp('locked_until')
	},
	(table) => ({
		secretHashUidx: uniqueIndex('devices_secret_hash_uidx').on(table.secretHash),
		deviceIdIdx: index('devices_device_id_idx').on(table.deviceId),
		locationIdx: index('devices_location_idx').on(table.location),
		isActiveIdx: index('devices_is_active_idx').on(table.isActive)
	})
);

// Users Table
export const users = pgTable(
	'users',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		clerkUserId: varchar('clerk_user_id', {length: 255}).notNull(),
		email: varchar('email', {length: 255}).notNull(),
		name: varchar('name', {length: 255}),
		lastLoginAt: timestamp('last_login_at'),
		lastLoginDeviceId: varchar('last_login_device_id', {length: 255}),
		lastLoginLocation: varchar('last_login_location', {length: 255}),
		createdAt: timestamp('created_at').notNull(),
		updatedAt: timestamp('updated_at'),
		resetToken: varchar('reset_token', {length: 255}),
		resetTokenExpiry: timestamp('reset_token_expiry')
	},
	(table) => ({
		clerkUserIdIdx: index('users_clerk_user_id_idx').on(table.clerkUserId),
		emailIdx: index('users_email_idx').on(table.email),
		resetTokenIdx: index('users_reset_token_idx').on(table.resetToken)
	})
);

// Locations Table
export const locations = pgTable(
	'locations',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		name: varchar('name', {length: 255}).notNull(),
		address: text('address'),
		phone: varchar('phone', {length: 50}),
		capacity: integer('capacity'),
		status: varchar('status', {length: 50}),
		createdBy: varchar('created_by', {length: 255}),
		createdAt: timestamp('created_at').defaultNow(),
		updatedAt: timestamp('updated_at')
	},
	(table) => ({
		nameIdx: index('locations_name_idx').on(table.name)
	})
);

export const locationLegacyNames = pgTable(
	'location_legacy_names',
	{
		locationId: uuid('location_id')
			.notNull()
			.references(() => locations.id, {onDelete: 'cascade'}),
		name: varchar('name', {length: 255}).notNull(),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(table) => ({
		locationIdx: index('location_legacy_names_location_id_idx').on(
			table.locationId
		),
		nameIdx: index('location_legacy_names_name_idx').on(table.name),
		locationNameUidx: uniqueIndex(
			'location_legacy_names_location_id_name_uidx'
		).on(table.locationId, table.name)
	})
);

// HR Files Table
export const hrFiles = pgTable(
	'hr_files',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		employeeId: uuid('employee_id')
			.notNull()
			.references(() => employees.id, {onDelete: 'cascade'}),
		fileName: varchar('file_name', {length: 255}).notNull(),
		fileStorageId: varchar('file_storage_id', {length: 500}).notNull(),
		fileSize: integer('file_size').notNull(),
		contentType: varchar('content_type', {length: 100}).notNull(),
		uploadedBy: varchar('uploaded_by', {length: 255}).notNull(),
		uploadedAt: timestamp('uploaded_at').notNull(),
		archivedAt: timestamp('archived_at'),
		archivedBy: varchar('archived_by', {length: 255})
	},
	(table) => ({
		employeeIdIdx: index('hr_files_employee_id_idx').on(table.employeeId)
	})
);

// HR File Logs Table
export const hrFileLogs = pgTable(
	'hr_file_logs',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		clerkUserId: varchar('clerk_user_id', {length: 255}),
		hrFileId: uuid('hr_file_id')
			.notNull()
			.references(() => hrFiles.id, {onDelete: 'cascade'}),
		employeeId: uuid('employee_id')
			.notNull()
			.references(() => employees.id, {onDelete: 'cascade'}),
		action: varchar('action', {length: 50}).notNull(),
		timestamp: timestamp('timestamp').notNull(),
		success: boolean('success').notNull(),
		errorMessage: text('error_message')
	},
	(table) => ({
		clerkUserIdIdx: index('hr_file_logs_clerk_user_id_idx').on(
			table.clerkUserId
		),
		hrFileIdIdx: index('hr_file_logs_hr_file_id_idx').on(table.hrFileId),
		employeeIdIdx: index('hr_file_logs_employee_id_idx').on(table.employeeId),
		timestampIdx: index('hr_file_logs_timestamp_idx').on(table.timestamp),
		actionIdx: index('hr_file_logs_action_idx').on(table.action)
	})
);

// Staff Documents (shown to state inspectors on site)
// Each document is filed under exactly one employee OR one location — see
// resolveStaffDocumentTarget in lib/staff-documents.ts. Removal archives the
// row instead of deleting it; the S3 object is kept with it.
export const staffDocuments = pgTable(
	'staff_documents',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		category: varchar('category', {length: 50}).notNull(),
		employeeId: uuid('employee_id').references(() => employees.id, {
			onDelete: 'cascade',
		}),
		location: varchar('location', {length: 255}),
		title: varchar('title', {length: 255}).notNull(),
		notes: text('notes'),
		fileStorageId: varchar('file_storage_id', {length: 500}).notNull(),
		fileName: varchar('file_name', {length: 255}).notNull(),
		fileSize: integer('file_size').notNull(),
		contentType: varchar('content_type', {length: 100}).notNull(),
		uploadedBy: varchar('uploaded_by', {length: 255}).notNull(),
		uploadedAt: timestamp('uploaded_at').notNull().defaultNow(),
		archivedAt: timestamp('archived_at'),
		archivedBy: varchar('archived_by', {length: 255})
	},
	(table) => ({
		employeeIdIdx: index('staff_documents_employee_id_idx').on(table.employeeId),
		locationIdx: index('staff_documents_location_idx').on(table.location),
		categoryIdx: index('staff_documents_category_idx').on(table.category),
		filedUnderOneCheck: check(
			'staff_documents_filed_under_one_check',
			sql`(${table.employeeId} IS NULL) <> (${table.location} IS NULL)`
		)
	})
);

// Staff Roster (Staff Directory)
// Who is officially on each home's staff list, as filed with the state.
// Deliberately separate from employees.locations: that column decides where
// someone can clock in and which residents they see, and floaters work homes
// they aren't rostered at. Nothing outside the Staff Directory reads this.
export const staffRosterEntries = pgTable(
	'staff_roster_entries',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		location: varchar('location', {length: 255}).notNull(),
		employeeId: uuid('employee_id')
			.notNull()
			.references(() => employees.id, {onDelete: 'cascade'}),
		title: varchar('title', {length: 255}),
		// No longer read or written: a person has one hire date
		// (employees.date_of_hire) across every home. Kept so old rows load.
		rosterHireDate: date('roster_hire_date'),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		createdBy: varchar('created_by', {length: 255}).notNull(),
		updatedAt: timestamp('updated_at'),
		updatedBy: varchar('updated_by', {length: 255})
	},
	(table) => ({
		locationIdx: index('staff_roster_entries_location_idx').on(table.location),
		employeeIdx: index('staff_roster_entries_employee_id_idx').on(table.employeeId),
		locationEmployeeUidx: uniqueIndex('staff_roster_entries_location_employee_uidx').on(
			table.location,
			table.employeeId
		)
	})
);

// Compliance Reminder Templates Table
export const complianceReminderTemplates = pgTable(
	'compliance_reminder_templates',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		name: varchar('name', {length: 255}).notNull(),
		type: varchar('type', {length: 50}).notNull(),
		subject: varchar('subject', {length: 500}).notNull(),
		body: text('body').notNull(),
		daysBeforeDue: integer('days_before_due').notNull(),
		active: boolean('active').notNull(),
		createdBy: uuid('created_by')
			.notNull()
			.references(() => users.id),
		createdAt: timestamp('created_at').notNull(),
		updatedAt: timestamp('updated_at')
	},
	(table) => ({
		typeIdx: index('compliance_reminder_templates_type_idx').on(table.type),
		activeIdx: index('compliance_reminder_templates_active_idx').on(
			table.active
		)
	})
);

// Employee Training Documentation Table
export const employeeTrainings = pgTable(
	'employee_trainings',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		employeeId: uuid('employee_id')
			.notNull()
			.references(() => employees.id, {onDelete: 'cascade'}),
		trainingName: varchar('training_name', {length: 255}).notNull(),
		trainingYear: integer('training_year').notNull(),
		completed: boolean('completed').notNull().default(false),
		completedDate: timestamp('completed_date'),
		certificateFileId: varchar('certificate_file_id', {length: 255}),
		notes: text('notes'),
		createdAt: timestamp('created_at').defaultNow(),
		createdBy: varchar('created_by', {length: 255}),
		updatedAt: timestamp('updated_at'),
		updatedBy: varchar('updated_by', {length: 255})
	},
	(table) => ({
		employeeIdIdx: index('employee_trainings_employee_id_idx').on(
			table.employeeId
		),
		yearIdx: index('employee_trainings_year_idx').on(table.trainingYear),
		completedIdx: index('employee_trainings_completed_idx').on(table.completed)
	})
);

// Enhanced Resident Log Activities Table (for checkboxes)
export const residentLogActivities = pgTable(
	'resident_log_activities',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		logId: uuid('log_id')
			.notNull()
			.references(() => residentLogs.id, {onDelete: 'cascade'}),
		activityType: varchar('activity_type', {length: 100}).notNull(), // 'took_meds', 'meal', 'bath', etc.
		completed: boolean('completed').notNull().default(false),
		notes: text('notes'),
		timestamp: timestamp('timestamp').defaultNow()
	},
	(table) => ({
		logIdIdx: index('resident_log_activities_log_id_idx').on(table.logId),
		activityTypeIdx: index('resident_log_activities_activity_type_idx').on(
			table.activityType
		)
	})
);

// Generic Resident Documents Table
export const residentDocuments = pgTable(
	'resident_documents',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		residentId: uuid('resident_id')
			.notNull()
			.references(() => residents.id, {onDelete: 'cascade'}),
		title: varchar('title', {length: 255}).notNull(),
		type: varchar('type', {length: 50}).notNull(), // 'medical', 'consent', 'assessment', 'other'
		fileStorageId: varchar('file_storage_id', {length: 500}).notNull(),
		fileName: varchar('file_name', {length: 255}).notNull(),
		fileSize: integer('file_size').notNull(),
		contentType: varchar('content_type', {length: 100}).notNull(),
		description: text('description'),
		uploadedBy: varchar('uploaded_by', {length: 255}).notNull(),
		uploadedAt: timestamp('uploaded_at').defaultNow()
	},
	(table) => ({
		residentIdIdx: index('resident_documents_resident_id_idx').on(
			table.residentId
		),
		typeIdx: index('resident_documents_type_idx').on(table.type)
	})
);

// Smoke Detector Checks (monthly)
export const smokeDetectorChecks = pgTable(
	'smoke_detector_checks',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		location: varchar('location', {length: 255}).notNull(),
		date: timestamp('date').notNull(),
		smokeStatus: varchar('smoke_status', {length: 50}).notNull(),
		coStatus: varchar('co_status', {length: 50}).notNull(),
		staffInitials: varchar('staff_initials', {length: 50}).notNull(),
		notes: text('notes'),
		createdBy: varchar('created_by', {length: 255}).notNull(),
		updatedBy: varchar('updated_by', {length: 255}),
		createdAt: timestamp('created_at').defaultNow(),
		updatedAt: timestamp('updated_at')
	},
	(table) => ({
		locationIdx: index('smoke_detector_checks_location_idx').on(table.location),
		dateIdx: index('smoke_detector_checks_date_idx').on(table.date)
	})
);

// Fire Drills (semiannual)
export const fireDrills = pgTable(
	'fire_drills',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		location: varchar('location', {length: 255}).notNull(),
		year: integer('year').notNull(),
		sequence: integer('sequence').notNull(), // 1 or 2 for 1st/2nd
		residentName: varchar('resident_name', {length: 255}).notNull(),
		date: timestamp('date').notNull(),
		time: varchar('time', {length: 50}).notNull(),
		staffName: varchar('staff_name', {length: 255}).notNull(),
		comment: text('comment'),
		createdBy: varchar('created_by', {length: 255}).notNull(),
		updatedBy: varchar('updated_by', {length: 255}),
		createdAt: timestamp('created_at').defaultNow(),
		updatedAt: timestamp('updated_at')
	},
	(table) => ({
		locationIdx: index('fire_drills_location_idx').on(table.location),
		yearIdx: index('fire_drills_year_idx').on(table.year),
		sequenceIdx: index('fire_drills_sequence_idx').on(table.sequence)
	})
);

// Life-safety reporting v2. These normalized tables intentionally coexist with
// smokeDetectorChecks and fireDrills so ambiguous legacy records remain intact.
export const lifeSafetyInspectionEntries = pgTable(
	'life_safety_inspection_entries',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		locationId: uuid('location_id')
			.notNull()
			.references(() => locations.id, {onDelete: 'restrict'}),
		houseNameSnapshot: varchar('house_name_snapshot', {
			length: 255
		}).notNull(),
		reportYear: integer('report_year').notNull(),
		reportMonth: integer('report_month').notNull(),
		equipmentType: varchar('equipment_type', {length: 32}).notNull(),
		inspectionDate: date('inspection_date', {mode: 'string'}).notNull(),
		staffInitials: varchar('staff_initials', {length: 50}).notNull(),
		outcome: varchar('outcome', {length: 20}).notNull(),
		notes: text('notes'),
		version: integer('version').notNull().default(1),
		voidedAt: timestamp('voided_at'),
		voidedBy: varchar('voided_by', {length: 255}),
		voidReason: text('void_reason'),
		createdBy: varchar('created_by', {length: 255}).notNull(),
		updatedBy: varchar('updated_by', {length: 255}),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at')
	},
	(table) => ({
		locationYearIdx: index(
			'life_safety_inspection_entries_location_year_idx'
		).on(table.locationId, table.reportYear),
		activeIdentityIdx: uniqueIndex(
			'life_safety_inspection_entries_active_identity_uidx'
		)
			.on(
				table.locationId,
				table.reportYear,
				table.reportMonth,
				table.equipmentType
			)
			.where(sql`${table.voidedAt} is null`),
		yearCheck: check(
			'life_safety_inspection_entries_year_check',
			sql`${table.reportYear} between 2020 and 2100`
		),
		monthCheck: check(
			'life_safety_inspection_entries_month_check',
			sql`${table.reportMonth} between 1 and 12`
		),
		equipmentCheck: check(
			'life_safety_inspection_entries_equipment_check',
			sql`${table.equipmentType} in ('smoke', 'carbon_monoxide', 'fire_extinguisher')`
		),
		dateIdentityCheck: check(
			'life_safety_inspection_entries_date_identity_check',
			sql`extract(year from ${table.inspectionDate}) = ${table.reportYear} and extract(month from ${table.inspectionDate}) = ${table.reportMonth}`
		),
		outcomeCheck: check(
			'life_safety_inspection_entries_outcome_check',
			sql`${table.outcome} in ('pass', 'fail')`
		),
		versionCheck: check(
			'life_safety_inspection_entries_version_check',
			sql`${table.version} >= 1`
		),
		snapshotCheck: check(
			'life_safety_inspection_entries_snapshot_check',
			sql`length(btrim(${table.houseNameSnapshot})) > 0 and length(btrim(${table.staffInitials})) > 0`
		),
		voidCheck: check(
			'life_safety_inspection_entries_void_check',
			sql`(${table.voidedAt} is null and ${table.voidedBy} is null and ${table.voidReason} is null) or (${table.voidedAt} is not null and ${table.voidedBy} is not null and coalesce(length(btrim(${table.voidReason})), 0) > 0)`
		)
	})
);

export const fireDrillReports = pgTable(
	'fire_drill_reports',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		locationId: uuid('location_id')
			.notNull()
			.references(() => locations.id, {onDelete: 'restrict'}),
		houseNameSnapshot: varchar('house_name_snapshot', {
			length: 255
		}).notNull(),
		reportYear: integer('report_year').notNull(),
		// 'scheduled' drills are the semiannual pair identified by sequence 1|2.
		// 'admission' drills are held within 3 days of a resident's placement and
		// are identified by the resident instead; sequence is null for them.
		// 'lower_level' drills cover residents living on the lower level
		// (basement): no sequence, no admission resident, any number per year.
		drillType: varchar('drill_type', {length: 20}).notNull().default('scheduled'),
		sequence: integer('sequence'),
		// SET NULL (not cascade): the drill report and its revision history must
		// outlive the resident. admission_resident_name_snapshot keeps the record
		// readable after the resident row is gone.
		admissionResidentId: uuid('admission_resident_id').references(
			() => residents.id,
			{onDelete: 'set null'}
		),
		admissionResidentNameSnapshot: varchar('admission_resident_name_snapshot', {
			length: 255
		}),
		drillDate: date('drill_date', {mode: 'string'}).notNull(),
		drillTime: time('drill_time', {precision: 0}).notNull(),
		staffNames: jsonb('staff_names').$type<string[]>().notNull(),
		version: integer('version').notNull().default(1),
		voidedAt: timestamp('voided_at'),
		voidedBy: varchar('voided_by', {length: 255}),
		voidReason: text('void_reason'),
		createdBy: varchar('created_by', {length: 255}).notNull(),
		updatedBy: varchar('updated_by', {length: 255}),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at')
	},
	(table) => ({
		locationYearIdx: index('fire_drill_reports_location_year_idx').on(
			table.locationId,
			table.reportYear
		),
		activeIdentityIdx: uniqueIndex('fire_drill_reports_active_identity_uidx')
			.on(table.locationId, table.reportYear, table.sequence)
			.where(sql`${table.voidedAt} is null and ${table.drillType} = 'scheduled'`),
		admissionResidentIdx: index('fire_drill_reports_admission_resident_idx')
			.on(table.admissionResidentId)
			.where(sql`${table.admissionResidentId} is not null`),
		yearCheck: check(
			'fire_drill_reports_year_check',
			sql`${table.reportYear} between 2020 and 2100`
		),
		sequenceCheck: check(
			'fire_drill_reports_sequence_check',
			sql`${table.sequence} is null or ${table.sequence} in (1, 2)`
		),
		drillTypeCheck: check(
			'fire_drill_reports_drill_type_check',
			sql`${table.drillType} in ('scheduled', 'admission', 'lower_level')`
		),
		drillTypeIdentityCheck: check(
			'fire_drill_reports_drill_type_identity_check',
			sql`(${table.drillType} = 'scheduled' and ${table.sequence} is not null and ${table.admissionResidentId} is null and ${table.admissionResidentNameSnapshot} is null) or (${table.drillType} = 'admission' and ${table.sequence} is null and coalesce(length(btrim(${table.admissionResidentNameSnapshot})), 0) > 0) or (${table.drillType} = 'lower_level' and ${table.sequence} is null and ${table.admissionResidentId} is null and ${table.admissionResidentNameSnapshot} is null)`
		),
		dateIdentityCheck: check(
			'fire_drill_reports_date_identity_check',
			sql`extract(year from ${table.drillDate}) = ${table.reportYear}`
		),
		staffNamesCheck: check(
			'fire_drill_reports_staff_names_check',
			sql`case when jsonb_typeof(${table.staffNames}) = 'array' then jsonb_array_length(${table.staffNames}) between 1 and 24 and not jsonb_path_exists(${table.staffNames}, '$[*] ? (@.type() != "string" || @ == "")') else false end`
		),
		versionCheck: check(
			'fire_drill_reports_version_check',
			sql`${table.version} >= 1`
		),
		snapshotCheck: check(
			'fire_drill_reports_snapshot_check',
			sql`length(btrim(${table.houseNameSnapshot})) > 0`
		),
		voidCheck: check(
			'fire_drill_reports_void_check',
			sql`(${table.voidedAt} is null and ${table.voidedBy} is null and ${table.voidReason} is null) or (${table.voidedAt} is not null and ${table.voidedBy} is not null and coalesce(length(btrim(${table.voidReason})), 0) > 0)`
		)
	})
);

export const fireDrillParticipants = pgTable(
	'fire_drill_participants',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		fireDrillReportId: uuid('fire_drill_report_id')
			.notNull()
			.references(() => fireDrillReports.id, {onDelete: 'cascade'}),
		// CASCADE, not SET NULL: sourceReferenceCheck below requires that a
		// 'roster' participant always has a non-null residentId. SET NULL would
		// try to null this column out from under a live roster row and fail that
		// check constraint, which blocks deleting any resident who has ever
		// participated (via roster) in a fire drill. Deleting the participation
		// record along with the resident avoids the conflict; resident_name_snapshot
		// still preserves the human-readable record of who attended.
		residentId: uuid('resident_id').references(() => residents.id, {
			onDelete: 'cascade'
		}),
		residentNameSnapshot: varchar('resident_name_snapshot', {
			length: 255
		}).notNull(),
		participantSource: varchar('participant_source', {length: 20}).notNull(),
		durationMinutes: integer('duration_minutes'),
		durationSeconds: integer('duration_seconds'),
		comment: text('comment'),
		position: integer('position').notNull(),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(table) => ({
		reportIdx: index('fire_drill_participants_report_idx').on(
			table.fireDrillReportId
		),
		positionIdx: uniqueIndex('fire_drill_participants_position_uidx').on(
			table.fireDrillReportId,
			table.position
		),
		residentIdx: uniqueIndex('fire_drill_participants_resident_uidx')
			.on(table.fireDrillReportId, table.residentId)
			.where(sql`${table.residentId} is not null`),
		sourceCheck: check(
			'fire_drill_participants_source_check',
			sql`${table.participantSource} in ('roster', 'manual', 'external')`
		),
		sourceReferenceCheck: check(
			'fire_drill_participants_source_reference_check',
			sql`(${table.participantSource} = 'roster' and ${table.residentId} is not null) or (${table.participantSource} in ('manual', 'external') and ${table.residentId} is null)`
		),
		durationCheck: check(
			'fire_drill_participants_duration_check',
			sql`(${table.durationMinutes} is not null and ${table.durationMinutes} between 0 and 2147483647 and ${table.durationSeconds} between 0 and 59) or (${table.durationMinutes} is null and ${table.durationSeconds} is null and coalesce(length(btrim(${table.comment})), 0) > 0)`
		),
		positionCheck: check(
			'fire_drill_participants_position_check',
			sql`${table.position} between 0 and 63`
		),
		snapshotCheck: check(
			'fire_drill_participants_snapshot_check',
			sql`length(btrim(${table.residentNameSnapshot})) > 0`
		)
	})
);

export const lifeSafetyReportRevisions = pgTable(
	'life_safety_report_revisions',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		inspectionEntryId: uuid('inspection_entry_id').references(
			() => lifeSafetyInspectionEntries.id,
			{onDelete: 'restrict'}
		),
		fireDrillReportId: uuid('fire_drill_report_id').references(
			() => fireDrillReports.id,
			{
				onDelete: 'restrict'
			}
		),
		entityType: varchar('entity_type', {length: 20}).notNull(),
		version: integer('version').notNull(),
		action: varchar('action', {length: 20}).notNull(),
		snapshot: jsonb('snapshot').$type<Record<string, unknown>>().notNull(),
		reason: text('reason'),
		actorId: varchar('actor_id', {length: 255}).notNull(),
		actorNameSnapshot: varchar('actor_name_snapshot', {length: 255}),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(table) => ({
		inspectionVersionIdx: uniqueIndex(
			'life_safety_report_revisions_inspection_version_uidx'
		)
			.on(table.inspectionEntryId, table.version)
			.where(sql`${table.inspectionEntryId} is not null`),
		drillVersionIdx: uniqueIndex(
			'life_safety_report_revisions_drill_version_uidx'
		)
			.on(table.fireDrillReportId, table.version)
			.where(sql`${table.fireDrillReportId} is not null`),
		entityCheck: check(
			'life_safety_report_revisions_entity_check',
			sql`(${table.entityType} = 'inspection' and ${table.inspectionEntryId} is not null and ${table.fireDrillReportId} is null) or (${table.entityType} = 'fire_drill' and ${table.fireDrillReportId} is not null and ${table.inspectionEntryId} is null)`
		),
		versionCheck: check(
			'life_safety_report_revisions_version_check',
			sql`${table.version} >= 1`
		),
		actionCheck: check(
			'life_safety_report_revisions_action_check',
			sql`${table.action} in ('create', 'correct', 'move', 'void')`
		),
		snapshotCheck: check(
			'life_safety_report_revisions_snapshot_check',
			sql`jsonb_typeof(${table.snapshot}) = 'object'`
		)
	})
);

// Daily water-temperature checks. One non-voided record exists per
// (locationId, operationalDate, shiftSlot); staff append-only add rechecks and
// actions, while supervisors/admins may append reasoned corrections/voids that
// are captured in waterTemperatureCheckRevisions. Kitchen/bath readings are
// stored as integer tenths-of-a-degree Fahrenheit (e.g. 1180 = 118.0F) to avoid
// binary-floating-point comparisons; see lib/water-temperature.ts.
export const waterTemperatureChecks = pgTable(
	'water_temperature_checks',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		locationId: uuid('location_id')
			.notNull()
			.references(() => locations.id, {onDelete: 'restrict'}),
		houseNameSnapshot: varchar('house_name_snapshot', {
			length: 255
		}).notNull(),
		operationalDate: date('operational_date', {mode: 'string'}).notNull(),
		shiftSlot: integer('shift_slot').notNull(),
		shiftId: uuid('shift_id').references(() => shifts.id, {
			onDelete: 'set null'
		}),
		kitchenTempTenths: integer('kitchen_temp_tenths').notNull(),
		bathTempTenths: integer('bath_temp_tenths').notNull(),
		staffId: varchar('staff_id', {length: 255}).notNull(),
		staffNameSnapshot: varchar('staff_name_snapshot', {
			length: 255
		}).notNull(),
		staffInitialsSnapshot: varchar('staff_initials_snapshot', {
			length: 10
		}).notNull(),
		observedAt: timestamp('observed_at').notNull(),
		comments: text('comments'),
		action: text('action'),
		state: varchar('state', {length: 30}).notNull(),
		version: integer('version').notNull().default(1),
		voidedAt: timestamp('voided_at'),
		voidedBy: varchar('voided_by', {length: 255}),
		voidReason: text('void_reason'),
		createdBy: varchar('created_by', {length: 255}).notNull(),
		updatedBy: varchar('updated_by', {length: 255}),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at')
	},
	(table) => ({
		locationDateIdx: index('water_temperature_checks_location_date_idx').on(
			table.locationId,
			table.operationalDate
		),
		shiftIdIdx: index('water_temperature_checks_shift_id_idx').on(
			table.shiftId
		),
		activeIdentityIdx: uniqueIndex(
			'water_temperature_checks_active_identity_uidx'
		)
			.on(table.locationId, table.operationalDate, table.shiftSlot)
			.where(sql`${table.voidedAt} is null`),
		shiftSlotCheck: check(
			'water_temperature_checks_shift_slot_check',
			sql`${table.shiftSlot} in (1, 2, 3)`
		),
		kitchenTempCheck: check(
			'water_temperature_checks_kitchen_temp_check',
			sql`${table.kitchenTempTenths} between 0 and 2500`
		),
		bathTempCheck: check(
			'water_temperature_checks_bath_temp_check',
			sql`${table.bathTempTenths} between 0 and 2500`
		),
		stateCheck: check(
			'water_temperature_checks_state_check',
			sql`${table.state} in ('complete', 'complete_with_attention', 'action_required', 'recheck_required')`
		),
		versionCheck: check(
			'water_temperature_checks_version_check',
			sql`${table.version} >= 1`
		),
		snapshotCheck: check(
			'water_temperature_checks_snapshot_check',
			sql`length(btrim(${table.houseNameSnapshot})) > 0 and length(btrim(${table.staffNameSnapshot})) > 0 and length(btrim(${table.staffInitialsSnapshot})) > 0 and length(btrim(${table.staffId})) > 0`
		),
		// Only `recheck_required` requires non-blank action text: that state is
		// only reachable via the 'action' mutation, which sets action text
		// before advancing state. `action_required` is the state a fresh
		// above-115F observation lands in *before* any action is documented
		// (see lib/water-temperature.ts's deriveWaterTemperatureState and
		// drizzle/0012_fix_water_temperature_action_required_check.sql, which
		// corrects this constraint from the original 0011 migration).
		actionRequiredCheck: check(
			'water_temperature_checks_action_required_check',
			sql`${table.state} <> 'recheck_required' or (${table.action} is not null and length(btrim(${table.action})) > 0)`
		),
		voidCheck: check(
			'water_temperature_checks_void_check',
			sql`(${table.voidedAt} is null and ${table.voidedBy} is null and ${table.voidReason} is null) or (${table.voidedAt} is not null and ${table.voidedBy} is not null and coalesce(length(btrim(${table.voidReason})), 0) > 0)`
		)
	})
);

// Append-only recheck facts for a fixture that started above the safe range.
// Rows are never updated or deleted; a mistyped/incorrect recheck is
// superseded (supersededAt/By/Reason) so state derivation can ignore it while
// the original fact remains in history.
export const waterTemperatureRechecks = pgTable(
	'water_temperature_rechecks',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		checkId: uuid('check_id')
			.notNull()
			.references(() => waterTemperatureChecks.id, {onDelete: 'restrict'}),
		fixture: varchar('fixture', {length: 20}).notNull(),
		tempTenths: integer('temp_tenths').notNull(),
		staffId: varchar('staff_id', {length: 255}).notNull(),
		staffNameSnapshot: varchar('staff_name_snapshot', {
			length: 255
		}).notNull(),
		staffInitialsSnapshot: varchar('staff_initials_snapshot', {
			length: 10
		}).notNull(),
		measuredAt: timestamp('measured_at').notNull(),
		sequence: integer('sequence').notNull(),
		supersededAt: timestamp('superseded_at'),
		supersededBy: varchar('superseded_by', {length: 255}),
		supersededReason: text('superseded_reason'),
		voidedAt: timestamp('voided_at'),
		voidedBy: varchar('voided_by', {length: 255}),
		voidReason: text('void_reason'),
		createdBy: varchar('created_by', {length: 255}).notNull(),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(table) => ({
		checkIdIdx: index('water_temperature_rechecks_check_id_idx').on(
			table.checkId
		),
		checkFixtureSequenceIdx: uniqueIndex(
			'water_temperature_rechecks_check_fixture_sequence_uidx'
		).on(table.checkId, table.fixture, table.sequence),
		fixtureCheck: check(
			'water_temperature_rechecks_fixture_check',
			sql`${table.fixture} in ('kitchen', 'bath_shower')`
		),
		tempCheck: check(
			'water_temperature_rechecks_temp_check',
			sql`${table.tempTenths} between 0 and 2500`
		),
		sequenceCheck: check(
			'water_temperature_rechecks_sequence_check',
			sql`${table.sequence} >= 1`
		),
		snapshotCheck: check(
			'water_temperature_rechecks_snapshot_check',
			sql`length(btrim(${table.staffNameSnapshot})) > 0 and length(btrim(${table.staffInitialsSnapshot})) > 0 and length(btrim(${table.staffId})) > 0`
		),
		supersededCheck: check(
			'water_temperature_rechecks_superseded_check',
			sql`(${table.supersededAt} is null and ${table.supersededBy} is null and ${table.supersededReason} is null) or (${table.supersededAt} is not null and ${table.supersededBy} is not null and coalesce(length(btrim(${table.supersededReason})), 0) > 0)`
		),
		voidCheck: check(
			'water_temperature_rechecks_void_check',
			sql`(${table.voidedAt} is null and ${table.voidedBy} is null and ${table.voidReason} is null) or (${table.voidedAt} is not null and ${table.voidedBy} is not null and coalesce(length(btrim(${table.voidReason})), 0) > 0)`
		)
	})
);

// Aggregate before/after audit trail for a water-temperature check, covering
// create/correct/action/recheck/supersede/void. Snapshots are plain JSON
// captures of the check (and, where relevant, its rechecks) at the time of
// the action; they are never mutated after insert.
export const waterTemperatureCheckRevisions = pgTable(
	'water_temperature_check_revisions',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		checkId: uuid('check_id')
			.notNull()
			.references(() => waterTemperatureChecks.id, {onDelete: 'restrict'}),
		version: integer('version').notNull(),
		action: varchar('action', {length: 20}).notNull(),
		beforeSnapshot: jsonb('before_snapshot').$type<Record<
			string,
			unknown
		> | null>(),
		afterSnapshot: jsonb('after_snapshot')
			.$type<Record<string, unknown>>()
			.notNull(),
		reason: text('reason'),
		actorId: varchar('actor_id', {length: 255}).notNull(),
		actorNameSnapshot: varchar('actor_name_snapshot', {length: 255}),
		createdAt: timestamp('created_at').notNull().defaultNow()
	},
	(table) => ({
		checkIdIdx: index('water_temperature_check_revisions_check_id_idx').on(
			table.checkId
		),
		checkVersionIdx: uniqueIndex(
			'water_temperature_check_revisions_check_version_uidx'
		).on(table.checkId, table.version),
		actionCheck: check(
			'water_temperature_check_revisions_action_check',
			sql`${table.action} in ('create', 'correct', 'action', 'recheck', 'supersede', 'void')`
		),
		versionCheck: check(
			'water_temperature_check_revisions_version_check',
			sql`${table.version} >= 1`
		),
		afterSnapshotCheck: check(
			'water_temperature_check_revisions_after_snapshot_check',
			sql`jsonb_typeof(${table.afterSnapshot}) = 'object'`
		),
		beforeSnapshotCheck: check(
			'water_temperature_check_revisions_before_snapshot_check',
			sql`${table.beforeSnapshot} is null or jsonb_typeof(${table.beforeSnapshot}) = 'object'`
		)
	})
);

// Inspector Access Table
// One-time-password grants that let a state inspector view a location's
// compliance data through a read-only dashboard, without a Clerk account.
export const inspectorAccess = pgTable(
	'inspector_access',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		locationId: uuid('location_id').references(() => locations.id, {
			onDelete: 'set null'
		}),
		location: varchar('location', {length: 255}).notNull(),
		label: varchar('label', {length: 255}), // e.g. inspector name / purpose
		otpHash: varchar('otp_hash', {length: 255}).notNull(),
		expiresAt: timestamp('expires_at').notNull(),
		createdBy: varchar('created_by', {length: 255}).notNull(),
		createdByName: varchar('created_by_name', {length: 255}),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		revokedAt: timestamp('revoked_at'),
		revokedBy: varchar('revoked_by', {length: 255}),
		lastAccessedAt: timestamp('last_accessed_at')
	},
	(table) => ({
		otpHashIdx: index('inspector_access_otp_hash_idx').on(table.otpHash),
		locationIdIdx: index('inspector_access_location_id_idx').on(
			table.locationId
		),
		locationIdx: index('inspector_access_location_idx').on(table.location),
		expiresAtIdx: index('inspector_access_expires_at_idx').on(table.expiresAt)
	})
);

// Incident Reports Table
export const incidentReports = pgTable(
	'incident_reports',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		residentId: uuid('resident_id')
			.notNull()
			.references(() => residents.id, {onDelete: 'cascade'}),
		reportedBy: varchar('reported_by', {length: 255}).notNull(), // Clerk User ID
		reportedByName: varchar('reported_by_name', {length: 255}),
		incidentDate: timestamp('incident_date').notNull(),
		incidentType: varchar('incident_type', {length: 100}).notNull(), // 'medical', 'behavioral', 'safety', 'other'
		severity: varchar('severity', {length: 50}).notNull(), // 'low', 'medium', 'high', 'critical'
		location: varchar('location', {length: 255}).notNull(),
		description: text('description').notNull(),
		actionTaken: text('action_taken'),
		witnessNames: text('witness_names'),
		followUpRequired: boolean('follow_up_required').default(false),
		followUpNotes: text('follow_up_notes'),
		attachments: jsonb('attachments').$type<string[]>(), // Array of file IDs
		createdAt: timestamp('created_at').defaultNow(),
		updatedAt: timestamp('updated_at')
	},
	(table) => ({
		residentIdIdx: index('incident_reports_resident_id_idx').on(
			table.residentId
		),
		reportedByIdx: index('incident_reports_reported_by_idx').on(
			table.reportedBy
		),
		incidentDateIdx: index('incident_reports_incident_date_idx').on(
			table.incidentDate
		),
		severityIdx: index('incident_reports_severity_idx').on(table.severity)
	})
);

// ============================
// RELATIONS (Drizzle ORM)
// ============================

// Carbohydrate Log Table
//
// Per-meal carb intake for residents with `residents.carbTrackingEnabled`.
// Keyed by operational date + meal slot (breakfast/lunch/dinner are one per
// day; snacks may repeat). Staff identity is snapshotted at write time so
// the printed sheet stays stable when an employee record later changes.
// This is the first hand-built instance of what will become admin-defined
// custom log templates; the columns mirror the planned `custom_log_entries`
// shape so rows can be migrated with a single INSERT ... SELECT.
export const carbLogs = pgTable(
	'carb_logs',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		residentId: uuid('resident_id')
			.notNull()
			.references(() => residents.id, {onDelete: 'cascade'}),
		location: varchar('location', {length: 255}).notNull(),
		operationalDate: date('operational_date', {mode: 'string'}).notNull(),
		mealSlot: varchar('meal_slot', {length: 20}).notNull(),
		carbsGrams: integer('carbs_grams').notNull(),
		foodDescription: text('food_description'),
		notes: text('notes'),
		shiftId: uuid('shift_id').references(() => shifts.id, {
			onDelete: 'set null'
		}),
		staffId: varchar('staff_id', {length: 255}).notNull(),
		staffNameSnapshot: varchar('staff_name_snapshot', {
			length: 255
		}).notNull(),
		loggedAt: timestamp('logged_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at'),
		updatedBy: varchar('updated_by', {length: 255})
	},
	(table) => ({
		residentDateIdx: index('carb_logs_resident_date_idx').on(
			table.residentId,
			table.operationalDate
		),
		locationDateIdx: index('carb_logs_location_date_idx').on(
			table.location,
			table.operationalDate
		),
		// One breakfast/lunch/dinner per resident per day; snacks repeat.
		mainMealIdentityIdx: uniqueIndex('carb_logs_main_meal_identity_uidx')
			.on(table.residentId, table.operationalDate, table.mealSlot)
			.where(sql`${table.mealSlot} <> 'snack'`),
		mealSlotCheck: check(
			'carb_logs_meal_slot_check',
			sql`${table.mealSlot} in ('breakfast', 'lunch', 'dinner', 'snack')`
		),
		carbsGramsCheck: check(
			'carb_logs_carbs_grams_check',
			sql`${table.carbsGrams} between 0 and 1000`
		)
	})
);

// Blood Glucose Log Table
//
// One row per blood sugar check for residents with
// `residents.glucoseTrackingEnabled`. The reading is kept as entered
// (value + unit) and as canonical mg/dL; `status` is classified at write time
// against the resident's critical limits, which are snapshotted on the row so the
// record keeps meaning the same thing if the limits change later. Rows are
// never deleted; every edit writes the previous values to
// bloodGlucoseLogRevisions first.
export const bloodGlucoseLogs = pgTable(
	'blood_glucose_logs',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		residentId: uuid('resident_id')
			.notNull()
			.references(() => residents.id, {onDelete: 'cascade'}),
		location: varchar('location', {length: 255}).notNull(),
		operationalDate: date('operational_date', {mode: 'string'}).notNull(),
		checkedAt: timestamp('checked_at').notNull(),
		checkType: varchar('check_type', {length: 30}).notNull(),
		method: varchar('method', {length: 20}).notNull().default('fingerstick'),
		refused: boolean('refused').notNull().default(false),
		refusalReason: text('refusal_reason'),
		readingValue: numeric('reading_value', {
			precision: 5,
			scale: 1,
			mode: 'number'
		}),
		readingUnit: varchar('reading_unit', {length: 10})
			.notNull()
			.default('mg_dl'),
		readingMgDl: integer('reading_mg_dl'),
		status: varchar('status', {length: 20}).notNull(),
		criticalLowMgDl: integer('critical_low_mg_dl').notNull(),
		criticalHighMgDl: integer('critical_high_mg_dl').notNull(),
		symptoms: jsonb('symptoms').$type<string[]>().notNull().default([]),
		actionsTaken: jsonb('actions_taken')
			.$type<string[]>()
			.notNull()
			.default([]),
		notifiedWho: varchar('notified_who', {length: 255}),
		insulinGiven: boolean('insulin_given').notNull().default(false),
		insulinType: varchar('insulin_type', {length: 100}),
		insulinUnits: numeric('insulin_units', {
			precision: 5,
			scale: 1,
			mode: 'number'
		}),
		// Set on an out-of-range reading; cleared state is derived from a
		// child row whose recheckOfId points here.
		recheckDueAt: timestamp('recheck_due_at'),
		recheckOfId: uuid('recheck_of_id').references(
			(): AnyPgColumn => bloodGlucoseLogs.id,
			{onDelete: 'set null'}
		),
		notes: text('notes'),
		shiftId: uuid('shift_id').references(() => shifts.id, {
			onDelete: 'set null'
		}),
		staffId: varchar('staff_id', {length: 255}).notNull(),
		staffNameSnapshot: varchar('staff_name_snapshot', {
			length: 255
		}).notNull(),
		loggedAt: timestamp('logged_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at'),
		updatedBy: varchar('updated_by', {length: 255}),
		reviewedAt: timestamp('reviewed_at'),
		reviewedBy: varchar('reviewed_by', {length: 255}),
		reviewedByName: varchar('reviewed_by_name', {length: 255}),
		reviewComment: text('review_comment')
	},
	(table) => ({
		residentDateIdx: index('blood_glucose_logs_resident_date_idx').on(
			table.residentId,
			table.operationalDate
		),
		locationDateIdx: index('blood_glucose_logs_location_date_idx').on(
			table.location,
			table.operationalDate
		),
		// One recheck per out-of-range reading; a recheck that is itself out
		// of range gets its own recheck.
		recheckOfIdx: uniqueIndex('blood_glucose_logs_recheck_of_uidx')
			.on(table.recheckOfId)
			.where(sql`${table.recheckOfId} is not null`),
		checkTypeCheck: check(
			'blood_glucose_logs_check_type_check',
			sql`${table.checkType} in ('fasting', 'before_breakfast', 'before_lunch', 'before_dinner', 'bedtime', 'after_meal', 'prn', 'recheck')`
		),
		methodCheck: check(
			'blood_glucose_logs_method_check',
			sql`${table.method} in ('fingerstick', 'cgm', 'lab')`
		),
		unitCheck: check(
			'blood_glucose_logs_unit_check',
			sql`${table.readingUnit} in ('mg_dl', 'mmol_l')`
		),
		statusCheck: check(
			'blood_glucose_logs_status_check',
			sql`${table.status} in ('critical_low', 'in_range', 'critical_high', 'refused')`
		),
		// A refused check has no reading; any other check must have one.
		readingPresenceCheck: check(
			'blood_glucose_logs_reading_presence_check',
			sql`(${table.refused} and ${table.readingMgDl} is null and ${table.status} = 'refused') or (not ${table.refused} and ${table.readingMgDl} is not null and ${table.status} <> 'refused')`
		)
	})
);

// Previous values of a blood glucose log row, written before every edit.
export const bloodGlucoseLogRevisions = pgTable(
	'blood_glucose_log_revisions',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		logId: uuid('log_id')
			.notNull()
			.references(() => bloodGlucoseLogs.id, {onDelete: 'cascade'}),
		previous: jsonb('previous').$type<Record<string, unknown>>().notNull(),
		reason: text('reason').notNull(),
		revisedBy: varchar('revised_by', {length: 255}).notNull(),
		revisedByName: varchar('revised_by_name', {length: 255}).notNull(),
		revisedAt: timestamp('revised_at').notNull().defaultNow()
	},
	(table) => ({
		logIdx: index('blood_glucose_log_revisions_log_idx').on(
			table.logId,
			table.revisedAt
		)
	})
);

// Tasks Table
//
// One-off, non-routine work for a home: an appointment to book, a refill to
// chase, a document to renew. Routine daily duties live in the care logs, not
// here. A task belongs to the home (anyone on shift can do it) unless
// `assignedStaffId` tags one named person. `visibility` decides who else can
// see it; supervisors of the home and admins always can.
//
// `kind` is validated against TASK_KINDS in lib/tasks.ts and deliberately has
// no CHECK constraint, so a new kind is a code change with no migration.
// Rows are never deleted: done and cancelled tasks stay as the record.
export const tasks = pgTable(
	'tasks',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		kind: varchar('kind', {length: 40}).notNull(),
		title: varchar('title', {length: 200}).notNull(),
		description: text('description'),
		location: varchar('location', {length: 255}).notNull(),
		residentId: uuid('resident_id').references(() => residents.id, {
			onDelete: 'cascade'
		}),
		// Clerk user id of the named person, when the task is tagged to one.
		assignedStaffId: varchar('assigned_staff_id', {length: 255}),
		assignedNameSnapshot: varchar('assigned_name_snapshot', {length: 255}),
		visibility: varchar('visibility', {length: 20}).notNull().default('home'),
		// Operational date the task is due; overdue from the day after.
		dueDate: date('due_date', {mode: 'string'}).notNull(),
		// Optional "HH:MM", display only (e.g. an appointment time).
		dueTime: varchar('due_time', {length: 5}),
		status: varchar('status', {length: 20}).notNull().default('open'),
		createdBy: varchar('created_by', {length: 255}).notNull(),
		createdByNameSnapshot: varchar('created_by_name_snapshot', {
			length: 255
		}).notNull(),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at'),
		updatedBy: varchar('updated_by', {length: 255}),
		completedAt: timestamp('completed_at'),
		completedBy: varchar('completed_by', {length: 255}),
		completedByNameSnapshot: varchar('completed_by_name_snapshot', {
			length: 255
		}),
		completionNote: text('completion_note'),
		cancelledAt: timestamp('cancelled_at'),
		cancelledBy: varchar('cancelled_by', {length: 255}),
		cancelledByNameSnapshot: varchar('cancelled_by_name_snapshot', {
			length: 255
		})
	},
	(table) => ({
		locationStatusDueIdx: index('tasks_location_status_due_idx').on(
			table.location,
			table.status,
			table.dueDate
		),
		assigneeStatusIdx: index('tasks_assignee_status_idx').on(
			table.assignedStaffId,
			table.status
		),
		residentIdx: index('tasks_resident_idx').on(table.residentId),
		visibilityCheck: check(
			'tasks_visibility_check',
			sql`${table.visibility} in ('home', 'assignee', 'supervisors')`
		),
		statusCheck: check(
			'tasks_status_check',
			sql`${table.status} in ('open', 'done', 'cancelled')`
		),
		// "Only the named person" needs a named person.
		assigneeVisibilityCheck: check(
			'tasks_assignee_visibility_check',
			sql`${table.visibility} <> 'assignee' or ${table.assignedStaffId} is not null`
		)
	})
);

// Resident Appointments Table
//
// Replaces the paper appointment calendar: every outside appointment a
// resident has (doctor, dentist, podiatry...) with its place, address and
// purpose, kept as a year-long record. An appointment that does not happen as
// planned is never erased. It is marked rescheduled / postponed / cancelled /
// missed with a reason, and a reschedule creates a NEW row that points back
// at the old one through `rescheduledFromId`, so the chain stays readable.
//
// `type` and `transport` are validated in lib/appointments.ts and
// deliberately have no CHECK constraint, so the lists can grow without a
// migration. Rows are never deleted.
export const residentAppointments = pgTable(
	'resident_appointments',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		residentId: uuid('resident_id')
			.notNull()
			.references(() => residents.id, {onDelete: 'cascade'}),
		// Copied from the resident when created, for location scoping.
		location: varchar('location', {length: 255}).notNull(),
		appointmentDate: date('appointment_date', {mode: 'string'}).notNull(),
		// "HH:MM"
		appointmentTime: varchar('appointment_time', {length: 5}).notNull(),
		type: varchar('type', {length: 40}).notNull(),
		purpose: text('purpose').notNull(),
		placeName: varchar('place_name', {length: 255}).notNull(),
		address: text('address').notNull(),
		phone: varchar('phone', {length: 40}),
		// Clerk user id of the staff member taking the resident, once known.
		escortStaffId: varchar('escort_staff_id', {length: 255}),
		escortNameSnapshot: varchar('escort_name_snapshot', {length: 255}),
		transport: varchar('transport', {length: 40}),
		notes: text('notes'),
		status: varchar('status', {length: 20}).notNull().default('scheduled'),
		// Why it did not happen as planned (required for every status but
		// scheduled and attended), and who called it off.
		statusReason: text('status_reason'),
		calledOffBy: varchar('called_off_by', {length: 20}),
		// Short note after an attended visit; the paper after-visit summary
		// stays on file.
		outcomeNote: text('outcome_note'),
		statusChangedAt: timestamp('status_changed_at'),
		statusChangedBy: varchar('status_changed_by', {length: 255}),
		statusChangedByNameSnapshot: varchar('status_changed_by_name_snapshot', {
			length: 255
		}),
		rescheduledFromId: uuid('rescheduled_from_id').references(
			(): AnyPgColumn => residentAppointments.id
		),
		// "Find a new date" task raised when an appointment is postponed.
		followUpTaskId: uuid('follow_up_task_id').references(() => tasks.id),
		createdBy: varchar('created_by', {length: 255}).notNull(),
		createdByNameSnapshot: varchar('created_by_name_snapshot', {
			length: 255
		}).notNull(),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at'),
		updatedBy: varchar('updated_by', {length: 255})
	},
	(table) => ({
		locationDateIdx: index('resident_appointments_location_date_idx').on(
			table.location,
			table.appointmentDate
		),
		residentDateIdx: index('resident_appointments_resident_date_idx').on(
			table.residentId,
			table.appointmentDate
		),
		statusCheck: check(
			'resident_appointments_status_check',
			sql`${table.status} in ('scheduled', 'attended', 'rescheduled', 'postponed', 'cancelled', 'missed')`
		),
		calledOffByCheck: check(
			'resident_appointments_called_off_by_check',
			sql`${table.calledOffBy} is null or ${table.calledOffBy} in ('provider', 'home', 'resident', 'family', 'other')`
		)
	})
);

// Weekly recreation activities. Every home does at least one a week; staff
// record what they did, where, and who went. Belongs to the home, not to one
// resident, so it is neither a task nor an appointment. Rules live in
// lib/home-activities.ts. Rows are never deleted: a mistake becomes `void`.
// Ideas for a week's recreation activity, posted for the homes to pick from.
// A suggestion never meets a week and never names a day: each home picks its
// own. Removed ones are kept, with who removed them.
export const recreationSuggestions = pgTable(
	'recreation_suggestions',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		// The Sunday the week starts on.
		weekStart: date('week_start', {mode: 'string'}).notNull(),
		// Same list as home_activities.type.
		type: varchar('type', {length: 40}).notNull(),
		typeOther: varchar('type_other', {length: 80}),
		place: varchar('place', {length: 255}),
		note: text('note'),
		// Location NAMES it is for; null means every home.
		locations: jsonb('locations').$type<string[]>(),
		createdBy: varchar('created_by', {length: 255}).notNull(),
		createdByNameSnapshot: varchar('created_by_name_snapshot', {
			length: 255
		}).notNull(),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at'),
		updatedBy: varchar('updated_by', {length: 255}),
		removedAt: timestamp('removed_at'),
		removedBy: varchar('removed_by', {length: 255})
	},
	(table) => ({
		weekIdx: index('recreation_suggestions_week_idx').on(table.weekStart)
	})
);

export const homeActivities = pgTable(
	'home_activities',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		// Location NAME, as stored on residents and care logs.
		location: varchar('location', {length: 255}).notNull(),
		activityDate: date('activity_date', {mode: 'string'}).notNull(),
		// Key from ACTIVITY_TYPES. No CHECK, so the list grows without migrations.
		type: varchar('type', {length: 40}).notNull(),
		// What it was, when type is `other`.
		typeOther: varchar('type_other', {length: 80}),
		place: varchar('place', {length: 255}).notNull(),
		note: text('note'),
		status: varchar('status', {length: 20}).notNull(),
		// The suggestion this home picked, if it was one. Its details are copied
		// here, so changing the suggestion later does not rewrite this row.
		suggestionId: uuid('suggestion_id').references(() => recreationSuggestions.id, {
			onDelete: 'set null'
		}),
		// Optional: why a plan did not happen, or what was entered by mistake.
		statusReason: text('status_reason'),
		// Set when a plan is answered or an entry is voided; null on an activity
		// logged straight away, where createdAt/createdBy say the same thing.
		statusChangedAt: timestamp('status_changed_at'),
		statusChangedBy: varchar('status_changed_by', {length: 255}),
		statusChangedByNameSnapshot: varchar('status_changed_by_name_snapshot', {
			length: 255
		}),
		createdBy: varchar('created_by', {length: 255}).notNull(),
		createdByNameSnapshot: varchar('created_by_name_snapshot', {
			length: 255
		}).notNull(),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at'),
		updatedBy: varchar('updated_by', {length: 255})
	},
	(table) => ({
		locationDateIdx: index('home_activities_location_date_idx').on(
			table.location,
			table.activityDate
		),
		statusCheck: check(
			'home_activities_status_check',
			sql`${table.status} in ('planned', 'done', 'not_done', 'void')`
		)
	})
);

// Who went. Residents who did not go are stored too (tookPart = false), so a
// resident's history can tell "stayed behind" from "was not living here yet".
export const homeActivityResidents = pgTable(
	'home_activity_residents',
	{
		activityId: uuid('activity_id')
			.notNull()
			.references(() => homeActivities.id, {onDelete: 'cascade'}),
		residentId: uuid('resident_id')
			.notNull()
			.references(() => residents.id, {onDelete: 'cascade'}),
		residentNameSnapshot: varchar('resident_name_snapshot', {
			length: 255
		}).notNull(),
		tookPart: boolean('took_part').notNull()
	},
	(table) => ({
		pk: primaryKey({columns: [table.activityId, table.residentId]}),
		residentIdx: index('home_activity_residents_resident_idx').on(table.residentId)
	})
);

// Why a home did no recreation activity in a week. One row per home and week,
// written only when somebody gives a reason; a missed week with no row is
// still missed. Kept but no longer shown if a late activity then meets the week.
export const homeActivityWeekNotes = pgTable(
	'home_activity_week_notes',
	{
		location: varchar('location', {length: 255}).notNull(),
		// The Sunday the week starts on.
		weekStart: date('week_start', {mode: 'string'}).notNull(),
		// Key from WEEK_REASONS.
		reason: varchar('reason', {length: 40}).notNull(),
		note: text('note'),
		recordedBy: varchar('recorded_by', {length: 255}).notNull(),
		recordedByNameSnapshot: varchar('recorded_by_name_snapshot', {
			length: 255
		}).notNull(),
		recordedAt: timestamp('recorded_at').notNull().defaultNow()
	},
	(table) => ({
		pk: primaryKey({columns: [table.location, table.weekStart]})
	})
);

export const residentsRelations = relations(residents, ({many}) => ({
	logs: many(residentLogs),
	ispFiles: many(ispFiles),
	isp: many(isp),
	fireEvac: many(fireEvac),
	guardianChecklistLinks: many(guardianChecklistLinks),
	ispAccessLogs: many(ispAccessLogs),
	ispAcknowledgments: many(ispAcknowledgments),
	incidentReports: many(incidentReports),
	documents: many(residentDocuments),
	fireDrillParticipants: many(fireDrillParticipants),
	admissionFireDrills: many(fireDrillReports),
	carbLogs: many(carbLogs),
	bloodGlucoseLogs: many(bloodGlucoseLogs)
}));

export const bloodGlucoseLogsRelations = relations(
	bloodGlucoseLogs,
	({one, many}) => ({
		resident: one(residents, {
			fields: [bloodGlucoseLogs.residentId],
			references: [residents.id]
		}),
		shift: one(shifts, {
			fields: [bloodGlucoseLogs.shiftId],
			references: [shifts.id]
		}),
		revisions: many(bloodGlucoseLogRevisions)
	})
);

export const bloodGlucoseLogRevisionsRelations = relations(
	bloodGlucoseLogRevisions,
	({one}) => ({
		log: one(bloodGlucoseLogs, {
			fields: [bloodGlucoseLogRevisions.logId],
			references: [bloodGlucoseLogs.id]
		})
	})
);

export const carbLogsRelations = relations(carbLogs, ({one}) => ({
	resident: one(residents, {
		fields: [carbLogs.residentId],
		references: [residents.id]
	}),
	shift: one(shifts, {
		fields: [carbLogs.shiftId],
		references: [shifts.id]
	})
}));

export const locationsRelations = relations(locations, ({many}) => ({
	lifeSafetyInspectionEntries: many(lifeSafetyInspectionEntries),
	fireDrillReports: many(fireDrillReports),
	waterTemperatureChecks: many(waterTemperatureChecks),
	shifts: many(shifts)
}));

export const lifeSafetyInspectionEntriesRelations = relations(
	lifeSafetyInspectionEntries,
	({one, many}) => ({
		location: one(locations, {
			fields: [lifeSafetyInspectionEntries.locationId],
			references: [locations.id]
		}),
		revisions: many(lifeSafetyReportRevisions, {
			relationName: 'inspectionRevisions'
		})
	})
);

export const fireDrillReportsRelations = relations(
	fireDrillReports,
	({one, many}) => ({
		location: one(locations, {
			fields: [fireDrillReports.locationId],
			references: [locations.id]
		}),
		admissionResident: one(residents, {
			fields: [fireDrillReports.admissionResidentId],
			references: [residents.id]
		}),
		participants: many(fireDrillParticipants),
		revisions: many(lifeSafetyReportRevisions, {
			relationName: 'fireDrillRevisions'
		})
	})
);

export const fireDrillParticipantsRelations = relations(
	fireDrillParticipants,
	({one}) => ({
		report: one(fireDrillReports, {
			fields: [fireDrillParticipants.fireDrillReportId],
			references: [fireDrillReports.id]
		}),
		resident: one(residents, {
			fields: [fireDrillParticipants.residentId],
			references: [residents.id]
		})
	})
);

export const lifeSafetyReportRevisionsRelations = relations(
	lifeSafetyReportRevisions,
	({one}) => ({
		inspectionEntry: one(lifeSafetyInspectionEntries, {
			fields: [lifeSafetyReportRevisions.inspectionEntryId],
			references: [lifeSafetyInspectionEntries.id],
			relationName: 'inspectionRevisions'
		}),
		fireDrillReport: one(fireDrillReports, {
			fields: [lifeSafetyReportRevisions.fireDrillReportId],
			references: [fireDrillReports.id],
			relationName: 'fireDrillRevisions'
		})
	})
);

export const employeesRelations = relations(employees, ({many}) => ({
	hrFiles: many(hrFiles),
	hrFileLogs: many(hrFileLogs),
	trainings: many(employeeTrainings)
}));

export const shiftsRelations = relations(shifts, ({one, many}) => ({
	kiosk: one(kiosks, {
		fields: [shifts.kioskId],
		references: [kiosks.id]
	}),
	residentLogs: many(residentLogs),
	location: one(locations, {
		fields: [shifts.locationId],
		references: [locations.id]
	}),
	waterTemperatureChecks: many(waterTemperatureChecks)
}));

export const waterTemperatureChecksRelations = relations(
	waterTemperatureChecks,
	({one, many}) => ({
		location: one(locations, {
			fields: [waterTemperatureChecks.locationId],
			references: [locations.id]
		}),
		shift: one(shifts, {
			fields: [waterTemperatureChecks.shiftId],
			references: [shifts.id]
		}),
		rechecks: many(waterTemperatureRechecks),
		revisions: many(waterTemperatureCheckRevisions)
	})
);

export const waterTemperatureRechecksRelations = relations(
	waterTemperatureRechecks,
	({one}) => ({
		check: one(waterTemperatureChecks, {
			fields: [waterTemperatureRechecks.checkId],
			references: [waterTemperatureChecks.id]
		})
	})
);

export const waterTemperatureCheckRevisionsRelations = relations(
	waterTemperatureCheckRevisions,
	({one}) => ({
		check: one(waterTemperatureChecks, {
			fields: [waterTemperatureCheckRevisions.checkId],
			references: [waterTemperatureChecks.id]
		})
	})
);

export const residentLogsRelations = relations(residentLogs, ({one, many}) => ({
	resident: one(residents, {
		fields: [residentLogs.residentId],
		references: [residents.id]
	}),
	shift: one(shifts, {
		fields: [residentLogs.shiftId],
		references: [shifts.id]
	}),
	activities: many(residentLogActivities)
}));

export const ispFilesRelations = relations(ispFiles, ({one, many}) => ({
	resident: one(residents, {
		fields: [ispFiles.residentId],
		references: [residents.id]
	}),
	accessLogs: many(ispAccessLogs),
	acknowledgments: many(ispFileAcknowledgments),
	signatures: many(ispSignatures),
}));

export const ispSignaturesRelations = relations(ispSignatures, ({one}) => ({
	ispFile: one(ispFiles, {
		fields: [ispSignatures.ispFileId],
		references: [ispFiles.id]
	}),
	resident: one(residents, {
		fields: [ispSignatures.residentId],
		references: [residents.id]
	})
}));

export const ispFileAcknowledgmentsRelations = relations(
	ispFileAcknowledgments,
	({one}) => ({
		ispFile: one(ispFiles, {
			fields: [ispFileAcknowledgments.ispFileId],
			references: [ispFiles.id],
		}),
		resident: one(residents, {
			fields: [ispFileAcknowledgments.residentId],
			references: [residents.id],
		}),
	})
);

export const ispAccessLogsRelations = relations(ispAccessLogs, ({one}) => ({
	ispFile: one(ispFiles, {
		fields: [ispAccessLogs.ispFileId],
		references: [ispFiles.id]
	}),
	resident: one(residents, {
		fields: [ispAccessLogs.residentId],
		references: [residents.id]
	})
}));

export const ispRelations = relations(isp, ({one, many}) => ({
	resident: one(residents, {
		fields: [isp.residentId],
		references: [residents.id]
	}),
	acknowledgments: many(ispAcknowledgments)
}));

export const ispAcknowledgmentsRelations = relations(
	ispAcknowledgments,
	({one}) => ({
		resident: one(residents, {
			fields: [ispAcknowledgments.residentId],
			references: [residents.id]
		}),
		isp: one(isp, {
			fields: [ispAcknowledgments.ispId],
			references: [isp.id]
		})
	})
);

export const fireEvacRelations = relations(fireEvac, ({one}) => ({
	resident: one(residents, {
		fields: [fireEvac.residentId],
		references: [residents.id]
	})
}));

export const guardianChecklistLinksRelations = relations(
	guardianChecklistLinks,
	({one}) => ({
		resident: one(residents, {
			fields: [guardianChecklistLinks.residentId],
			references: [residents.id]
		}),
		template: one(guardianChecklistTemplates, {
			fields: [guardianChecklistLinks.templateId],
			references: [guardianChecklistTemplates.id]
		})
	})
);

export const guardianChecklistTemplatesRelations = relations(
	guardianChecklistTemplates,
	({many}) => ({
		links: many(guardianChecklistLinks)
	})
);

export const hrFilesRelations = relations(hrFiles, ({one, many}) => ({
	employee: one(employees, {
		fields: [hrFiles.employeeId],
		references: [employees.id]
	}),
	logs: many(hrFileLogs)
}));

export const hrFileLogsRelations = relations(hrFileLogs, ({one}) => ({
	hrFile: one(hrFiles, {
		fields: [hrFileLogs.hrFileId],
		references: [hrFiles.id]
	}),
	employee: one(employees, {
		fields: [hrFileLogs.employeeId],
		references: [employees.id]
	})
}));

export const complianceReminderTemplatesRelations = relations(
	complianceReminderTemplates,
	({one}) => ({
		createdByUser: one(users, {
			fields: [complianceReminderTemplates.createdBy],
			references: [users.id]
		})
	})
);

export const employeeTrainingsRelations = relations(
	employeeTrainings,
	({one}) => ({
		employee: one(employees, {
			fields: [employeeTrainings.employeeId],
			references: [employees.id]
		})
	})
);

export const residentLogActivitiesRelations = relations(
	residentLogActivities,
	({one}) => ({
		log: one(residentLogs, {
			fields: [residentLogActivities.logId],
			references: [residentLogs.id]
		})
	})
);

export const incidentReportsRelations = relations(incidentReports, ({one}) => ({
	resident: one(residents, {
		fields: [incidentReports.residentId],
		references: [residents.id]
	})
}));

// Memos Table
export const memos = pgTable(
	'memos',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		title: varchar('title', {length: 255}).notNull(),
		content: text('content').notNull(),
		senderClerkUserId: varchar('sender_clerk_user_id', {
			length: 255
		}).notNull(),
		senderName: varchar('sender_name', {length: 255}).notNull(),
		recipientType: varchar('recipient_type', {length: 50}).notNull(), // 'location', 'all-staff', 'all-supervisors', 'all-employees', 'selected-locations', 'selected-users'
		targetLocations: jsonb('target_locations').$type<string[]>().default([]),
		targetUsers: jsonb('target_users').$type<string[]>().default([]), // clerk user IDs
		priority: varchar('priority', {length: 20}).default('normal'), // 'normal', 'high', 'urgent'
		expiresAt: timestamp('expires_at'),
		createdAt: timestamp('created_at').defaultNow(),
		updatedAt: timestamp('updated_at')
	},
	(table) => ({
		senderIdx: index('memos_sender_idx').on(table.senderClerkUserId),
		createdAtIdx: index('memos_created_at_idx').on(table.createdAt),
		recipientTypeIdx: index('memos_recipient_type_idx').on(table.recipientType)
	})
);

// Memos Read Tracking Table
export const memosRead = pgTable(
	'memos_read',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		memoId: uuid('memo_id')
			.notNull()
			.references(() => memos.id, {onDelete: 'cascade'}),
		clerkUserId: varchar('clerk_user_id', {length: 255}).notNull(),
		readAt: timestamp('read_at').defaultNow()
	},
	(table) => ({
		memoIdIdx: index('memos_read_memo_id_idx').on(table.memoId),
		userIdIdx: index('memos_read_user_id_idx').on(table.clerkUserId)
	})
);

// Vacation Requests Table
export const vacationRequests = pgTable(
	'vacation_requests',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		employeeClerkUserId: varchar('employee_clerk_user_id', {
			length: 255
		}).notNull(),
		employeeName: varchar('employee_name', {length: 255}).notNull(),
		startDate: timestamp('start_date').notNull(),
		endDate: timestamp('end_date').notNull(),
		reason: text('reason'),
		status: varchar('status', {length: 20}).default('pending').notNull(), // 'pending', 'approved', 'denied'
		adminComments: text('admin_comments'),
		adminClerkUserId: varchar('admin_clerk_user_id', {length: 255}),
		adminName: varchar('admin_name', {length: 255}),
		respondedAt: timestamp('responded_at'),
		createdAt: timestamp('created_at').defaultNow(),
		updatedAt: timestamp('updated_at').defaultNow()
	},
	(table) => ({
		employeeIdx: index('vacation_requests_employee_idx').on(
			table.employeeClerkUserId
		),
		statusIdx: index('vacation_requests_status_idx').on(table.status),
		startDateIdx: index('vacation_requests_start_date_idx').on(table.startDate)
	})
);
