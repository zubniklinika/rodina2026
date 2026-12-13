import { Car, Home, Landmark, Package, TrendingUp, type LucideIcon } from 'lucide-react';
import type { AssetType } from '../../db/types';

export const ASSET_TYPES: Record<AssetType, { label: string; icon: LucideIcon; color: string; category: string }> = {
  'real-estate': { label: 'Nemovitost', icon: Home, color: '#007aff', category: 'ast-realestate' },
  vehicle: { label: 'Automobil', icon: Car, color: '#5856d6', category: 'ast-vehicles' },
  financial: { label: 'Finanční majetek', icon: Landmark, color: '#34c759', category: 'ast-financial' },
  investment: { label: 'Investice', icon: TrendingUp, color: '#ff9500', category: 'ast-investments' },
  other: { label: 'Ostatní majetek', icon: Package, color: '#8e8e93', category: 'ast-other' },
};
