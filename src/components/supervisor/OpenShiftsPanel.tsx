"use client";

// Shifts nobody has clocked out of, for a supervisor or admin to close at the
// time the worker actually left. The server (src/app/api/supervisor/open-shifts)
// decides whose shifts are listed and checks every clock-out; this panel only
// collects the time.

import React, {useEffect, useState} from "react";
import {toast} from "sonner";
import {MAX_SHIFT_HOURS} from "@/lib/shift-clock-out";

type OpenShift = {
  id: string;
  clerkUserId: string;
  staffName: string;
  location: string;
  shiftSlot: number | null;
  clockInTime: string;
};

const SLOT_LABELS: Record<number, string> = {1: "1st shift", 2: "2nd shift", 3: "3rd shift"};

function localDate(value: Date): string {
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${value.getFullYear()}-${month}-${day}`;
}

function hoursSince(iso: string): number {
  return (Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60);
}

function ClockOutForm({
  shift,
  onDone,
  onCancel,
}: {
  shift: OpenShift;
  onDone: () => void;
  onCancel: () => void;
}) {
  const clockIn = new Date(shift.clockInTime);
  const [date, setDate] = useState(localDate(clockIn));
  const [time, setTime] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/supervisor/open-shifts", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({shiftId: shift.id, date, time}),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Could not clock out the shift");
      toast.success(`${shift.staffName} clocked out.`);
      onDone();
    } catch (error: any) {
      toast.error(error?.message || "Could not clock out the shift");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-3 flex flex-wrap items-end gap-3 rounded-md bg-gray-50 p-3">
      <div>
        <label htmlFor={`clock-out-date-${shift.id}`} className="block text-xs font-medium text-gray-700 mb-1">
          Day they left
        </label>
        <input
          id={`clock-out-date-${shift.id}`}
          type="date"
          value={date}
          min={localDate(clockIn)}
          max={localDate(new Date())}
          onChange={(e) => setDate(e.target.value)}
          className="border border-gray-300 rounded-md px-3 py-2 text-sm"
          required
        />
      </div>
      <div>
        <label htmlFor={`clock-out-time-${shift.id}`} className="block text-xs font-medium text-gray-700 mb-1">
          Time they left
        </label>
        <input
          id={`clock-out-time-${shift.id}`}
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className="border border-gray-300 rounded-md px-3 py-2 text-sm"
          required
        />
      </div>
      <button
        type="submit"
        disabled={submitting}
        className="px-4 py-2 rounded-md bg-blue-600 text-white text-sm hover:bg-blue-700 disabled:opacity-50"
      >
        {submitting ? "Saving…" : "Clock out"}
      </button>
      <button type="button" onClick={onCancel} className="px-3 py-2 text-sm text-gray-600 hover:text-gray-900">
        Cancel
      </button>
      <p className="basis-full text-xs text-gray-500">
        Enter when they actually left, not now. Up to {MAX_SHIFT_HOURS} hours after they clocked in.
      </p>
    </form>
  );
}

export default function OpenShiftsPanel({
  reloadKey,
  onChanged,
}: {
  reloadKey: number;
  onChanged: () => void;
}) {
  const [shifts, setShifts] = useState<OpenShift[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/supervisor/open-shifts")
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || "Could not load open shifts");
        setShifts(body.shifts);
        setLoadError(null);
      })
      .catch((error) => setLoadError(error.message || "Could not load open shifts"));
  }, [reloadKey]);

  if (loadError) {
    return (
      <div className="bg-white rounded-lg shadow-sm border p-6">
        <p className="text-sm text-red-600">{loadError}</p>
      </div>
    );
  }
  if (!shifts) return null;

  return (
    <div className="bg-white rounded-lg shadow-sm border p-6">
      <h3 className="text-lg font-semibold mb-1">Still clocked in</h3>
      {shifts.length === 0 ? (
        <p className="text-sm text-gray-600">Nobody at your houses is clocked in right now.</p>
      ) : (
        <>
          <p className="text-sm text-gray-600 mb-4">
            If someone forgot to clock out, clock them out here with the time they left. The shift
            will show who clocked it out.
          </p>
          <ul className="divide-y divide-gray-200">
            {shifts.map((shift) => {
              const hours = hoursSince(shift.clockInTime);
              // Longer than a shift can run: almost certainly forgotten.
              const forgotten = hours > 16;
              return (
                <li key={shift.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-sm">
                      <span className="font-medium text-gray-900">{shift.staffName}</span>
                      <span className="text-gray-600">
                        {" · "}
                        {shift.location}
                        {shift.shiftSlot ? ` · ${SLOT_LABELS[shift.shiftSlot]}` : ""}
                      </span>
                      <div className="text-gray-600">
                        Clocked in {new Date(shift.clockInTime).toLocaleString()}
                        {forgotten && (
                          <span className="ml-2 inline-block rounded bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">
                            {hours >= 48 ? `${Math.floor(hours / 24)} days ago` : `${Math.floor(hours)} hours ago`}
                          </span>
                        )}
                      </div>
                    </div>
                    {closingId !== shift.id && (
                      <button
                        type="button"
                        onClick={() => setClosingId(shift.id)}
                        className="px-3 py-1.5 rounded-md border border-gray-300 text-sm text-gray-800 hover:bg-gray-50"
                      >
                        Clock out…
                      </button>
                    )}
                  </div>
                  {closingId === shift.id && (
                    <ClockOutForm
                      shift={shift}
                      onCancel={() => setClosingId(null)}
                      onDone={() => {
                        setClosingId(null);
                        onChanged();
                      }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
