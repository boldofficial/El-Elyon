import assert from "node:assert/strict";
import test from "node:test";

import {
  MAX_FIRE_DRILL_DURATION_MINUTES,
  admissionDrillAnchorDate,
  admissionDrillDeadline,
  differenceInLocalDays,
  isAdmissionDrillRequired,
  evaluateAdmissionDrill,
  evaluateDetectorCheck,
  fireDrillParticipantInputSchema,
  fireDrillReportInputSchema,
  isValidLocalDate,
  lifeSafetyInspectionInputSchema,
  lifeSafetyVoidInputSchema,
} from "./life-safety-reporting";

const LOCATION_ID = "11111111-1111-4111-8111-111111111111";
const RESIDENT_ID = "22222222-2222-4222-8222-222222222222";

function inspection(
  equipmentType: "smoke" | "carbon_monoxide" | "fire_extinguisher",
) {
  return {
    locationId: LOCATION_ID,
    reportYear: 2026,
    reportMonth: 1,
    equipmentType,
    inspectionDate: "2026-01-15",
    staffInitials: "MP",
    outcome: "pass" as const,
    notes: null,
  };
}

function participant(overrides: Record<string, unknown> = {}) {
  return {
    residentId: RESIDENT_ID,
    residentNameSnapshot: "Resident One",
    participantSource: "roster",
    durationMinutes: 0,
    durationSeconds: 42,
    comment: "Walked out calmly.",
    position: 0,
    ...overrides,
  };
}

function report(overrides: Record<string, unknown> = {}) {
  return {
    locationId: LOCATION_ID,
    reportYear: 2026,
    sequence: 1,
    drillDate: "2026-03-04",
    drillTime: "14:05",
    staffNames: ["Staff One", "Staff Two"],
    participants: [participant()],
    ...overrides,
  };
}

test("accepts independent smoke, CO, and extinguisher entries for one month", () => {
  for (const equipmentType of [
    "smoke",
    "carbon_monoxide",
    "fire_extinguisher",
  ] as const) {
    assert.equal(
      lifeSafetyInspectionInputSchema.parse(inspection(equipmentType))
        .equipmentType,
      equipmentType,
    );
  }
});

test("inspection dates must be real and match their report identity", () => {
  assert.equal(isValidLocalDate("2024-02-29"), true);
  assert.equal(isValidLocalDate("2025-02-29"), false);

  for (const candidate of [
    { ...inspection("smoke"), inspectionDate: "2026-02-01" },
    { ...inspection("smoke"), inspectionDate: "2025-01-01" },
    { ...inspection("smoke"), inspectionDate: "2026-02-30" },
  ]) {
    assert.equal(
      lifeSafetyInspectionInputSchema.safeParse(candidate).success,
      false,
    );
  }
});

test("inspection input rejects unsupported outcomes and unknown properties", () => {
  assert.equal(
    lifeSafetyInspectionInputSchema.safeParse({
      ...inspection("smoke"),
      outcome: "not_checked",
    }).success,
    false,
  );
  assert.equal(
    lifeSafetyInspectionInputSchema.safeParse({
      ...inspection("smoke"),
      createdBy: "client-controlled",
    }).success,
    false,
  );
});

test("participant duration is an all-or-none pair with bounded seconds", () => {
  assert.equal(
    fireDrillParticipantInputSchema.safeParse(participant()).success,
    true,
  );
  assert.equal(
    fireDrillParticipantInputSchema.safeParse(
      participant({ durationMinutes: MAX_FIRE_DRILL_DURATION_MINUTES }),
    ).success,
    true,
  );
  assert.equal(
    fireDrillParticipantInputSchema.safeParse(
      participant({ durationMinutes: MAX_FIRE_DRILL_DURATION_MINUTES + 1 }),
    ).success,
    false,
  );
  assert.equal(
    fireDrillParticipantInputSchema.safeParse(
      participant({ durationMinutes: 1, durationSeconds: null }),
    ).success,
    false,
  );
  assert.equal(
    fireDrillParticipantInputSchema.safeParse(
      participant({ durationMinutes: -1 }),
    ).success,
    false,
  );
  assert.equal(
    fireDrillParticipantInputSchema.safeParse(
      participant({ durationSeconds: 60 }),
    ).success,
    false,
  );
});

test("a missing gathering time requires an explanatory comment", () => {
  assert.equal(
    fireDrillParticipantInputSchema.safeParse(
      participant({
        durationMinutes: null,
        durationSeconds: null,
        comment: "Resident was away from the house.",
      }),
    ).success,
    true,
  );
  assert.equal(
    fireDrillParticipantInputSchema.safeParse(
      participant({
        durationMinutes: null,
        durationSeconds: null,
        comment: "   ",
      }),
    ).success,
    false,
  );
});

test("every resident result needs a comment, even with a recorded time", () => {
  for (const comment of [null, "", "   "]) {
    assert.equal(
      fireDrillParticipantInputSchema.safeParse(participant({ comment }))
        .success,
      false,
    );
  }
});

test("participant provenance agrees with the optional roster reference", () => {
  assert.equal(
    fireDrillParticipantInputSchema.safeParse(
      participant({ residentId: null, participantSource: "manual" }),
    ).success,
    true,
  );
  assert.equal(
    fireDrillParticipantInputSchema.safeParse(
      participant({ residentId: null, participantSource: "roster" }),
    ).success,
    false,
  );
  assert.equal(
    fireDrillParticipantInputSchema.safeParse(
      participant({ participantSource: "manual" }),
    ).success,
    false,
  );
});

test("external is not an accepted participant source", () => {
  // Fire drills record resident evacuation results only. Asserted with a null
  // residentId so this fails on the source enum itself, not on the
  // roster-reference refinement that would reject any source paired with an id.
  assert.equal(
    fireDrillParticipantInputSchema.safeParse(
      participant({ residentId: null, participantSource: "external" }),
    ).success,
    false,
  );
});

test("fire drill accepts local facts and rejects duplicate identities", () => {
  assert.equal(fireDrillReportInputSchema.safeParse(report()).success, true);
  assert.equal(
    fireDrillReportInputSchema.safeParse(
      report({ staffNames: ["Staff One", " staff one "] }),
    ).success,
    false,
  );
  assert.equal(
    fireDrillReportInputSchema.safeParse(
      report({ participants: [participant(), participant({ position: 0 })] }),
    ).success,
    false,
  );
  assert.equal(
    fireDrillReportInputSchema.safeParse(
      report({
        participants: [
          participant(),
          participant({
            position: 1,
            residentNameSnapshot: "Renamed snapshot",
          }),
        ],
      }),
    ).success,
    false,
  );
});

test("fire drill dates, times, sequence, and collection bounds are enforced", () => {
  for (const candidate of [
    report({ drillDate: "2025-12-31" }),
    report({ drillTime: "24:00" }),
    report({ sequence: 3 }),
    report({ staffNames: [] }),
    report({ participants: [] }),
  ]) {
    assert.equal(
      fireDrillReportInputSchema.safeParse(candidate).success,
      false,
    );
  }
});

test("a payload without drillType is a scheduled drill (pre-admission contract)", () => {
  const parsed = fireDrillReportInputSchema.parse(report());
  assert.equal(parsed.drillType, "scheduled");
  assert.equal(parsed.sequence, 1);
  assert.equal(parsed.admissionResidentId, null);
});

test("scheduled drills need a sequence and must not name an admission resident", () => {
  for (const candidate of [
    report({ drillType: "scheduled", sequence: null }),
    report({ drillType: "scheduled", admissionResidentId: RESIDENT_ID }),
  ]) {
    assert.equal(fireDrillReportInputSchema.safeParse(candidate).success, false);
  }
});

test("admission drills are keyed by the admitted resident, who must be a participant", () => {
  const admission = (overrides: Record<string, unknown> = {}) =>
    report({
      drillType: "admission",
      sequence: null,
      admissionResidentId: RESIDENT_ID,
      ...overrides,
    });

  assert.equal(fireDrillReportInputSchema.safeParse(admission()).success, true);
  // Other residents present may be added alongside the admitted one.
  assert.equal(
    fireDrillReportInputSchema.safeParse(
      admission({
        participants: [
          participant(),
          participant({
            position: 1,
            residentId: null,
            participantSource: "manual",
            residentNameSnapshot: "Housemate",
          }),
        ],
      }),
    ).success,
    true,
  );
  for (const candidate of [
    admission({ sequence: 1 }),
    admission({ admissionResidentId: null }),
    // Admitted resident missing from the sheet.
    admission({
      participants: [
        participant({
          residentId: null,
          participantSource: "manual",
          residentNameSnapshot: "Someone else",
        }),
      ],
    }),
  ]) {
    assert.equal(fireDrillReportInputSchema.safeParse(candidate).success, false);
  }
});

test("lower level drills have no sequence slot and no admission resident", () => {
  const lowerLevel = (overrides: Record<string, unknown> = {}) =>
    report({ drillType: "lower_level", sequence: null, ...overrides });

  assert.equal(fireDrillReportInputSchema.safeParse(lowerLevel()).success, true);
  for (const candidate of [
    lowerLevel({ sequence: 1 }),
    lowerLevel({ admissionResidentId: RESIDENT_ID }),
  ]) {
    assert.equal(fireDrillReportInputSchema.safeParse(candidate).success, false);
  }
});

test("admission drill anchor prefers the placement date and falls back to creation", () => {
  assert.equal(
    admissionDrillAnchorDate({
      placementDate: new Date(Date.UTC(2026, 8, 3)),
      createdAt: new Date(2026, 8, 1),
    }),
    "2026-09-03",
  );
  // Placement arrives in the browser as a UTC-midnight ISO string; it must not
  // slide to the previous day in a US time zone.
  assert.equal(
    admissionDrillAnchorDate({ placementDate: "2026-09-03T00:00:00.000Z", createdAt: null }),
    "2026-09-03",
  );
  assert.equal(
    admissionDrillAnchorDate({ placementDate: null, createdAt: "2026-09-01" }),
    "2026-09-01",
  );
  assert.equal(admissionDrillAnchorDate({ placementDate: null, createdAt: null }), null);
  assert.equal(admissionDrillDeadline("2026-09-03"), "2026-09-06");
  // Month and year boundaries roll correctly.
  assert.equal(admissionDrillDeadline("2026-12-30"), "2027-01-02");
  assert.equal(differenceInLocalDays("2026-09-03", "2026-09-06"), 3);
  assert.equal(differenceInLocalDays("2026-09-08", "2026-09-06"), -2);
});

test("placements before tracking began are exempt; the start day itself is tracked", () => {
  assert.equal(isAdmissionDrillRequired("2025-03-01"), false);
  assert.equal(isAdmissionDrillRequired("2026-09-10"), false);
  assert.equal(isAdmissionDrillRequired("2026-09-11"), true);
  assert.equal(isAdmissionDrillRequired("2026-12-31"), true);
});

test("admission drill evaluation states", () => {
  const anchorDate = "2026-09-03"; // deadline 2026-09-06
  const evaluate = (today: string, drillDate: string | null) =>
    evaluateAdmissionDrill({ anchorDate, drillDate, today });

  assert.equal(evaluate("2026-09-01", null).state, "not_started");
  assert.equal(evaluate("2026-09-03", null).state, "due");
  assert.equal(evaluate("2026-09-06", null).state, "due"); // deadline day still counts
  assert.equal(evaluate("2026-09-06", null).daysRemaining, 0);
  assert.equal(evaluate("2026-09-07", null).state, "overdue");
  assert.equal(evaluate("2026-09-07", null).daysRemaining, -1);
  assert.equal(evaluate("2026-09-10", "2026-09-05").state, "completed");
  assert.equal(evaluate("2026-09-10", "2026-09-06").state, "completed");
  assert.equal(evaluate("2026-09-10", "2026-09-08").state, "completed_late");
  // A drill from before this placement does not satisfy it.
  assert.equal(evaluate("2026-09-10", "2026-08-20").state, "overdue");
});

test("void input requires a positive version and a bounded reason", () => {
  assert.deepEqual(
    lifeSafetyVoidInputSchema.parse({
      expectedVersion: 2,
      reason: "Duplicate entry",
    }),
    {
      expectedVersion: 2,
      reason: "Duplicate entry",
    },
  );
  assert.equal(
    lifeSafetyVoidInputSchema.safeParse({ expectedVersion: 0, reason: "No" })
      .success,
    false,
  );
  assert.equal(
    lifeSafetyVoidInputSchema.safeParse({ expectedVersion: 1, reason: "   " })
      .success,
    false,
  );
});

// ---------------------------------------------------------------------------
// Monthly smoke & CO detector reminder
// ---------------------------------------------------------------------------

test("detector checks recorded on the v2 sheet clear the reminder even when the legacy sheet is stale", () => {
  // The reported bug: a house checks on time every month through the v2
  // inspection sheet, but its last legacy row is from before v2 existed. The
  // reminder read only the legacy sheet, so it fired every single day.
  const evaluation = evaluateDetectorCheck({
    legacyCheckDate: "2026-03-02",
    latestSmokeDate: "2026-09-10",
    latestCoDate: "2026-09-10",
    today: "2026-09-24",
  });

  assert.deepEqual(evaluation.outstanding, []);
  assert.equal(evaluation.earliestDue, null);
  assert.equal(evaluation.overdue, false);
  assert.equal(evaluation.lastChecked.smoke, "2026-09-10");
  assert.equal(evaluation.lastChecked.carbon_monoxide, "2026-09-10");
});

test("a house whose only check is a recent legacy row is still covered", () => {
  // Houses that last checked before v2 shipped must not suddenly show as due.
  const evaluation = evaluateDetectorCheck({
    legacyCheckDate: "2026-09-15",
    latestSmokeDate: null,
    latestCoDate: null,
    today: "2026-09-24",
  });

  assert.deepEqual(evaluation.outstanding, []);
});

test("the newer of the legacy and v2 dates wins, per detector", () => {
  const evaluation = evaluateDetectorCheck({
    legacyCheckDate: "2026-09-20",
    latestSmokeDate: "2026-08-01",
    latestCoDate: "2026-09-22",
    today: "2026-09-24",
  });

  assert.equal(evaluation.lastChecked.smoke, "2026-09-20");
  assert.equal(evaluation.lastChecked.carbon_monoxide, "2026-09-22");
});

test("smoke checked but CO not keeps the reminder open and names CO", () => {
  const evaluation = evaluateDetectorCheck({
    legacyCheckDate: null,
    latestSmokeDate: "2026-09-20",
    latestCoDate: null,
    today: "2026-09-24",
  });

  assert.deepEqual(evaluation.outstanding, ["carbon_monoxide"]);
  // Never checked is due today -- outstanding, but not yet overdue.
  assert.equal(evaluation.earliestDue, "2026-09-24");
  assert.equal(evaluation.overdue, false);
});

test("a house with no check anywhere is due today for both detectors", () => {
  const evaluation = evaluateDetectorCheck({
    legacyCheckDate: null,
    latestSmokeDate: null,
    latestCoDate: null,
    today: "2026-09-24",
  });

  assert.deepEqual(evaluation.outstanding, ["smoke", "carbon_monoxide"]);
  assert.equal(evaluation.earliestDue, "2026-09-24");
  assert.equal(evaluation.overdue, false);
});

test("the reminder opens exactly seven days before the 30-day due date", () => {
  const checkedOn = (date: string, today: string) =>
    evaluateDetectorCheck({
      legacyCheckDate: null,
      latestSmokeDate: date,
      latestCoDate: date,
      today,
    });

  // Checked 22 days ago -> due in 8 days -> not yet.
  assert.deepEqual(checkedOn("2026-09-02", "2026-09-24").outstanding, []);
  // Checked 23 days ago -> due in 7 days -> reminder opens.
  assert.deepEqual(checkedOn("2026-09-01", "2026-09-24").outstanding, [
    "smoke",
    "carbon_monoxide",
  ]);
});

test("a check more than 30 days old is overdue", () => {
  const onTime = evaluateDetectorCheck({
    legacyCheckDate: null,
    latestSmokeDate: "2026-08-25",
    latestCoDate: "2026-08-25",
    today: "2026-09-24",
  });
  // Due 2026-09-24, and today is the due date: still on time.
  assert.equal(onTime.earliestDue, "2026-09-24");
  assert.equal(onTime.overdue, false);

  const late = evaluateDetectorCheck({
    legacyCheckDate: null,
    latestSmokeDate: "2026-08-24",
    latestCoDate: "2026-08-25",
    today: "2026-09-24",
  });
  assert.equal(late.earliestDue, "2026-09-23");
  assert.equal(late.overdue, true);
});

test("detector due dates roll across month ends in local calendar days", () => {
  const evaluation = evaluateDetectorCheck({
    legacyCheckDate: null,
    latestSmokeDate: "2026-01-31",
    latestCoDate: "2026-01-31",
    today: "2026-02-24",
  });

  assert.equal(evaluation.dueDate.smoke, "2026-03-02");
  assert.deepEqual(evaluation.outstanding, ["smoke", "carbon_monoxide"]);
});
