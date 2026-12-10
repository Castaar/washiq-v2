export type ActivityRefType =
  | 'maintenance_task'
  | 'daily_checklist'
  | 'incident_schade'
  | 'incident_ehbo'
  | 'defect'
  | 'maintenance_log';

export interface ActivityEntry {
  id: string;
  actionType: 'comment' | 'completed' | 'created' | 'updated';
  text: string;
  performedByName: string;
  createdAt: string;
}

export interface DagfichePayload {
  type: 'dagfiche';
  submittedBy: string;
  submittedAt: string;
  items: { label: string; checked: boolean; opmerking?: string }[];
  defectNote?: string;
  tellerstand?: number | null;
  // Difference with the previous evening's tellerstand (null when unknown)
  tellerVerschil?: number | null;
}

export interface IncidentSchadePayload {
  type: 'schade';
  isResolved?: boolean;
  resolvedByName?: string;
  reportedBy: string;
  date: string;
  typeVoertuig: string;
  merkModel: string;
  nummerplaat: string;
  naamEigenaar: string;
  telGsm: string;
  email: string;
  omschrijving: string;
  onbetwist: boolean;
  installatiefout: boolean;
  klantVerantwoordelijk: boolean;
  verzekeringsdocumenten: boolean;
  photos?: string[];
}

export interface IncidentEhboPayload {
  type: 'ehbo';
  isResolved?: boolean;
  resolvedByName?: string;
  reportedBy: string;
  date: string;
  uur: string;
  naamSlachtoffer: string;
  afdelingLocatie: string;
  verwonding: string;
  ehboHandeling: string;
  ehboVerlener: string;
  beschrijving: string;
  dokterNodig: boolean;
  photos?: string[];
}

export interface DefectPayload {
  type: 'defect';
  isResolved?: boolean;
  resolvedByName?: string;
  reportedBy: string;
  date: string;
  omschrijving: string;
  ernst: string;
  photos?: string[];
}

export type IncidentPayload = IncidentSchadePayload | IncidentEhboPayload | DefectPayload;

export interface MaintenanceTaskPayload {
  type: 'maintenance_task';
  description: string;
  triggerType: 'washes' | 'weeks' | 'months' | 'fixed_date' | 'fixed_months';
  triggerValue: number;
  triggerDay?: number;
  triggerMonth?: number;
  triggerMonthList?: number[];
  lastDoneAt?: string;
  washesAtLastDone?: number;
  washesRemaining?: number;
  currentTellerstand?: number;
  taskId?: string;
  canUndo?: boolean;
  notes?: string;
  doneByName?: string;
}

export interface AlertItem {
  id: string;
  refId?: string;       // MongoDB _id for activity API; falls back to id when absent
  title: string;
  severity: 'low' | 'medium' | 'high';
  iconName: string;
  date?: string;
  subtitle?: string;
  lines?: string[];     // shown in full, one per line (bestellingen)
  group?: string;       // heading above the first item of each group
  payload?: DagfichePayload | IncidentPayload | MaintenanceTaskPayload;
  refType?: ActivityRefType;
  siteId?: string;
  href?: string;
}

export interface AlertsPanelData {
  alerts: AlertItem[];
  onderhoud: AlertItem[];
  incident: AlertItem[];
  bestellingen: AlertItem[];
}

export interface VoorraadItem {
  id: string;
  name: string;
  current: number;
  max: number;
  unit: string;
}

export interface ChemieRow {
  id: string;
  label: string;
  value: number;
  delta: number;
  rawAmount?: number;
  unit?: string;
}

export interface ConsumptionData {
  label: string;
  value: number;
  delta: number;
  prefix?: string;
  suffix?: string;
  lowerIsBetter?: boolean;
}

export interface WagensData {
  count: number;
  delta: number;
}
