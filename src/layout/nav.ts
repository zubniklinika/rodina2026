import { Car, FileText, Home, Inbox, Plane, Receipt, Settings, Users, Wallet, type LucideIcon } from 'lucide-react';

export interface NavItem { key: string; path: string; label: string; short?: string; icon: LucideIcon; color: string }

/** Hlavní navigace. Názvy lze přejmenovat v Nastavení (klíč `sectionNames`). */
export const NAV: NavItem[] = [
  { key: 'overview', path: '/', label: 'Přehled', icon: Home, color: '#007aff' },
  { key: 'finance', path: '/finance', label: 'Rodinné finance', short: 'Finance', icon: Wallet, color: '#34c759' },
  { key: 'assets', path: '/majetek', label: 'Majetek', icon: Car, color: '#5856d6' },
  { key: 'documents', path: '/dokumenty', label: 'Dokumenty', icon: FileText, color: '#ff9500' },
  { key: 'receipts', path: '/uctenky', label: 'Účtenky', icon: Receipt, color: '#ff9f0a' },
  { key: 'travel', path: '/cestovani', label: 'Cestování', icon: Plane, color: '#30b0c7' },
  { key: 'members', path: '/clenove', label: 'Členové rodiny', short: 'Rodina', icon: Users, color: '#ff2d55' },
  { key: 'inbox', path: '/prijem', label: 'Centrální příjem', short: 'Příjem', icon: Inbox, color: '#af52de' },
];

export const SETTINGS_NAV: NavItem = { key: 'settings', path: '/nastaveni', label: 'Nastavení', icon: Settings, color: '#8e8e93' };

/** Na mobilu se do spodní lišty vejde 5 položek, zbytek je v „Více“. */
export const MOBILE_PRIMARY = ['overview', 'finance', 'receipts', 'documents'];

/** Položka navigace podle klíče (nezávisle na pořadí). */
export const navItem = (key: string): NavItem => NAV.find((n) => n.key === key)!;
export const NAV_RECEIPTS = navItem('receipts');
