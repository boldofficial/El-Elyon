import React, { useState, useEffect } from "react";
import ResidentPlansTab from "./ResidentPlansTab";
import ResidentDocuments from "./ResidentDocuments";
import ResidentActivityHistory from "./ResidentActivityHistory";
import IncidentReportsList from "./IncidentReportsList";
import IncidentReportForm from "./IncidentReportForm";
import CarbLogWorkspace from "./CarbLogWorkspace";
import GlucoseLogWorkspace from "./GlucoseLogWorkspace";
import ResidentAppointments from "./ResidentAppointments";
import ResidentRecreation from "./ResidentRecreation";
import { formatResidentDate } from "@/lib/resident-status";

type Props = {
  residentId: string;
  onBack?: () => void;
};

const ALL_TABS = [
  { key: "overview", label: "Overview" },
  { key: "logs", label: "Logs" },
  { key: "history", label: "Recent Activity" },
  { key: "appointments", label: "Appointments" },
  { key: "recreation", label: "Recreation" },
  { key: "isp", label: "ISP" },
  { key: "fire_evac", label: "Fire Evac" },
  { key: "incident_reports", label: "Incident Reports" },
  { key: "documents", label: "Other Documents" },
];

export default function ResidentCase({ residentId, onBack }: Props) {
  const [tab, setTab] = useState("overview");
  const [resident, setResident] = useState<any>(null);
  const [loadingResident, setLoadingResident] = useState(true);
  const [errorResident, setErrorResident] = useState<string | null>(null);
  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    async function fetchData() {
      setLoadingResident(true);
      setErrorResident(null);
      try {
        const [residentRes, userRes] = await Promise.all([
          fetch(`/api/care/residents?residentId=${residentId}`),
          fetch('/api/users/current')
        ]);

        if (!residentRes.ok) throw new Error('Failed to fetch resident');
        
        const residentData = await residentRes.json();
        const userData = await userRes.json();

        setResident(residentData);
        setUser(userData);
      } catch (error: any) {
        console.error('Error fetching data:', error);
        setErrorResident(error.message || 'Failed to load data.');
      } finally {
        setLoadingResident(false);
      }
    }
    fetchData();
  }, [residentId]);

  if (loadingResident) {
    return <div className="flex items-center justify-center p-8">Loading...</div>;
  }
  
  if (errorResident) {
    return <div className="text-red-600 p-4">{errorResident}</div>;
  }
  
  if (!resident) {
    return <div className="text-red-600 p-4">Resident not found.</div>;
  }

  return (
    <div className="bg-white rounded shadow p-4">
      {/* Back Button */}
      {onBack && (
        <div className="mb-4 pb-4 border-b border-gray-200">
          <button
            onClick={onBack}
            className="flex items-center space-x-2 text-gray-600 hover:text-gray-900 transition-colors"
          >
            <span className="text-xl">←</span>
            <span className="font-medium">Back to Residents</span>
          </button>
        </div>
      )}
      
      {/* Resident Header */}
      <div className="mb-4">
        <h2 className="text-2xl font-bold text-gray-900">{resident.name}</h2>
        <p className="text-sm text-gray-600">{resident.location}</p>
      </div>
      
      {/* Tab Navigation */}
      <div className="flex gap-2 mb-4 overflow-x-auto pb-2">
        {[
          ...ALL_TABS,
          ...(resident.carbTrackingEnabled
            ? [{ key: "carb_log", label: "Carb Log" }]
            : []),
          ...(resident.glucoseTrackingEnabled
            ? [{ key: "blood_sugar", label: "Blood Sugar" }]
            : []),
        ].map((t) => (
          <button
            key={t.key}
            className={`px-3 py-1 rounded whitespace-nowrap transition-colors ${
              tab === t.key 
                ? "bg-blue-600 text-white" 
                : "bg-gray-200 hover:bg-gray-300"
            }`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div>
        {tab === "overview" && <OverviewTab resident={resident} />}
        {tab === "logs" && <LogsTab residentId={residentId} />}
        {tab === "history" && <ResidentActivityHistory residentId={residentId} />}
        {tab === "appointments" && <ResidentAppointments residentId={residentId} />}
        {tab === "recreation" && <ResidentRecreation residentId={residentId} />}
        {/* Staff (incl. the kiosk): finished plans, read-only. Admins/supervisors: editors. */}
        {tab === "isp" && <ResidentPlansTab plan="isp" residentId={residentId} residentName={resident.name} />}
        {tab === "fire_evac" && <ResidentPlansTab plan="fire_evac" residentId={residentId} residentName={resident.name} />}
        {tab === "incident_reports" && (
          <IncidentReportsTab 
            residentId={residentId} 
            residentName={resident.name} 
            location={resident.location} 
          />
        )}
        {tab === "documents" && <ResidentDocuments residentId={residentId} />}
        {tab === "carb_log" && resident.carbTrackingEnabled && (
          <CarbLogWorkspace residentId={residentId} residentName={resident.name} />
        )}
        {tab === "blood_sugar" && resident.glucoseTrackingEnabled && (
          <GlucoseLogWorkspace residentId={residentId} residentName={resident.name} />
        )}
      </div>
    </div>
  );
}

// ============================================================================
// OVERVIEW TAB
// ============================================================================

function OverviewTab({ resident }: { resident: any }) {
  if (!resident) return null;

  return (
    <div className="space-y-6">
      {/* Demographics & Physical */}
      <div className="bg-white rounded-lg border p-4">
        <h3 className="text-lg font-semibold mb-3">Resident Information</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <InfoField label="Name" value={resident.name} />
          <InfoField label="Location" value={resident.location} />
          <InfoField label="Date of Birth" value={resident.dateOfBirth || resident.dob} />
          <InfoField label="Sex" value={resident.sex} />
          <InfoField label="Height" value={resident.height} />
          <InfoField label="Weight" value={resident.weight} />
          <InfoField label="Hair Color" value={resident.hairColor} />
          <InfoField label="Allergies" value={resident.allergies} />
          <InfoField 
            label="Placement Date" 
            value={formatResidentDate(resident.placementDate)}
          />
        </div>
      </div>

      {/* Case Management */}
      <div className="bg-white rounded-lg border p-4">
        <h3 className="text-lg font-semibold mb-3">Case Management & Funding</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <InfoField label="Funding Agency" value={resident.fundingAgency} />
          <InfoField label="Support Broker" value={resident.supportBroker} />
          <InfoField label="Case Manager" value={resident.caseManagerName} />
          <InfoField label="CM Phone" value={resident.caseManagerPhone} />
          <div className="col-span-1 md:col-span-2">
            <InfoField label="CM Email" value={resident.caseManagerEmail} />
          </div>
        </div>
      </div>

      {/* Medical & Diagnosis */}
      <div className="bg-white rounded-lg border p-4">
        <h3 className="text-lg font-semibold mb-3">Medical & Care</h3>
        <div className="space-y-3">
          <TextAreaField 
            label="Diagnosis" 
            value={resident.diagnosis} 
            placeholder="No diagnosis recorded." 
          />
          <TextAreaField 
            label="Medical Info" 
            value={resident.medicalInfo} 
            placeholder="No medical info recorded." 
          />
          <TextAreaField 
            label="Care Notes" 
            value={resident.careNotes} 
            placeholder="No notes." 
          />
          <TextAreaField
            label="Emergency Contact"
            value={resident.emergencyContact}
            placeholder="No emergency contact recorded."
          />
          <TextAreaField 
            label="Important Relationships" 
            value={formatImportantRelationships(resident.importantRelationships)}
            placeholder="None recorded." 
          />
        </div>
      </div>
    </div>
  );
}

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

function InfoField({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <span className="font-medium text-gray-600">{label}:</span> {value || 'N/A'}
    </div>
  );
}

function TextAreaField({ label, value, placeholder }: { label: string; value?: string | null; placeholder: string }) {
  return (
    <div>
      <div className="font-medium text-gray-600 mb-1">{label}:</div>
      <p className="text-gray-800 bg-gray-50 p-2 rounded whitespace-pre-wrap">
        {value || placeholder}
      </p>
    </div>
  );
}

// ============================================================================
// LOGS TAB - Shows log history only
// ============================================================================

function LogsTab({ residentId }: { residentId: string }) {
  return (
    <div className="space-y-4">
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
        <h3 className="text-lg font-semibold text-blue-900 mb-2">📝 Log History</h3>
        <p className="text-sm text-blue-800">View all logs for this resident</p>
      </div>
      <ResidentActivityHistory residentId={residentId} />
    </div>
  );
}


// ============================================================================
// OTHER TABS
// ============================================================================

// function DocumentsTab removed in favor of ResidentDocumentsWorkspace

function IncidentReportsTab({ 
  residentId, 
  residentName, 
  location 
}: { 
  residentId: string; 
  residentName: string; 
  location: string;
}) {
  const [isCreating, setIsCreating] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const handleSuccess = () => {
    setIsCreating(false);
    setRefreshTrigger(prev => prev + 1);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">Incident Reports</h3>
          <p className="text-sm text-gray-600">Track and manage incident reports</p>
        </div>
        {!isCreating && (
          <button
            onClick={() => setIsCreating(true)}
            className="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors"
          >
            Report New Incident
          </button>
        )}
      </div>

      {isCreating ? (
        <IncidentReportForm
          residentId={residentId}
          residentName={residentName}
          location={location}
          onSuccess={handleSuccess}
          onCancel={() => setIsCreating(false)}
        />
      ) : (
        <IncidentReportsList 
          residentId={residentId} 
          refreshTrigger={refreshTrigger} 
        />
      )}
    </div>
  );
}

function AuditTrail({ residentId }: { residentId: string }) {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchAuditLogs() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/care/resident-audit-trail?residentId=${residentId}`);
        if (!res.ok) throw new Error('Failed to fetch audit logs');
        const data = await res.json();
        setLogs(data);
      } catch (e: any) {
        console.error('Error fetching audit logs:', e);
        setError(e.message || 'Failed to load audit logs.');
      } finally {
        setLoading(false);
      }
    }
    fetchAuditLogs();
  }, [residentId]);

  if (loading) return <div className="text-sm text-gray-500">Loading audit trail...</div>;
  if (error) return <div className="text-red-600 text-sm">{error}</div>;
  if (!logs.length) return null;

  return (
    <div className="bg-white border rounded-lg p-4">
      <h4 className="font-semibold mb-3">Audit Trail</h4>
      <ul className="text-xs space-y-1 text-gray-600">
        {logs.map((log: any) => (
          <li key={log.id}>
            {new Date(log.timestamp).toLocaleString()} - {log.event}
            {log.details && <span className="text-gray-500"> ({log.details})</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
