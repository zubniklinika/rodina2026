/**
 * Datový model aplikace RODINA.
 *
 * Všechny záznamy dědí BaseRecord. Pole `createdBy` a `ownerIds`
 * jsou připravena pro budoucí uživatelské účty a přístupová práva
 * (v1 je aplikace jednouživatelská, lokální).
 */

export type ID = string;
/** IndexedDB neindexuje boolean – archivace je proto 0/1. */
export type Flag = 0 | 1;

export interface BaseRecord {
  id: ID;
  createdAt: string; // ISO
  updatedAt: string; // ISO
  archived: Flag;
  /** Budoucí: ID uživatelského účtu, který záznam vytvořil. */
  createdBy?: ID;
  /** Hodnoty vlastních polí (definice v nastavení). */
  custom?: Record<string, string | number | null>;
}

export type CategoryScope = 'finance' | 'asset' | 'document' | 'receipt';

export interface Category extends BaseRecord {
  scope: CategoryScope;
  name: string;
  color: string;
  icon?: string;
  parentId?: ID | null;
  order: number;
  /** Pouze finance: příjem / výdaj / obojí. */
  direction?: 'income' | 'expense' | 'both';
}

export interface Member extends BaseRecord {
  firstName: string;
  lastName: string;
  nickname?: string;
  photoId?: ID | null;
  birthDate?: string;
  email?: string;
  phone?: string;
  address?: string;
  role?: string; // např. otec, matka, dcera
  color: string;
  note?: string;
  attachments: ID[];
  /** Budoucí: navázaný uživatelský účet. */
  userId?: ID | null;
}

export type Direction = 'income' | 'expense';

export interface Transaction extends BaseRecord {
  title: string;
  amount: number; // vždy kladné, směr určuje `direction`
  date: string; // YYYY-MM-DD
  direction: Direction;
  categoryId?: ID | null;
  memberId?: ID | null;
  accountId?: ID | null;
  recurringId?: ID | null;
  paymentType: 'one-time' | 'recurring';
  note?: string;
  attachments: ID[];
}

export type Frequency = 'weekly' | 'monthly' | 'quarterly' | 'half-yearly' | 'yearly';

export interface RecurringPayment extends BaseRecord {
  title: string;
  amount: number;
  direction: Direction;
  frequency: Frequency;
  startDate: string;
  endDate?: string;
  /** Datum nejbližší splatnosti. */
  nextDate: string;
  categoryId?: ID | null;
  memberId?: ID | null;
  accountId?: ID | null;
  active: Flag;
  note?: string;
  attachments: ID[];
}

export type AccountType = 'bank' | 'savings' | 'investment' | 'pension' | 'building-savings' | 'insurance' | 'card' | 'cash' | 'other';

export interface Account extends BaseRecord {
  name: string;
  type: AccountType;
  institution?: string;
  number?: string;
  balance: number;
  currency: string;
  balanceDate?: string;
  ownerIds: ID[];
  note?: string;
  attachments: ID[];
}

export type LiabilityType = 'mortgage' | 'loan' | 'consumer-loan' | 'leasing' | 'credit-card' | 'other';

export interface Liability extends BaseRecord {
  name: string;
  type: LiabilityType;
  lender?: string;
  principal: number;
  balance: number;
  interestRate?: number;
  monthlyPayment?: number;
  startDate?: string;
  endDate?: string;
  ownerIds: ID[];
  note?: string;
  attachments: ID[];
}

export type AssetType = 'real-estate' | 'vehicle' | 'financial' | 'investment' | 'other';

export interface Valuation {
  id: ID;
  date: string;
  value: number;
  note?: string;
}

export interface Asset extends BaseRecord {
  name: string;
  type: AssetType;
  categoryId?: ID | null;
  acquiredDate?: string;
  purchasePrice?: number;
  currentValue: number;
  valuations: Valuation[];
  ownerIds: ID[];
  /** Podíly spoluvlastníků v % (memberId -> podíl). */
  ownerShares?: Record<ID, number>;
  photoIds: ID[];
  attachments: ID[];
  note?: string;
}

export interface DocumentRecord extends BaseRecord {
  title: string;
  categoryId?: ID | null; // složka (kategorie dokumentů, může mít rodiče)
  number?: string; // číslo dokladu / smlouvy
  issueDate?: string;
  expiryDate?: string;
  /** Kolik dní předem upozornit na expiraci. */
  remindDays?: number;
  memberIds: ID[];
  tags?: string[];
  note?: string;
  attachments: ID[];
}

export type BookingType = 'flight' | 'train' | 'bus' | 'hotel' | 'car' | 'ticket' | 'insurance' | 'other';

export interface Booking {
  id: ID;
  type: BookingType;
  title: string;
  provider?: string;
  reference?: string;
  date?: string;
  endDate?: string;
  cost?: number;
  note?: string;
  attachments: ID[];
}

export interface ItineraryItem {
  id: ID;
  date: string;
  time?: string;
  title: string;
  place?: string;
  note?: string;
}

export interface TripExpense {
  id: ID;
  title: string;
  amount: number;
  date?: string;
  memberId?: ID | null;
}

export interface TripContact {
  id: ID;
  name: string;
  phone?: string;
  email?: string;
  note?: string;
}

export type TripKind = 'summer' | 'ski' | 'xc' | 'bike' | 'kite' | 'other';
export type TripTransport = 'car' | 'plane' | 'other';
export type FuelType = 'petrol' | 'diesel' | 'lpg' | 'electric';
/** Auto na cestu: druh paliva, spotřeba (l nebo kWh na 100 km) a cena za litr / kWh v Kč. */
export interface TripCar {
  fuel: FuelType;
  consumption?: number;
  price?: number;
}

/** Místo s polohou (destinace nebo místo odjezdu). */
export interface TripPlace {
  name: string;
  country?: string;
  countryCode?: string; // ISO 3166-1 alpha-2, velká písmena
  admin1?: string;
  /** Přesná adresa (domov) – použije se pro navigaci v Apple Mapách. */
  address?: string;
  lat: number;
  lon: number;
  elevation?: number;
}

/** Odhad trasy autem: délka, čas a kilometry v jednotlivých zemích. */
export interface TripRoute {
  km: number;
  hours: number;
  source: 'route' | 'estimate';
  countries: { code: string; km: number }[];
  /** Zjednodušená linie trasy [lat, lon] pro náhled mapy. */
  line?: [number, number][];
  /** Otisk vstupů, ze kterých byla trasa spočítána. */
  sig: string;
  computedAt: string;
}

/** Dálniční poplatek (známka, mýto podle km, úsekové mýto). Částka v Kč. */
export interface TripToll {
  id: ID;
  key: string;
  countryCode?: string;
  kind: 'vignette' | 'distance' | 'section' | 'manual';
  title: string;
  detail?: string;
  amount: number;
  included: boolean;
  url?: string;
}

export interface TripTask {
  id: ID;
  text: string;
  group: 'arrange' | 'pack';
  done: boolean;
  /** Automaticky navržená položka (klíč šablony); vlastní položky klíč nemají. */
  key?: string;
  url?: string;
}

export interface Trip extends BaseRecord {
  title: string;
  destination: string;
  kind?: TripKind;
  transportMode?: TripTransport;
  place?: TripPlace;
  origin?: TripPlace;
  accommodationUrl?: string;
  route?: TripRoute;
  car?: TripCar;
  tolls?: TripToll[];
  checklist?: TripTask[];
  startDate: string;
  endDate: string;
  memberIds: ID[];
  transport?: string;
  accommodation?: string;
  budget?: number;
  bookings: Booking[];
  itinerary: ItineraryItem[];
  expenses: TripExpense[];
  contacts: TripContact[];
  photoIds: ID[];
  attachments: ID[];
  note?: string;
}

export type ReceiptFolder = 'private' | 'kids';
export type ReceiptPayment = 'card' | 'cash' | 'transfer' | 'other';
export type ReceiptSource = 'scan' | 'file' | 'email' | 'manual' | 'import';

/** Položka nákupu. `price` je cena za celý řádek (množství × cena za kus); sleva je záporná. */
export interface ReceiptItem {
  id: ID;
  name: string;
  qty: number;
  price: number;
  /** Kategorie položky (scope 'receipt'); prázdná = kategorie účtenky. */
  categoryId?: ID | null;
}

export interface Receipt extends BaseRecord {
  /** Obchod / prodejce. */
  title: string;
  folder: ReceiptFolder;
  date: string; // YYYY-MM-DD
  amount: number;
  currency: string;
  categoryId?: ID | null;
  paymentMethod?: ReceiptPayment;
  description?: string;
  invoiceNumber?: string;
  ico?: string;
  warrantyUntil?: string;
  memberId?: ID | null;
  assetId?: ID | null;
  items: ReceiptItem[];
  note?: string;
  attachments: ID[];
  source?: ReceiptSource;
  /** Výdaj ve financích vytvořený z této účtenky. */
  transactionId?: ID | null;
}

export interface EventRecord extends BaseRecord {
  title: string;
  date: string;
  memberId?: ID | null;
  /** Opakovat každý rok (výročí, narozeniny…). */
  yearly: Flag;
  note?: string;
}

export interface InboxItem extends BaseRecord {
  title: string;
  note?: string;
  attachments: ID[];
  status: 'new' | 'filed';
  filedTo?: { table: string; id: ID } | null;
}

/** Metadata souboru (bez obsahu – ten je v `fileData`). */
export interface FileMeta {
  id: ID;
  name: string;
  type: string;
  size: number;
  createdAt: string;
  sha256?: string;
}

export interface FileData {
  id: ID;
  blob: Blob;
}

export interface ActivityLog {
  id?: number;
  ts: string;
  action: 'create' | 'update' | 'delete' | 'archive' | 'restore' | 'duplicate' | 'import' | 'export';
  entity: string;
  entityId?: ID;
  label: string;
}

export interface Setting {
  key: string;
  value: unknown;
}

export type CustomFieldType = 'text' | 'number' | 'date';
export interface CustomFieldDef {
  id: string;
  label: string;
  type: CustomFieldType;
}

export type EntityName =
  | 'members'
  | 'transactions'
  | 'recurring'
  | 'accounts'
  | 'liabilities'
  | 'assets'
  | 'documents'
  | 'trips'
  | 'events'
  | 'inbox'
  | 'receipts'
  | 'categories';

export type CustomFieldEntity = 'transactions' | 'assets' | 'documents' | 'members' | 'trips';
