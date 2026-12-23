import mongoose, { Schema, model, models, Document, Types } from 'mongoose';

// ─── Site ─────────────────────────────────────────────────────
export interface ISite extends Document {
  name: string;
  location: string;
  owner_id: Types.ObjectId;
  site_type: 'wasstraat' | 'selfcarwash';
  start_car_count: number;
  start_car_count_date?: Date;
  start_water_count: number;
  setup_done: boolean;
  // Wash counter set to 0 (see lib/counter.ts) — entries stay on one continuous scale
  counter_resets: { date: string; end_value: number }[];
  // First day of the current owner's figures (see lib/statsFrom.ts)
  stats_from: string | null;
  // Same hours every day, except on the closed days (see lib/opening.ts); no hours = no alert
  opening_hours?: { open: string; close: string; closed_weekdays: number[]; closed_dates: string[] } | null;
  created_at: Date;
}
const SiteSchema = new Schema<ISite>({
  name: String,
  location: String,
  owner_id: { type: Schema.Types.ObjectId, ref: 'User' },
  // wasstraat: staffed wash with per-program wagen counts (wekelijkse ingave,
  // historiek). selfcarwash: self-service bays — no wagen counting, only
  // voorraad, onderhoud/incidenten and logboek (in-/uitcheck) apply.
  site_type: { type: String, enum: ['wasstraat', 'selfcarwash'], default: 'wasstraat' },
  start_car_count: { type: Number, default: 0 },
  start_car_count_date: { type: Date },
  start_water_count: { type: Number, default: 0 },
  setup_done: { type: Boolean, default: false },
  counter_resets: [{ date: String, end_value: Number, _id: false }],
  stats_from: { type: String, default: null },
  opening_hours: {
    type: new Schema({ open: String, close: String, closed_weekdays: { type: [Number], default: [] }, closed_dates: { type: [String], default: [] } }, { _id: false }),
    default: null,
  },
  created_at: { type: Date, default: Date.now },
});
export const Site = models.Site || model<ISite>('Site', SiteSchema);

// ─── User ─────────────────────────────────────────────────────
export interface IUser extends Document {
  name: string; // full name, as shown (first + last)
  first_name?: string;
  last_name?: string;
  email: string;
  password_hash: string;
  role: 'developer' | 'owner' | 'employee' | 'technician';
  site_ids: Types.ObjectId[];
  help_seen: boolean;
  whatsapp: string;
  birthday: string;
  is_active: boolean;
  is_demo?: boolean;
  // Contract hours per month (employees/technicians); null = no contract set
  contract_hours?: number | null;
  // Leave days per calendar year; no entry = not entered
  leave_days?: { year: number; days: number }[];
  // Hours of one full leave day, to count leave of a few hours; null = 8
  leave_day_hours?: number | null;
  created_at: Date;
  pending_deletion_at: Date | null;
}
const UserSchema = new Schema<IUser>({
  name: String,
  first_name: { type: String, default: '' },
  last_name: { type: String, default: '' },
  email: String,
  password_hash: String,
  role: { type: String, enum: ['developer', 'owner', 'employee', 'technician'], default: 'employee' },
  site_ids: [{ type: Schema.Types.ObjectId, ref: 'Site' }],
  help_seen: { type: Boolean, default: false },
  whatsapp: { type: String, default: '' },
  birthday: { type: String, default: '' }, // MM-DD, no year needed
  is_active: { type: Boolean, default: true },
  // Demo accounts: read-only presentation logins (enforced in proxy.ts)
  is_demo: { type: Boolean, default: false },
  contract_hours: { type: Number, default: null },
  leave_days: [{ _id: false, year: Number, days: Number }],
  leave_day_hours: { type: Number, default: null },
  created_at: { type: Date, default: Date.now },
  // Set when this user's last site access is revoked (site_ids becomes
  // empty) — 30 days later a cron job permanently deletes the account.
  // Cleared if the user is re-added to a site before that.
  pending_deletion_at: { type: Date, default: null },
});
UserSchema.index({ email: 1 }, { unique: true });
UserSchema.index({ site_ids: 1 });
export const User = models.User || model<IUser>('User', UserSchema);

// ─── PriceConfig ──────────────────────────────────────────────
export interface IPriceConfig extends Document {
  site_id: Types.ObjectId;
  water_per_liter: number;
  energy_per_kw: number;
  salt_per_kg: number;
  flock_per_kg: number;
  cloth_per_unit: number;
  // price_unit 'kg': price is per kg while stock is counted in liters;
  // liters_per_1000kg converts (e.g. 1000 kg = 930 L).
  chemicals: { name: string; price_per_unit: number; price_unit?: 'stock' | 'kg'; liters_per_1000kg?: number }[];
  valid_from: Date;
}
const PriceConfigSchema = new Schema<IPriceConfig>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site' },
  water_per_liter: Number,
  energy_per_kw: Number,
  salt_per_kg: Number,
  flock_per_kg: Number,
  cloth_per_unit: { type: Number, default: 0 },
  chemicals: [{ name: String, price_per_unit: Number, price_unit: { type: String, default: 'stock' }, liters_per_1000kg: { type: Number, default: 0 } }],
  valid_from: Date,
});
PriceConfigSchema.index({ site_id: 1, valid_from: -1 });
export const PriceConfig = models.PriceConfig || model<IPriceConfig>('PriceConfig', PriceConfigSchema);

// ─── WashProgram ──────────────────────────────────────────────
export interface IWashProgram extends Document {
  site_id: Types.ObjectId;
  name: string;
  tier: number;
  chemicals: string[];
  chemical_ids: Types.ObjectId[];
  includes_cloth: boolean;
  cloth_cost: number;
}
const WashProgramSchema = new Schema<IWashProgram>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site' },
  name: String,
  tier: Number,
  chemicals: [String],
  chemical_ids: [Schema.Types.ObjectId],
  includes_cloth: Boolean,
  cloth_cost: Number,
});
WashProgramSchema.index({ site_id: 1 });
export const WashProgram = models.WashProgram || model<IWashProgram>('WashProgram', WashProgramSchema);

// ─── WeeklyEntry ──────────────────────────────────────────────
export interface IWeeklyEntry extends Document {
  site_id: Types.ObjectId;
  user_id: Types.ObjectId;
  week_start: Date;
  tellerstand: number;
  water_liters: number;
  water_tellerstand: number;
  energy_kw: number;
  salt_kg: number;
  flock_kg: number;
  cloth_units: number;
  blob_liters: number;
  program_counts: { program_id: Types.ObjectId; name: string; count: number }[];
  chemical_usages: { chemical_id: string; name: string; amount: number; unit: string }[];
  total_cost: number;
  revenue: number | null; // omzet since the previous ingave, excl. btw
  created_at: Date;
}
const WeeklyEntrySchema = new Schema<IWeeklyEntry>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site' },
  user_id: { type: Schema.Types.ObjectId, ref: 'User' },
  week_start: Date,
  tellerstand: { type: Number, default: 0 },
  water_liters: Number,
  water_tellerstand: { type: Number, default: 0 },
  energy_kw: Number,
  salt_kg: Number,
  flock_kg: Number,
  cloth_units: { type: Number, default: 0 },
  blob_liters: { type: Number, default: 0 },
  program_counts: [{ program_id: Schema.Types.ObjectId, name: String, count: Number }],
  chemical_usages: [{ chemical_id: String, name: String, amount: Number, unit: String }],
  total_cost: { type: Number, default: 0 },
  revenue: { type: Number, default: null },
  created_at: { type: Date, default: Date.now },
});
// Force re-registration in development so schema changes take effect after hot reload
if (process.env.NODE_ENV === 'development' && models.WeeklyEntry) {
  mongoose.deleteModel('WeeklyEntry');
}
WeeklyEntrySchema.index({ site_id: 1, week_start: -1 });
export const WeeklyEntry = models.WeeklyEntry || model<IWeeklyEntry>('WeeklyEntry', WeeklyEntrySchema);

// ─── ChemicalStock ────────────────────────────────────────────
export interface IChemicalStock extends Document {
  site_id: Types.ObjectId;
  name: string;
  current_stock: number;
  min_stock_alert: number;
  unit: string;
  supplier_id?: Types.ObjectId | null;
  last_updated: Date;
}
const ChemicalStockSchema = new Schema<IChemicalStock>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site' },
  name: String,
  current_stock: Number,
  min_stock_alert: Number,
  unit: String,
  supplier_id: { type: Schema.Types.ObjectId, ref: 'Supplier', default: null },
  last_updated: { type: Date, default: Date.now },
});
ChemicalStockSchema.index({ site_id: 1 });
export const ChemicalStock = models.ChemicalStock || model<IChemicalStock>('ChemicalStock', ChemicalStockSchema);

// ─── StockDelivery ────────────────────────────────────────────
export interface IStockDelivery extends Document {
  site_id: Types.ObjectId;
  chemical_id: Types.ObjectId | null;
  quantity: number;
  unit_price: number;
  // Set for a "diverse" delivery logged as a plain text note instead of a
  // tracked chemical + quantity (chemical_id is null in that case).
  note: string;
  supplier: string; // only on a delivery note
  photos: string[]; // photos of the delivery note
  delivered_at: Date;
  logged_by: Types.ObjectId;
  logged_by_name: string;
}
const StockDeliverySchema = new Schema<IStockDelivery>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site' },
  chemical_id: { type: Schema.Types.ObjectId, ref: 'ChemicalStock', default: null },
  quantity: Number,
  unit_price: Number,
  note: { type: String, default: '' },
  supplier: { type: String, default: '' },
  photos: { type: [String], default: [] },
  delivered_at: Date,
  logged_by: { type: Schema.Types.ObjectId, ref: 'User' },
  logged_by_name: { type: String, default: '' },
});
StockDeliverySchema.index({ site_id: 1, delivered_at: -1 });
export const StockDelivery = models.StockDelivery || model<IStockDelivery>('StockDelivery', StockDeliverySchema);

// ─── StockReading ─────────────────────────────────────────────
// A physical stock count for one product. Consumption since the
// previous reading is derived: previous.quantity + deliveries in
// between - this.quantity. The very first reading for a product has
// no previous reading, so consumption is 0 (it's the baseline).
export interface IStockReading extends Document {
  site_id: Types.ObjectId;
  chemical_id: Types.ObjectId;
  name: string;
  unit: string;
  quantity: number;
  consumption: number;
  recorded_at: Date;
  recorded_by: Types.ObjectId;
  // A count marked as wrong: kept for reference but skipped in every calculation,
  // so the periods around it merge into one.
  is_invalid: boolean;
}
const StockReadingSchema = new Schema<IStockReading>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site' },
  chemical_id: { type: Schema.Types.ObjectId, ref: 'ChemicalStock' },
  name: String,
  unit: String,
  quantity: Number,
  consumption: { type: Number, default: 0 },
  recorded_at: { type: Date, default: Date.now },
  recorded_by: { type: Schema.Types.ObjectId, ref: 'User' },
  is_invalid: { type: Boolean, default: false },
});
StockReadingSchema.index({ site_id: 1, chemical_id: 1, recorded_at: -1 });
export const StockReading = models.StockReading || model<IStockReading>('StockReading', StockReadingSchema);

// ─── StockTransfer ────────────────────────────────────────────
// Stock moved from one site to another. Counts as outflow for the source
// product and inflow for the target product when consumption is derived.
export interface IStockTransfer extends Document {
  from_site_id: Types.ObjectId;
  to_site_id: Types.ObjectId;
  from_chemical_id: Types.ObjectId;
  to_chemical_id: Types.ObjectId;
  name: string;
  unit: string;
  quantity: number;
  transferred_at: Date;
  logged_by: Types.ObjectId;
  logged_by_name: string;
}
const StockTransferSchema = new Schema<IStockTransfer>({
  from_site_id: { type: Schema.Types.ObjectId, ref: 'Site' },
  to_site_id: { type: Schema.Types.ObjectId, ref: 'Site' },
  from_chemical_id: { type: Schema.Types.ObjectId, ref: 'ChemicalStock' },
  to_chemical_id: { type: Schema.Types.ObjectId, ref: 'ChemicalStock' },
  name: String,
  unit: String,
  quantity: Number,
  transferred_at: { type: Date, default: Date.now },
  logged_by: { type: Schema.Types.ObjectId, ref: 'User' },
  logged_by_name: { type: String, default: '' },
});
StockTransferSchema.index({ from_chemical_id: 1, transferred_at: -1 });
StockTransferSchema.index({ to_chemical_id: 1, transferred_at: -1 });
StockTransferSchema.index({ from_site_id: 1, transferred_at: -1 });
StockTransferSchema.index({ to_site_id: 1, transferred_at: -1 });
export const StockTransfer = models.StockTransfer || model<IStockTransfer>('StockTransfer', StockTransferSchema);

// ─── StockAdjustment ──────────────────────────────────────────
// A manual correction of a product's stock ("real stock is X"). Stored as the
// difference so it behaves like a +/- movement: it shifts the stock without
// being counted as consumption, and the periods between counts stay intact.
export interface IStockAdjustment extends Document {
  site_id: Types.ObjectId;
  chemical_id: Types.ObjectId;
  quantity: number; // signed delta
  from_value: number;
  to_value: number;
  note: string;
  adjusted_at: Date;
  logged_by: Types.ObjectId;
  logged_by_name: string;
}
const StockAdjustmentSchema = new Schema<IStockAdjustment>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site' },
  chemical_id: { type: Schema.Types.ObjectId, ref: 'ChemicalStock' },
  quantity: Number,
  from_value: Number,
  to_value: Number,
  note: { type: String, default: '' },
  adjusted_at: { type: Date, default: Date.now },
  logged_by: { type: Schema.Types.ObjectId, ref: 'User' },
  logged_by_name: { type: String, default: '' },
});
StockAdjustmentSchema.index({ chemical_id: 1, adjusted_at: -1 });
StockAdjustmentSchema.index({ site_id: 1, adjusted_at: -1 });
export const StockAdjustment = models.StockAdjustment || model<IStockAdjustment>('StockAdjustment', StockAdjustmentSchema);

// ─── MaintenanceTask ──────────────────────────────────────────
export interface IMaintenanceTask extends Document {
  site_id: Types.ObjectId;
  description: string;
  // washes: every X washes | weeks: every X weeks | months: every X months (12=yearly, 24=biennial)
  // fixed_date: annually on trigger_day/trigger_month | fixed_months: list of months per year
  trigger_type: 'washes' | 'weeks' | 'months' | 'fixed_date' | 'fixed_months';
  trigger_value: number;          // washes: interval count; months: month count
  trigger_day: number;            // fixed_date: day of month (1-31)
  trigger_month: number;          // fixed_date: month (1-12)
  trigger_month_list: number[];   // fixed_months: e.g. [4, 11]
  last_done_at: Date;
  last_done_by_name: string;
  washes_at_last_done: number;
  is_overdue: boolean;
  overdue_notified_at: Date | null;
}
const MaintenanceTaskSchema = new Schema<IMaintenanceTask>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site' },
  description: String,
  trigger_type: { type: String, enum: ['washes', 'weeks', 'months', 'fixed_date', 'fixed_months'], default: 'months' },
  trigger_value: { type: Number, default: 0 },
  trigger_day: { type: Number, default: 0 },
  trigger_month: { type: Number, default: 0 },
  trigger_month_list: [{ type: Number }],
  last_done_at: Date,
  last_done_by_name: { type: String, default: '' },
  washes_at_last_done: { type: Number, default: 0 },
  is_overdue: Boolean,
  // Set when a push reminder was last sent for this overdue task — re-notify
  // at most once a week so owners aren't spammed by the daily cron.
  overdue_notified_at: { type: Date, default: null },
});
MaintenanceTaskSchema.index({ site_id: 1 });
export const MaintenanceTask = models.MaintenanceTask || model<IMaintenanceTask>('MaintenanceTask', MaintenanceTaskSchema);

// ─── MaintenanceLog ───────────────────────────────────────────
export interface IMaintenanceLog extends Document {
  task_id: Types.ObjectId;
  site_id: Types.ObjectId;
  done_by: Types.ObjectId;
  done_by_name: string;
  done_at: Date;
  notes: string;
}
const MaintenanceLogSchema = new Schema<IMaintenanceLog>({
  task_id: { type: Schema.Types.ObjectId, ref: 'MaintenanceTask' },
  site_id: { type: Schema.Types.ObjectId, ref: 'Site' },
  done_by: { type: Schema.Types.ObjectId, ref: 'User' },
  done_by_name: { type: String, default: '' },
  done_at: Date,
  notes: String,
});
MaintenanceLogSchema.index({ task_id: 1 });
MaintenanceLogSchema.index({ site_id: 1, done_at: -1 });
export const MaintenanceLog = models.MaintenanceLog || model<IMaintenanceLog>('MaintenanceLog', MaintenanceLogSchema);

// ─── DailyChecklist ───────────────────────────────────────────
export interface IDailyChecklist extends Document {
  site_id: Types.ObjectId;
  user_id: Types.ObjectId;
  date: Date;
  items: { label: string; checked: boolean }[];
  defect_note: string;
  damage_report: Record<string, unknown>;
  submitted_at: Date;
  // Total counter of the wash tunnel, typed in at closing as a check
  tellerstand?: number | null;
}
const DailyChecklistSchema = new Schema<IDailyChecklist>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site' },
  user_id: { type: Schema.Types.ObjectId, ref: 'User' },
  date: Date,
  items: [{ label: String, checked: Boolean, opmerking: String }],
  defect_note: String,
  damage_report: Schema.Types.Mixed,
  submitted_at: Date,
  tellerstand: { type: Number, default: null },
});
DailyChecklistSchema.index({ site_id: 1, submitted_at: -1 });
DailyChecklistSchema.index({ user_id: 1 });
export const DailyChecklist = models.DailyChecklist || model<IDailyChecklist>('DailyChecklist', DailyChecklistSchema);

// ─── IncidentSchade ───────────────────────────────────────────
export interface IIncidentSchade extends Document {
  site_id: Types.ObjectId;
  reported_by: Types.ObjectId;
  reported_by_name: string;
  type_voertuig: string;
  merk_model: string;
  nummerplaat: string;
  datum_uur: Date;
  naam_eigenaar: string;
  tel_gsm: string;
  email: string;
  omschrijving: string;
  schade_locaties: string[];
  onbetwist: boolean;
  installatiefout: boolean;
  klant_verantwoordelijk: boolean;
  verzekeringsdocumenten: boolean;
  is_resolved: boolean;
  resolved_at: Date;
  resolved_by_name: string;
  photos: string[];
  // Repair quotes the customer brings later (PDF or photo)
  offertes: { url: string; name: string; added_by: Types.ObjectId; added_by_name: string; added_at: Date }[];
  created_at: Date;
}
const IncidentSchadeSchema = new Schema<IIncidentSchade>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site' },
  reported_by: { type: Schema.Types.ObjectId, ref: 'User' },
  reported_by_name: String,
  type_voertuig: String,
  merk_model: String,
  nummerplaat: String,
  datum_uur: Date,
  naam_eigenaar: String,
  tel_gsm: String,
  email: String,
  omschrijving: String,
  schade_locaties: { type: [String], default: [] },
  onbetwist: Boolean,
  installatiefout: Boolean,
  klant_verantwoordelijk: Boolean,
  verzekeringsdocumenten: Boolean,
  is_resolved: { type: Boolean, default: false },
  resolved_at: Date,
  resolved_by_name: { type: String, default: '' },
  photos: { type: [String], default: [] },
  offertes: {
    type: [new Schema({ url: String, name: String, added_by: { type: Schema.Types.ObjectId, ref: 'User' }, added_by_name: String, added_at: { type: Date, default: Date.now } }, { _id: false })],
    default: [],
  },
  created_at: { type: Date, default: Date.now },
});
IncidentSchadeSchema.index({ site_id: 1, created_at: -1 });
export const IncidentSchade = models.IncidentSchade || model<IIncidentSchade>('IncidentSchade', IncidentSchadeSchema);

// ─── IncidentEhbo ─────────────────────────────────────────────
export interface IIncidentEhbo extends Document {
  site_id: Types.ObjectId;
  reported_by: Types.ObjectId;
  reported_by_name: string;
  datum: Date;
  uur: string;
  naam_slachtoffer: string;
  afdeling_locatie: string;
  verwonding: string;
  ehbo_handeling: string;
  ehbo_verlener: string;
  beschrijving: string;
  dokter_nodig: boolean;
  photos: string[];
  is_resolved: boolean;
  resolved_by_name: string;
  created_at: Date;
}
const IncidentEhboSchema = new Schema<IIncidentEhbo>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site' },
  reported_by: { type: Schema.Types.ObjectId, ref: 'User' },
  reported_by_name: String,
  datum: Date,
  uur: String,
  naam_slachtoffer: String,
  afdeling_locatie: String,
  verwonding: String,
  ehbo_handeling: String,
  ehbo_verlener: String,
  beschrijving: String,
  dokter_nodig: Boolean,
  is_resolved: { type: Boolean, default: false },
  resolved_by_name: { type: String, default: '' },
  photos: { type: [String], default: [] },
  created_at: { type: Date, default: Date.now },
});
IncidentEhboSchema.index({ site_id: 1, created_at: -1 });
export const IncidentEhbo = models.IncidentEhbo || model<IIncidentEhbo>('IncidentEhbo', IncidentEhboSchema);

// ─── Defect ───────────────────────────────────────────────────
export interface IDefect extends Document {
  site_id: Types.ObjectId;
  reported_by: Types.ObjectId;
  reported_by_name: string;
  omschrijving: string;
  ernst: 'laag' | 'medium' | 'hoog';
  is_resolved: boolean;
  resolved_at: Date;
  resolved_by_name: string;
  resolve_note: string;
  assigned_to_name: string;
  photos: string[];
  created_at: Date;
}
const DefectSchema = new Schema<IDefect>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site' },
  reported_by: { type: Schema.Types.ObjectId, ref: 'User' },
  reported_by_name: String,
  omschrijving: String,
  ernst: { type: String, enum: ['laag', 'medium', 'hoog'], default: 'medium' },
  is_resolved: { type: Boolean, default: false },
  resolved_at: Date,
  resolved_by_name: { type: String, default: '' },
  resolve_note: { type: String, default: '' },
  assigned_to_name: { type: String, default: '' },
  photos: { type: [String], default: [] },
  created_at: { type: Date, default: Date.now },
});
DefectSchema.index({ site_id: 1, created_at: -1 });
export const Defect = models.Defect || model<IDefect>('Defect', DefectSchema);

// ─── PushSubscription ─────────────────────────────────────────
export interface IPushSubscription extends Document {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  user_id: Types.ObjectId;
  site_ids: Types.ObjectId[];
  created_at: Date;
}
const PushSubscriptionSchema = new Schema<IPushSubscription>({
  endpoint: { type: String, required: true, unique: true },
  keys: { p256dh: String, auth: String },
  user_id: { type: Schema.Types.ObjectId, ref: 'User' },
  site_ids: [{ type: Schema.Types.ObjectId, ref: 'Site' }],
  created_at: { type: Date, default: Date.now },
});
PushSubscriptionSchema.index({ user_id: 1 });
PushSubscriptionSchema.index({ site_ids: 1 });
export const PushSubscription = models.PushSubscription || model<IPushSubscription>('PushSubscription', PushSubscriptionSchema);

// ─── ActivityLog ──────────────────────────────────────────────
export type ActivityRefType =
  | 'maintenance_task'
  | 'daily_checklist'
  | 'incident_schade'
  | 'incident_ehbo'
  | 'defect'
  | 'maintenance_log';

export type ActivityActionType = 'comment' | 'completed' | 'created' | 'updated';

export interface IActivityLog extends Document {
  ref_id: Types.ObjectId;
  ref_type: ActivityRefType;
  site_id: Types.ObjectId;
  action_type: ActivityActionType;
  text: string;
  performed_by: Types.ObjectId | null;
  performed_by_name: string;
  created_at: Date;
}
const ActivityLogSchema = new Schema<IActivityLog>({
  ref_id: { type: Schema.Types.ObjectId, required: true, index: true },
  ref_type: {
    type: String,
    enum: ['maintenance_task', 'daily_checklist', 'incident_schade', 'incident_ehbo', 'defect', 'maintenance_log'],
    required: true,
  },
  site_id: { type: Schema.Types.ObjectId, ref: 'Site', required: true },
  action_type: {
    type: String,
    enum: ['comment', 'completed', 'created', 'updated'],
    default: 'comment',
  },
  text: { type: String, required: true },
  performed_by: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  performed_by_name: { type: String, default: '' },
  created_at: { type: Date, default: Date.now },
});
export const ActivityLog = models.ActivityLog || model<IActivityLog>('ActivityLog', ActivityLogSchema);

// ─── EnergyBill ───────────────────────────────────────────────
export interface IEnergyBill extends Document {
  site_id: Types.ObjectId;
  year: number;
  month: number; // 1–12
  amount_euro?: number; // electricity
  gas_euro?: number; // natural gas (selfcarwashes heat their water with it)
  created_at: Date;
}
const EnergyBillSchema = new Schema<IEnergyBill>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site' },
  year: Number,
  month: Number,
  amount_euro: Number,
  gas_euro: Number,
  created_at: { type: Date, default: Date.now },
});
EnergyBillSchema.index({ site_id: 1, year: -1, month: -1 });
export const EnergyBill = models.EnergyBill || model<IEnergyBill>('EnergyBill', EnergyBillSchema);

// ─── AttendanceLog ────────────────────────────────────────────
export interface IAttendanceLog extends Document {
  site_id: Types.ObjectId;
  user_id: Types.ObjectId;
  user_name: string;
  // opening/sluiting = arrival/departure, pauze_start/pauze_einde = break
  type: 'opening' | 'sluiting' | 'pauze_start' | 'pauze_einde';
  person_type: 'employee' | 'technician_extern' | 'jobstudent' | 'extern_werknemer';
  registered_by_name: string;
  timestamp: Date;
  note: string;
  // Visit by an external company (person_type technician_extern): the arrival holds the
  // visit, the departure points back to it with visit_id (see lib/visits.ts)
  supplier_id?: Types.ObjectId | null;
  company: string;
  person: string;
  visit_status: VisitStatus | '';
  photos: string[];
  visit_id?: Types.ObjectId | null;
}
export const VISIT_STATUSES = ['opgelost', 'op_te_volgen', 'niet_ok'] as const;
export type VisitStatus = (typeof VISIT_STATUSES)[number];
const AttendanceLogSchema = new Schema<IAttendanceLog>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site', required: true },
  user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  user_name: String,
  type: { type: String, enum: ['opening', 'sluiting', 'pauze_start', 'pauze_einde'], required: true },
  person_type: { type: String, enum: ['employee', 'technician_extern', 'jobstudent', 'extern_werknemer'], default: 'employee' },
  registered_by_name: { type: String, default: '' },
  timestamp: { type: Date, default: Date.now },
  note: { type: String, default: '' },
  supplier_id: { type: Schema.Types.ObjectId, ref: 'Supplier', default: null },
  company: { type: String, default: '' },
  person: { type: String, default: '' },
  visit_status: { type: String, enum: ['', ...VISIT_STATUSES], default: '' },
  photos: { type: [String], default: undefined },
  visit_id: { type: Schema.Types.ObjectId, ref: 'AttendanceLog', default: null },
});
AttendanceLogSchema.index({ site_id: 1, timestamp: -1 });
AttendanceLogSchema.index({ user_id: 1 });
export const AttendanceLog = models.AttendanceLog || model<IAttendanceLog>('AttendanceLog', AttendanceLogSchema);

// ─── Opdracht ─────────────────────────────────────────────────
export interface IOpdracht extends Document {
  site_id: Types.ObjectId;
  date: Date;
  text: string;
  created_by: Types.ObjectId;
  created_by_name: string;
  assigned_to_ids: Types.ObjectId[];
  is_done: boolean;
  done_by_name: string;
  done_at: Date;
  created_at: Date;
}
const OpdrachtSchema = new Schema<IOpdracht>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site', required: true },
  date: { type: Date, required: true },
  text: { type: String, required: true },
  created_by: { type: Schema.Types.ObjectId, ref: 'User' },
  created_by_name: { type: String, default: '' },
  assigned_to_ids: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  is_done: { type: Boolean, default: false },
  done_by_name: { type: String, default: '' },
  done_at: Date,
  created_at: { type: Date, default: Date.now },
});
OpdrachtSchema.index({ site_id: 1, date: -1 });
export const Opdracht = models.Opdracht || model<IOpdracht>('Opdracht', OpdrachtSchema);

// ─── Planning ─────────────────────────────────────────────────
export interface IPlanning extends Document {
  site_id: Types.ObjectId;
  user_id: Types.ObjectId;
  user_name: string;
  date: Date;
  start_time: string;
  end_time: string;
  note: string;
  created_by: Types.ObjectId;
  created_at: Date;
}
const PlanningSchema = new Schema<IPlanning>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site', required: true },
  user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  user_name: { type: String, default: '' },
  date: { type: Date, required: true },
  start_time: { type: String, default: '' },
  end_time: { type: String, default: '' },
  note: { type: String, default: '' },
  created_by: { type: Schema.Types.ObjectId, ref: 'User' },
  created_at: { type: Date, default: Date.now },
});
PlanningSchema.index({ site_id: 1, date: 1 });
PlanningSchema.index({ user_id: 1 });
export const Planning = models.Planning || model<IPlanning>('Planning', PlanningSchema);

// ─── AgendaEvent ────────────────────────────────────────────────
// General day-notes on the Planning page — not tied to a specific employee's
// shift, e.g. "VIP-behandeling 14u" or "groepsboeking" — visible to everyone
// looking at planning for that day.
//
// kind 'interieur' is an interior cleaning appointment: the customer and car fields are
// filled in and `text` is a one-line summary of them (see lib/agenda.ts). 'firma' is a visit
// by an external company: customer_name holds the company, treatment what they come to do.
export type AgendaKind = 'algemeen' | 'interieur' | 'firma';
export interface IAgendaEvent extends Document {
  site_id: Types.ObjectId;
  date: Date;
  time: string;
  text: string;
  kind: AgendaKind;
  customer_name: string;
  customer_phone: string;
  car_type: string;
  treatment: string;
  note: string;
  created_by: Types.ObjectId;
  created_by_name: string;
  created_at: Date;
}
const AgendaEventSchema = new Schema<IAgendaEvent>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site', required: true },
  date: { type: Date, required: true },
  time: { type: String, default: '' },
  text: { type: String, required: true },
  kind: { type: String, enum: ['algemeen', 'interieur', 'firma'], default: 'algemeen' },
  customer_name: { type: String, default: '' },
  customer_phone: { type: String, default: '' },
  car_type: { type: String, default: '' },
  treatment: { type: String, default: '' },
  note: { type: String, default: '' },
  created_by: { type: Schema.Types.ObjectId, ref: 'User' },
  created_by_name: { type: String, default: '' },
  created_at: { type: Date, default: Date.now },
});
AgendaEventSchema.index({ site_id: 1, date: 1 });
export const AgendaEvent = models.AgendaEvent || model<IAgendaEvent>('AgendaEvent', AgendaEventSchema);

// ─── Verlof (leave/vacation days) ──────────────────────────────
// Not site-scoped — an employee's leave applies wherever they'd otherwise
// be scheduled, across every carwash. Stored as a date range so multi-day
// leave is a single row; a single day off is just start === end.
// Employees and technicians request their own leave (aangevraagd); it only counts in the
// planning once a manager approved it. Leave entered by a manager is approved right away.
export type VerlofStatus = 'aangevraagd' | 'goedgekeurd' | 'geweigerd';
// Also holds other absence, entered by a manager: it blocks the planning like leave does, but
// takes no leave days. For sickness end_date is the last day on the doctor's certificate.
export const ABSENCE_KINDS = ['verlof', 'ziek', 'afwezig'] as const;
export type AbsenceKind = (typeof ABSENCE_KINDS)[number];
export interface IVerlof extends Document {
  user_id: Types.ObjectId;
  user_name: string;
  start_date: Date;
  end_date: Date;
  start_time: string;
  end_time: string;
  note: string;
  days: number | null;
  kind: AbsenceKind;
  status: VerlofStatus;
  decided_by_name: string;
  decided_at: Date | null;
  created_by: Types.ObjectId;
  created_by_name: string;
  created_at: Date;
}
const VerlofSchema = new Schema<IVerlof>({
  user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  user_name: { type: String, default: '' },
  start_date: { type: Date, required: true },
  end_date: { type: Date, required: true },
  // Leave of a few hours on one day (HH:MM); empty = the whole day
  start_time: { type: String, default: '' },
  end_time: { type: String, default: '' },
  note: { type: String, default: '' },
  // Leave days it counts for, when the owner changed it; null = counted (lib/leave-days.ts)
  days: { type: Number, default: null },
  kind: { type: String, enum: ABSENCE_KINDS, default: 'verlof' },
  status: { type: String, enum: ['aangevraagd', 'goedgekeurd', 'geweigerd'], default: 'goedgekeurd' },
  decided_by_name: { type: String, default: '' },
  decided_at: { type: Date, default: null },
  created_by: { type: Schema.Types.ObjectId, ref: 'User' },
  created_by_name: { type: String, default: '' },
  created_at: { type: Date, default: Date.now },
});
VerlofSchema.index({ user_id: 1, start_date: 1 });
export const Verlof = models.Verlof || model<IVerlof>('Verlof', VerlofSchema);

// ─── Announcement ─────────────────────────────────────────────
export interface IAnnouncement extends Document {
  text: string;
  text_fr?: string;
  kind: 'general' | 'birthday';
  created_by_name: string;
  is_all_sites: boolean;
  site_ids: Types.ObjectId[];
  // Per-filiaal messages only: who was planned there when it was posted
  recipient_ids?: Types.ObjectId[];
  created_at: Date;
}
const AnnouncementSchema = new Schema<IAnnouncement>({
  text: { type: String, required: true },
  text_fr: { type: String },
  kind: { type: String, enum: ['general', 'birthday'], default: 'general' },
  created_by_name: { type: String, default: '' },
  is_all_sites: { type: Boolean, default: true },
  site_ids: [{ type: Schema.Types.ObjectId, ref: 'Site' }],
  recipient_ids: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: undefined },
  created_at: { type: Date, default: Date.now },
});
AnnouncementSchema.index({ site_ids: 1 });
AnnouncementSchema.index({ recipient_ids: 1 });
AnnouncementSchema.index({ created_at: -1 });
export const Announcement = models.Announcement || model<IAnnouncement>('Announcement', AnnouncementSchema);

// ─── ClosingReminderSent ────────────────────────────────────────
// Dedupe marker so the closing-checklist cron only pushes once per
// site per day, even though it runs every few minutes.
export interface IClosingReminderSent extends Document {
  site_id: Types.ObjectId;
  date: string; // YYYY-MM-DD (Europe/Brussels)
  sent_at: Date;
}
const ClosingReminderSentSchema = new Schema<IClosingReminderSent>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site', required: true },
  date: { type: String, required: true },
  sent_at: { type: Date, default: Date.now },
});
ClosingReminderSentSchema.index({ site_id: 1, date: 1 }, { unique: true });
export const ClosingReminderSent = models.ClosingReminderSent || model<IClosingReminderSent>('ClosingReminderSent', ClosingReminderSentSchema);

// ─── ShiftReminderSent ──────────────────────────────────────────
// Dedupe marker so the evening "your shift tomorrow" push goes out only
// once per employee per day, even if the cron is called again.
export interface IShiftReminderSent extends Document {
  user_id: Types.ObjectId;
  date: string; // YYYY-MM-DD (Europe/Brussels) of the shift
  sent_at: Date;
}
const ShiftReminderSentSchema = new Schema<IShiftReminderSent>({
  user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  date: { type: String, required: true },
  sent_at: { type: Date, default: Date.now },
});
ShiftReminderSentSchema.index({ user_id: 1, date: 1 }, { unique: true });
export const ShiftReminderSent = models.ShiftReminderSent || model<IShiftReminderSent>('ShiftReminderSent', ShiftReminderSentSchema);

// ─── CheckoutReminderSent ───────────────────────────────────────
// Dedupe marker: one "nog niet uitgecheckt" push per arrival
export interface ICheckoutReminderSent extends Document {
  log_id: Types.ObjectId;
  sent_at: Date;
}
const CheckoutReminderSentSchema = new Schema<ICheckoutReminderSent>({
  log_id: { type: Schema.Types.ObjectId, ref: 'AttendanceLog', required: true, unique: true },
  sent_at: { type: Date, default: Date.now },
});
export const CheckoutReminderSent = models.CheckoutReminderSent || model<ICheckoutReminderSent>('CheckoutReminderSent', CheckoutReminderSentSchema);

// ─── OpenCheckinsSent ───────────────────────────────────────────
// Dedupe marker: owners get one evening list a day of who is still checked in
export interface IOpenCheckinsSent extends Document {
  user_id: Types.ObjectId;
  date: string;
  sent_at: Date;
}
const OpenCheckinsSentSchema = new Schema<IOpenCheckinsSent>({
  user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  date: { type: String, required: true },
  sent_at: { type: Date, default: Date.now },
});
OpenCheckinsSentSchema.index({ user_id: 1, date: 1 }, { unique: true });
export const OpenCheckinsSent = models.OpenCheckinsSent || model<IOpenCheckinsSent>('OpenCheckinsSent', OpenCheckinsSentSchema);

// ─── OpeningAlertSent ───────────────────────────────────────────
// Dedupe marker: one "nobody has checked in yet" push per carwash and day
export interface IOpeningAlertSent extends Document {
  site_id: Types.ObjectId;
  date: string;
  sent_at: Date;
}
const OpeningAlertSentSchema = new Schema<IOpeningAlertSent>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site', required: true },
  date: { type: String, required: true },
  sent_at: { type: Date, default: Date.now },
});
OpeningAlertSentSchema.index({ site_id: 1, date: 1 }, { unique: true });
export const OpeningAlertSent = models.OpeningAlertSent || model<IOpeningAlertSent>('OpeningAlertSent', OpeningAlertSentSchema);

// ─── AgendaReminderSent ─────────────────────────────────────────
// Dedupe marker: one push per agenda item and day it is planned on
export interface IAgendaReminderSent extends Document {
  event_id: Types.ObjectId;
  date: string;
  sent_at: Date;
}
const AgendaReminderSentSchema = new Schema<IAgendaReminderSent>({
  event_id: { type: Schema.Types.ObjectId, ref: 'AgendaEvent', required: true },
  date: { type: String, required: true },
  sent_at: { type: Date, default: Date.now },
});
AgendaReminderSentSchema.index({ event_id: 1, date: 1 }, { unique: true });
export const AgendaReminderSent = models.AgendaReminderSent || model<IAgendaReminderSent>('AgendaReminderSent', AgendaReminderSentSchema);

// ─── ContractReachedSent ────────────────────────────────────────
// Dedupe marker: owners are told only once per month that an employee has
// worked their contract hours.
export interface IContractReachedSent extends Document {
  user_id: Types.ObjectId;
  month: string; // YYYY-MM (Europe/Brussels)
  sent_at: Date;
}
const ContractReachedSentSchema = new Schema<IContractReachedSent>({
  user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  month: { type: String, required: true },
  sent_at: { type: Date, default: Date.now },
});
ContractReachedSentSchema.index({ user_id: 1, month: 1 }, { unique: true });
export const ContractReachedSent = models.ContractReachedSent || model<IContractReachedSent>('ContractReachedSent', ContractReachedSentSchema);

// ─── Translation ────────────────────────────────────────────────
// Runtime overrides on top of the git-committed messages/<locale>.json
// files, so a developer can update translations (e.g. via CSV import)
// without a redeploy — the JSON files stay read-only in production.
export interface ITranslation extends Document {
  locale: string;
  key: string; // dot path, e.g. "nav.dashboard"
  value: string;
  updated_at: Date;
}
const TranslationSchema = new Schema<ITranslation>({
  locale: { type: String, required: true },
  key: { type: String, required: true },
  value: { type: String, required: true },
  updated_at: { type: Date, default: Date.now },
});
TranslationSchema.index({ locale: 1, key: 1 }, { unique: true });
export const Translation = models.Translation || model<ITranslation>('Translation', TranslationSchema);

// ─── OrderItem ───────────────────────────────────────────────────
// Catalog of orderable products (actiefolders, abonnementen, ...)
// managed per site by owner/developer, offered for order to employees.
export interface IOrderItem extends Document {
  site_id: Types.ObjectId;
  name: string;
  description: string;
  category: 'algemeen' | 'chemie';
  supplier_id?: Types.ObjectId | null;
  is_active: boolean;
  created_at: Date;
}
const OrderItemSchema = new Schema<IOrderItem>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site', required: true },
  name: { type: String, required: true },
  description: { type: String, default: '' },
  category: { type: String, enum: ['algemeen', 'chemie'], default: 'algemeen' },
  supplier_id: { type: Schema.Types.ObjectId, ref: 'Supplier', default: null },
  is_active: { type: Boolean, default: true },
  created_at: { type: Date, default: Date.now },
});
OrderItemSchema.index({ site_id: 1 });
export const OrderItem = models.OrderItem || model<IOrderItem>('OrderItem', OrderItemSchema);

// ─── OrderRequest ─────────────────────────────────────────────────
// An employee flagging a catalog item as (near) sold out — notifies
// the site's owner/developer, who marks it handled once reordered.
export interface IOrderRequest extends Document {
  site_id: Types.ObjectId;
  item_id: Types.ObjectId;
  item_name: string;
  details: string;
  supplier: string; // name, as on a supplier order
  requested_by: Types.ObjectId;
  requested_by_name: string;
  requested_at: Date;
  is_handled: boolean;
  handled_by_name: string;
  handled_at?: Date;
  status?: OrderStatus;
  status_history?: { status: OrderStatus; by_name: string; at: Date }[];
}
// aangevraagd → besteld → geleverd (or geannuleerd). is_handled stays in sync
// (= no longer waiting for the owner) for the places that only need open/handled.
export type OrderStatus = 'aangevraagd' | 'besteld' | 'geleverd' | 'geannuleerd';
export const ORDER_STATUSES: OrderStatus[] = ['aangevraagd', 'besteld', 'geleverd', 'geannuleerd'];
const OrderRequestSchema = new Schema<IOrderRequest>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site', required: true },
  item_id: { type: Schema.Types.ObjectId, ref: 'OrderItem', required: true },
  item_name: { type: String, default: '' },
  // Vrije tekst van de medewerker bij het bestellen — bv. soort, hoeveelheid.
  details: { type: String, default: '' },
  supplier: { type: String, default: '' },
  requested_by: { type: Schema.Types.ObjectId, ref: 'User' },
  requested_by_name: { type: String, default: '' },
  requested_at: { type: Date, default: Date.now },
  is_handled: { type: Boolean, default: false },
  handled_by_name: { type: String, default: '' },
  handled_at: { type: Date },
  status: { type: String, enum: ['aangevraagd', 'besteld', 'geleverd', 'geannuleerd'] },
  status_history: [{ _id: false, status: String, by_name: String, at: Date }],
});
OrderRequestSchema.index({ site_id: 1, is_handled: 1 });
export const OrderRequest = models.OrderRequest || model<IOrderRequest>('OrderRequest', OrderRequestSchema);

// ─── SupplierOrder ──────────────────────────────────────────────
// An order the owner or a technician placed with a supplier for one carwash,
// with quantities per line. Deliveries are logged per line (also partial ones),
// so what is still on order (saldo) is visible. A line for a voorraad product
// adds each delivery to the stock (StockDelivery). Closing an order drops the
// remaining saldo (e.g. the supplier won't deliver it anymore).
export interface ISupplierOrderDelivery {
  _id: Types.ObjectId;
  quantity: number;
  at: Date;
  by_name: string;
  stock_delivery_id?: Types.ObjectId | null;
}
export interface ISupplierOrderLine {
  _id: Types.ObjectId;
  name: string;
  chemical_id?: Types.ObjectId | null;
  unit: string;
  quantity: number;
  deliveries: ISupplierOrderDelivery[];
}
export interface ISupplierOrder extends Document {
  site_id: Types.ObjectId;
  supplier: string;
  reference: string;
  note: string;
  ordered_by?: Types.ObjectId;
  ordered_by_name: string;
  ordered_at: Date;
  lines: ISupplierOrderLine[];
  closed_at?: Date | null;
  closed_by_name: string;
}
const SupplierOrderDeliverySchema = new Schema({
  quantity: { type: Number, required: true },
  at: { type: Date, default: Date.now },
  by_name: { type: String, default: '' },
  stock_delivery_id: { type: Schema.Types.ObjectId, ref: 'StockDelivery', default: null },
});
const SupplierOrderLineSchema = new Schema({
  name: { type: String, required: true },
  chemical_id: { type: Schema.Types.ObjectId, ref: 'ChemicalStock', default: null },
  unit: { type: String, default: '' },
  quantity: { type: Number, required: true },
  deliveries: { type: [SupplierOrderDeliverySchema], default: [] },
});
const SupplierOrderSchema = new Schema<ISupplierOrder>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site', required: true },
  supplier: { type: String, default: '' },
  reference: { type: String, default: '' },
  note: { type: String, default: '' },
  ordered_by: { type: Schema.Types.ObjectId, ref: 'User' },
  ordered_by_name: { type: String, default: '' },
  ordered_at: { type: Date, default: Date.now },
  lines: { type: [SupplierOrderLineSchema], default: [] },
  closed_at: { type: Date, default: null },
  closed_by_name: { type: String, default: '' },
});
SupplierOrderSchema.index({ site_id: 1, ordered_at: -1 });
export const SupplierOrder = models.SupplierOrder || model<ISupplierOrder>('SupplierOrder', SupplierOrderSchema);

// ─── Supplier (leveranciers) ────────────────────────────────────
// Address book of the owner's suppliers, shared over all of that owner's carwashes.
export interface ISupplier extends Document {
  site_ids: Types.ObjectId[];
  name: string;
  products: string; // what they deliver
  contacts: { name: string; role: string; phone: string; email: string }[];
  // First contact, also for records from before there could be more than one
  contact_name: string;
  phone: string;
  email: string;
  website: string;
  address: string;
  customer_number: string;
  vat_number: string;
  note: string;
  created_by_name: string;
  created_at: Date;
}
const SupplierSchema = new Schema<ISupplier>({
  site_ids: [{ type: Schema.Types.ObjectId, ref: 'Site' }],
  name: { type: String, required: true },
  products: { type: String, default: '' },
  contacts: [{ _id: false, name: { type: String, default: '' }, role: { type: String, default: '' }, phone: { type: String, default: '' }, email: { type: String, default: '' } }],
  contact_name: { type: String, default: '' },
  phone: { type: String, default: '' },
  email: { type: String, default: '' },
  website: { type: String, default: '' },
  address: { type: String, default: '' },
  customer_number: { type: String, default: '' },
  vat_number: { type: String, default: '' },
  note: { type: String, default: '' },
  created_by_name: { type: String, default: '' },
  created_at: { type: Date, default: Date.now },
});
SupplierSchema.index({ site_ids: 1, name: 1 });
export const Supplier = models.Supplier || model<ISupplier>('Supplier', SupplierSchema);

// ─── Brush ────────────────────────────────────────────────────
// Per-brush textile wear tracking. A site defines its own flexible set of
// brushes (count varies per wasstraat) grouped by category; each brush
// remembers the site's total wagen tellerstand at the moment its textile
// was last replaced, so "wasbeurten sinds vervanging" = current tellerstand
// - washes_at_last_replacement (computed at read time, not stored).
export interface IBrush extends Document {
  site_id: Types.ObjectId;
  category: string; // see lib/brushes.ts BRUSH_CATEGORIES
  label: string;
  order: number;
  washes_at_last_replacement: number;
  tunnel_place: number | null; // place in the tunnel chosen by the owner, shared by left and right; null: by number
  lifetime_washes: number | null; // replace after this many washes, chosen by the owner
  last_replaced_at: Date | null;
  created_at: Date;
}
const BrushSchema = new Schema<IBrush>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site', required: true },
  category: { type: String, required: true },
  label: { type: String, required: true },
  order: { type: Number, default: 0 },
  washes_at_last_replacement: { type: Number, default: 0 },
  tunnel_place: { type: Number, default: null },
  lifetime_washes: { type: Number, default: null },
  last_replaced_at: { type: Date, default: null },
  created_at: { type: Date, default: Date.now },
});
BrushSchema.index({ site_id: 1, category: 1, order: 1 });
export const Brush = models.Brush || model<IBrush>('Brush', BrushSchema);

// ─── Integrations (external APIs) ─────────────────────────────
// A connection holds one owner's credentials for an external system (MyCarwash /
// Total Wash counters, Shayp water meter). Secrets are encrypted (lib/secret-box.ts)
// and never sent to the browser. A carwash opts in per provider through a
// SiteIntegration that points at a connection and at the location/device there.
export type IntegrationProvider = 'mycarwash' | 'shayp';

export interface IIntegrationConnection extends Document {
  provider: IntegrationProvider;
  label: string;
  owner_id: Types.ObjectId; // who created it
  base_url: string; // mycarwash: API base; shayp: API host
  username: string; // mycarwash login (not secret)
  customer_id: string; // shayp customer UUID
  secret_enc: string; // encrypted password (mycarwash) or API key (shayp)
  last_ok_at: Date | null;
  last_error: string;
  created_at: Date;
}
const IntegrationConnectionSchema = new Schema<IIntegrationConnection>({
  provider: { type: String, enum: ['mycarwash', 'shayp'], required: true },
  label: { type: String, default: '' },
  owner_id: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  base_url: { type: String, default: '' },
  username: { type: String, default: '' },
  customer_id: { type: String, default: '' },
  secret_enc: { type: String, default: '' },
  last_ok_at: { type: Date, default: null },
  last_error: { type: String, default: '' },
  created_at: { type: Date, default: Date.now },
});
IntegrationConnectionSchema.index({ owner_id: 1 });
export const IntegrationConnection = models.IntegrationConnection || model<IIntegrationConnection>('IntegrationConnection', IntegrationConnectionSchema);

export interface ISiteIntegration extends Document {
  site_id: Types.ObjectId;
  provider: IntegrationProvider;
  connection_id: Types.ObjectId;
  enabled: boolean;
  external_id: string; // mycarwash location id / shayp device UUID
  external_name: string;
  // mycarwash: Total Wash program number -> Glosiv wash program
  program_map: { number: number; name: string; program_id: Types.ObjectId | null }[];
  last_synced_at: Date | null;
  last_error: string;
  created_at: Date;
}
const SiteIntegrationSchema = new Schema<ISiteIntegration>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site', required: true },
  provider: { type: String, enum: ['mycarwash', 'shayp'], required: true },
  connection_id: { type: Schema.Types.ObjectId, ref: 'IntegrationConnection', required: true },
  enabled: { type: Boolean, default: true },
  external_id: { type: String, default: '' },
  external_name: { type: String, default: '' },
  program_map: [{ number: Number, name: String, program_id: { type: Schema.Types.ObjectId, ref: 'WashProgram', default: null } }],
  last_synced_at: { type: Date, default: null },
  last_error: { type: String, default: '' },
  created_at: { type: Date, default: Date.now },
});
SiteIntegrationSchema.index({ site_id: 1, provider: 1 }, { unique: true });
export const SiteIntegration = models.SiteIntegration || model<ISiteIntegration>('SiteIntegration', SiteIntegrationSchema);

// One row per site, provider and (Brussels) day with what the external system reported.
export interface IIntegrationDay extends Document {
  site_id: Types.ObjectId;
  provider: IntegrationProvider;
  date: string; // YYYY-MM-DD
  counters: { number: number; name: string; controller: number; pos: number }[]; // mycarwash
  water_liters: number | null; // shayp
  water_hourly: number[]; // shayp: liters per Brussels hour 0..23
  water_leak_liters: number | null; // shayp: what Shayp classified as leak that day
  water_hours_known?: number | null; // shayp account API: hours of the day already reported
  alert_sent_at: Date | null; // leak / unusual night use already notified
  fetched_at: Date;
}
const IntegrationDaySchema = new Schema<IIntegrationDay>({
  site_id: { type: Schema.Types.ObjectId, ref: 'Site', required: true },
  provider: { type: String, enum: ['mycarwash', 'shayp'], required: true },
  date: { type: String, required: true },
  counters: [{ number: Number, name: String, controller: Number, pos: Number, _id: false }],
  water_liters: { type: Number, default: null },
  water_hourly: { type: [Number], default: [] },
  water_leak_liters: { type: Number, default: null },
  // Hours of the day Shayp already reported (account API, today: the day so far)
  water_hours_known: { type: Number, default: null },
  alert_sent_at: { type: Date, default: null },
  fetched_at: { type: Date, default: Date.now },
});
IntegrationDaySchema.index({ site_id: 1, provider: 1, date: 1 }, { unique: true });
export const IntegrationDay = models.IntegrationDay || model<IIntegrationDay>('IntegrationDay', IntegrationDaySchema);
